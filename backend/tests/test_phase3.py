import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings  # noqa: E402
from app.database import Base, get_db  # noqa: E402
import app.models  # noqa: E402, F401
from app.main import app  # noqa: E402
from app.models.agent import PendingAction  # noqa: E402
from scripts.seed_data import seed_database  # noqa: E402


def _login(client: TestClient, email: str) -> dict[str, str]:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": "demo1234"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.fixture(scope="module")
def p3_env(tmp_path_factory):
    get_settings.cache_clear()
    db_file = tmp_path_factory.mktemp("db_p3") / "test_p3.db"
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


def test_dashboard_summary_and_store_staff_filter(p3_env):
    client, tokens, _ = p3_env

    mgr_sum = client.get("/api/v1/dashboard/summary", headers=tokens["mgr"])
    assert mgr_sum.status_code == 200
    assert len(mgr_sum.json()["branch_health"]) == 4
    assert mgr_sum.json()["branch_filter"] is None

    store_sum = client.get("/api/v1/dashboard/summary", headers=tokens["store"])
    assert store_sum.status_code == 200
    assert store_sum.json()["branch_filter"] == "b-A"
    assert len(store_sum.json()["branch_health"]) == 1
    assert store_sum.json()["branch_health"][0]["branch_id"] == "b-A"


def test_master_reads_and_crud_rbac(p3_env):
    client, tokens, _ = p3_env

    assert client.get("/api/v1/branches", headers=tokens["store"]).json()["meta"]["total"] == 4
    assert client.get("/api/v1/locations", headers=tokens["wh"]).json()["meta"]["total"] == 9
    assert client.get("/api/v1/sectors", headers=tokens["inv"]).json()["meta"]["total"] == 2
    assert client.get("/api/v1/categories", headers=tokens["proc"]).json()["meta"]["total"] == 6
    assert client.get("/api/v1/products?limit=10", headers=tokens["store"]).json()["meta"]["total"] == 40
    assert client.get("/api/v1/suppliers", headers=tokens["proc"]).json()["meta"]["total"] == 4

    # Non-manager gets 403 FORBIDDEN on product/supplier mutations
    denied_prod = client.post(
        "/api/v1/products",
        headers=tokens["inv"],
        json={"sku": "SKU-999", "name": "Tes", "category_id": "cat-instant", "cost_price": 5000, "sell_price": 7000},
    )
    assert denied_prod.status_code == 403
    assert denied_prod.json() == {"error": {"code": "FORBIDDEN", "message": "Peran tidak berwenang"}}

    # Manager can create and patch product & supplier
    new_p = client.post(
        "/api/v1/products",
        headers=tokens["mgr"],
        json={"sku": "SKU-999", "name": "Snack Uji", "category_id": "cat-snack", "cost_price": 5000, "sell_price": 7000},
    )
    assert new_p.status_code == 201
    pid = new_p.json()["id"]
    upd_p = client.patch(f"/api/v1/products/{pid}", headers=tokens["mgr"], json={"sell_price": 8000})
    assert upd_p.status_code == 200
    assert upd_p.json()["sell_price"] == 8000

    denied_sup = client.post("/api/v1/suppliers", headers=tokens["proc"], json={"name": "CV Uji", "reliability_score": 0.9})
    assert denied_sup.status_code == 403

    new_s = client.post("/api/v1/suppliers", headers=tokens["mgr"], json={"name": "CV Uji", "reliability_score": 0.88})
    assert new_s.status_code == 201
    sid = new_s.json()["id"]
    upd_s = client.patch(f"/api/v1/suppliers/{sid}", headers=tokens["mgr"], json={"reliability_score": 0.95})
    assert upd_s.status_code == 200
    assert upd_s.json()["reliability_score"] == 0.95


