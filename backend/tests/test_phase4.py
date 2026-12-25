import json
import os
import sys
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))
os.environ["ENABLE_SUPPLIER_SIMULATOR"] = "false"

from app.config import get_settings  # noqa: E402
from app.database import Base, get_db  # noqa: E402
import app.models  # noqa: E402, F401
from app.main import app  # noqa: E402
from app.models.agent import AgentRun, FieldTask, PendingAction, Snapshot  # noqa: E402
from app.models.inventory import Inventory  # noqa: E402
from app.security import sign_webhook_payload  # noqa: E402
from app.utils import new_uuid, now_utc  # noqa: E402
from scripts.seed_data import seed_database  # noqa: E402


def _login(client: TestClient, email: str) -> dict[str, str]:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": "demo1234"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.fixture(scope="module")
def p4_env(tmp_path_factory):
    get_settings.cache_clear()
    db_file = tmp_path_factory.mktemp("db_p4") / "test_p4.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False}, future=True)

    @event.listens_for(engine, "connect")
    def _set_pragma(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)
    with TestingSession() as db:
        seed_database(db)

    def _override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    with TestClient(app) as client:
        tokens = {
            "mgr": _login(client, "manajer@jagarak.id"),
            "inv": _login(client, "inventory@jagarak.id"),
            "wh": _login(client, "gudang@jagarak.id"),
            "proc": _login(client, "procurement@jagarak.id"),
            "store": _login(client, "toko@jagarak.id"),
        }
        yield client, tokens, TestingSession

    app.dependency_overrides.clear()
    engine.dispose()


def test_approvals_can_decide_and_threshold_enforcement(p4_env):
    client, tokens, TestingSession = p4_env
    now = now_utc()

    with TestingSession() as db:
        pa_small = PendingAction(
            id="pa-small-po",
            action_type="purchase_order",
            payload_json={
                "supplier_id": "sup-01",
                "delivery_location_id": "loc-wh",
                "items": [{"product_id": "p-001", "qty": 100, "unit_price": 3000}],
                "total": 300000,
            },
            risk="medium",
            required_role="procurement_staff",
            status="pending",
            expires_at=now + timedelta(hours=24),
            idempotency_key="idem-small-po",
        )
        pa_big = PendingAction(
            id="pa-big-po",
            action_type="purchase_order",
            payload_json={
                "supplier_id": "sup-01",
                "delivery_location_id": "loc-wh",
                "items": [{"product_id": "p-007", "qty": 200, "unit_price": 30000}],
                "total": 6000000,
            },
            risk="high",
            required_role="ops_manager",
            status="pending",
            expires_at=now + timedelta(hours=24),
            idempotency_key="idem-big-po",
        )
        pa_adj = PendingAction(
            id="pa-adj-1",
            action_type="stock_adjustment",
            payload_json={"product_id": "p-001", "location_id": "loc-A-shelf", "delta": 5, "reason": "Audit"},
            risk="medium",
            required_role="ops_manager",
            status="pending",
            expires_at=now + timedelta(hours=24),
            idempotency_key="idem-adj-1",
        )
        db.add_all([pa_small, pa_big, pa_adj])
        db.commit()

    # Non-decider roles get 403 on GET /approvals
    assert client.get("/api/v1/approvals", headers=tokens["store"]).status_code == 403
    assert client.get("/api/v1/approvals", headers=tokens["wh"]).status_code == 403

    # procurement_staff only sees items allowed by can_decide (pa-small-po)
    proc_list = client.get("/api/v1/approvals?status=pending", headers=tokens["proc"]).json()["data"]
    proc_ids = {p["id"] for p in proc_list}
    assert "pa-small-po" in proc_ids
    assert "pa-big-po" not in proc_ids
    assert "pa-adj-1" not in proc_ids

    # procurement_staff CANNOT approve PO >= 5M or stock_adjustment
    assert client.post("/api/v1/approvals/pa-big-po/approve", headers=tokens["proc"]).status_code == 403
    assert client.post("/api/v1/approvals/pa-adj-1/approve", headers=tokens["proc"]).status_code == 403

    # procurement_staff CANNOT modify small PO to exceed 5M threshold!
    over_mod = client.post(
        "/api/v1/approvals/pa-small-po/modify",
        headers=tokens["proc"],
        json={"payload": {"items": [{"product_id": "p-001", "qty": 2000, "unit_price": 3000}]}},
    )
    assert over_mod.status_code == 403

    # procurement_staff CAN approve small PO (< 5M)
    ok_small = client.post("/api/v1/approvals/pa-small-po/approve", headers=tokens["proc"], json={"note": "OK di bawah 5jt"})
    assert ok_small.status_code == 200
    assert ok_small.json()["status"] == "approved"

    # ops_manager CAN reject big PO with required reason
    assert client.post("/api/v1/approvals/pa-big-po/reject", headers=tokens["mgr"], json={"reason": " "}).status_code == 422
    rej = client.post("/api/v1/approvals/pa-big-po/reject", headers=tokens["mgr"], json={"reason": "Budget ditunda"})
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"

    # ops_manager CAN approve stock_adjustment
    ok_adj = client.post("/api/v1/approvals/pa-adj-1/approve", headers=tokens["mgr"])
    assert ok_adj.status_code == 200
    assert ok_adj.json()["result"]["new_on_hand"] == 23  # 18 + 5


def test_procurement_webhook_and_goods_receipt_rbac(p4_env):
    client, tokens, _ = p4_env

    # store_staff cannot view POs
    assert client.get("/api/v1/purchase-orders", headers=tokens["store"]).status_code == 403

    po_detail = client.get("/api/v1/purchase-orders/po-0411", headers=tokens["proc"]).json()
    assert len(po_detail["events"]) >= 2

    # Invalid webhook signature -> 401
    assert client.post(
        "/api/v1/webhooks/supplier",
        headers={"X-Signature": "bad"},
        json={"po_id": "po-0411", "status": "shipped"},
    ).status_code == 401

    # Valid HMAC webhook
    body = json.dumps({"po_id": "po-0411", "status": "shipped"}).encode("utf-8")
    sig = sign_webhook_payload(body)
    wh_ok = client.post(
        "/api/v1/webhooks/supplier",
        headers={"X-Signature": sig, "Content-Type": "application/json"},
        content=body,
    )
    assert wh_ok.status_code == 200
    assert wh_ok.json()["po_status"] == "shipped"

    # Only warehouse_staff can submit goods receipt
    gr_payload = {"items": [{"product_id": "p-010", "qty_received": 380, "condition": "good"}]}
    assert client.post("/api/v1/purchase-orders/po-0411/goods-receipts", headers=tokens["mgr"], json=gr_payload).status_code == 403
    assert client.post("/api/v1/purchase-orders/po-0411/goods-receipts", headers=tokens["proc"], json=gr_payload).status_code == 403

    gr_ok = client.post("/api/v1/purchase-orders/po-0411/goods-receipts", headers=tokens["wh"], json=gr_payload)
    assert gr_ok.status_code == 200
    assert gr_ok.json()["receipt"]["discrepancy"] is True
    assert gr_ok.json()["discrepancy"]["approval_id"] is not None