def test_category_preview_and_patch_recalculation(p3_env):
    client, tokens, _ = p3_env

    # Non-manager blocked
    assert client.post("/api/v1/categories/cat-instant/preview", headers=tokens["proc"], json={"service_level": 99}).status_code == 403

    before_cats = client.get("/api/v1/categories", headers=tokens["mgr"]).json()["data"]
    instant_before = next(c for c in before_cats if c["id"] == "cat-instant")
    assert instant_before["service_level"] == 95

    # Preview does NOT mutate DB
    prev = client.post(
        "/api/v1/categories/cat-instant/preview",
        headers=tokens["mgr"],
        json={"service_level": 99, "default_lead_time_days": 5},
    )
    assert prev.status_code == 200
    prev_json = prev.json()
    assert prev_json["avg_rop_after"] > prev_json["avg_rop_before"]

    after_preview_cats = client.get("/api/v1/categories", headers=tokens["mgr"]).json()["data"]
    instant_after_prev = next(c for c in after_preview_cats if c["id"] == "cat-instant")
    assert instant_after_prev["service_level"] == 95

    # PATCH mutates DB & recalculates inventory
    patch = client.patch(
        "/api/v1/categories/cat-instant",
        headers=tokens["mgr"],
        json={"service_level": 99, "default_lead_time_days": 5},
    )
    assert patch.status_code == 200
    assert patch.json()["service_level"] == 99
    assert patch.json()["recalculated_inventory"] > 0


def test_inventory_isolation_and_detail(p3_env):
    client, tokens, _ = p3_env

    # store_staff trying to pass branch_id=b-B still gets scoped strictly to b-A
    inv_store = client.get("/api/v1/inventory?branch_id=b-B&limit=200", headers=tokens["store"]).json()["data"]
    assert len(inv_store) > 0
    assert all(item["branch_id"] == "b-A" for item in inv_store)

    # store_staff gets 403 accessing branch b-B detail directly
    blocked_detail = client.get("/api/v1/inventory/p-001/loc-B-shelf", headers=tokens["store"])
    assert blocked_detail.status_code == 403
    assert blocked_detail.json()["error"]["code"] == "FORBIDDEN"

    # store_staff allowed on own branch b-A
    ok_detail = client.get("/api/v1/inventory/p-001/loc-A-shelf", headers=tokens["store"])
    assert ok_detail.status_code == 200
    assert ok_detail.json()["forecast"]["rop"] >= 1
    assert len(ok_detail.json()["supplier_options"]) == 3

    # sales daily scoped for store_staff
    sales_res = client.get("/api/v1/sales/daily?product_id=p-001&branch_id=b-B&days=7", headers=tokens["store"])
    assert sales_res.status_code == 200
    assert len(sales_res.json()["data"]) == 7

    # stock movements
    mvs = client.get("/api/v1/stock-movements", headers=tokens["mgr"])
    assert mvs.status_code == 200
    assert len(mvs.json()["data"]) >= 1


def test_stock_count_flow_and_rbac(p3_env):
    client, tokens, TestingSession = p3_env

    # warehouse_staff & store_staff cannot create stock count
    assert client.post("/api/v1/stock-counts", headers=tokens["wh"], json={"location_id": "loc-A-shelf"}).status_code == 403
    assert client.post("/api/v1/stock-counts", headers=tokens["store"], json={"location_id": "loc-A-shelf"}).status_code == 403

    # inventory_staff creates stock count, records variance, submits -> creates pending_action stock_adjustment
    sc = client.post("/api/v1/stock-counts", headers=tokens["inv"], json={"location_id": "loc-A-shelf"})
    assert sc.status_code == 201
    count_id = sc.json()["id"]

    # Mie Goreng Cabang A system_qty=18 -> counted_qty=14 (variance -4)
    it1 = client.post(
        f"/api/v1/stock-counts/{count_id}/items",
        headers=tokens["inv"],
        json={"product_id": "p-001", "counted_qty": 14},
    )
    assert it1.status_code == 200
    assert it1.json()["system_qty"] == 18
    assert it1.json()["variance"] == -4

    sub = client.post(f"/api/v1/stock-counts/{count_id}/submit", headers=tokens["inv"])
    assert sub.status_code == 200
    assert sub.json()["status"] == "submitted"
    pa_ids = sub.json()["pending_action_ids"]
    assert len(pa_ids) == 1

    with TestingSession() as db:
        pa = db.get(PendingAction, pa_ids[0])
        assert pa is not None
        assert pa.action_type == "stock_adjustment"
        assert pa.required_role == "ops_manager"
        assert pa.payload_json["delta"] == -4