def test_transfers_dispatch_and_store_branch_rbac(p4_env):
    client, tokens, TestingSession = p4_env

    # Create a transfer for branch A (store_staff u-05's branch) and check scoping
    with TestingSession() as db:
        pa_tr = PendingAction(
            id="pa-tr-A",
            action_type="stock_transfer",
            payload_json={
                "from_location_id": "loc-wh",
                "to_location_id": "loc-A-shelf",
                "items": [{"product_id": "p-001", "qty": 10}],
            },
            risk="medium",
            required_role="procurement_staff",
            status="pending",
            expires_at=now_utc() + timedelta(hours=24),
            idempotency_key="idem-tr-A",
        )
        db.add(pa_tr)
        db.commit()

    tr_res = client.post("/api/v1/approvals/pa-tr-A/approve", headers=tokens["proc"])
    assert tr_res.status_code == 200
    tr_id = tr_res.json()["result"]["transfer_id"]

    # store_staff only sees transfers destined to b-A
    st_list = client.get("/api/v1/transfers", headers=tokens["store"]).json()["data"]
    assert all(t["to_branch_id"] == "b-A" for t in st_list)
    assert any(t["id"] == tr_id for t in st_list)

    # Only warehouse_staff can dispatch
    assert client.post(f"/api/v1/transfers/{tr_id}/dispatch", headers=tokens["store"]).status_code == 403
    disp = client.post(f"/api/v1/transfers/{tr_id}/dispatch", headers=tokens["wh"])
    assert disp.status_code == 200
    assert disp.json()["status"] == "in_transit"

    # store_staff b-A CANNOT receive tr-210 (destined to b-D)
    assert client.post("/api/v1/transfers/tr-210/receive", headers=tokens["store"], json={"items": []}).status_code == 403
    # warehouse_staff CANNOT receive transfer at store
    assert client.post(f"/api/v1/transfers/{tr_id}/receive", headers=tokens["wh"], json={"items": []}).status_code == 403

    # store_staff b-A CAN receive tr_id destined to b-A
    rcv = client.post(f"/api/v1/transfers/{tr_id}/receive", headers=tokens["store"], json={"items": []})
    assert rcv.status_code == 200
    assert rcv.json()["status"] == "received"


def test_field_tasks_fill_shelf_auto_complete_run_and_notifications(p4_env):
    client, tokens, TestingSession = p4_env

    with TestingSession() as db:
        snap = Snapshot(id="snap-test-t", taken_at=now_utc(), checksum="abc")
        db.add(snap)
        db.flush()
        run = AgentRun(
            id="run-test-t",
            snapshot_id=snap.id,
            goal="Test tasks",
            trigger="manual",
            status="executing",
            started_by="u-01",
            created_at=now_utc(),
        )
        db.add(run)
        db.flush()
        # Ensure branch A backroom has stock for p-002 to move to shelf
        back_inv = db.get(Inventory, ("p-002", "loc-A-back"))
        if back_inv:
            back_inv.on_hand = 40
        else:
            db.add(Inventory(product_id="p-002", location_id="loc-A-back", on_hand=40, on_order=0, min_level=5, max_level=100, safety_stock=5, rop=15, status="ok"))
        ft = FieldTask(
            id="ft-fill-A",
            run_id=run.id,
            assignee_role="store_staff",
            branch_id="b-A",
            type="fill_shelf",
            ref_type="product",
            ref_id="p-002",
            status="open",
            due_at=now_utc() + timedelta(hours=12),
        )
        db.add(ft)
        db.commit()

    # warehouse_staff cannot see or complete store_staff task
    assert client.post("/api/v1/tasks/ft-fill-A/complete", headers=tokens["wh"]).status_code == 403

    my_tasks = client.get("/api/v1/me/tasks?status=open", headers=tokens["store"]).json()["data"]
    assert any(t["id"] == "ft-fill-A" for t in my_tasks)

    comp = client.post("/api/v1/tasks/ft-fill-A/complete", headers=tokens["store"])
    assert comp.status_code == 200
    assert comp.json()["task"]["status"] == "done"
    assert comp.json()["moved_qty"] == 24
    assert comp.json()["run_completed"] is True

    # Notifications list & mark read
    notifs = client.get("/api/v1/notifications", headers=tokens["store"]).json()["data"]
    assert len(notifs) >= 1
    nid = notifs[0]["id"]
    rd = client.post(f"/api/v1/notifications/{nid}/read", headers=tokens["store"])
    assert rd.status_code == 200
    assert rd.json()["read_at"] is not None
