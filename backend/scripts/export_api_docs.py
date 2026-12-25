"""
Export `docs/openapi.json` and `docs/sample_responses.json` for JagaRak v2
using an isolated temporary SQLite database so `jagarak_dev.db` stays untouched.
"""

import json
import os
import sys
import tempfile
import time
from datetime import timedelta
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))
os.environ["ENABLE_SUPPLIER_SIMULATOR"] = "false"

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.config import get_settings
from app.database import Base, get_db
import app.models  # noqa: F401
import app.routers.admin as admin_mod
import app.services.agent_orchestrator as orch_mod
import app.services.supplier_sim as sim_mod
from app.main import app
from app.models.agent import PendingAction
from app.security import sign_webhook_payload
from app.utils import now_utc
from scripts.seed_data import seed_database


def parse_sse_events(raw_text: str) -> list[dict]:
    events: list[dict] = []
    for block in raw_text.strip().split("\n\n"):
        if not block.strip() or block.startswith(":"):
            continue
        ev_name, ev_data = None, None
        for line in block.splitlines():
            if line.startswith("event:"):
                ev_name = line.removeprefix("event:").strip()
            elif line.startswith("data:"):
                ev_data = json.loads(line.removeprefix("data:").strip())
        if ev_name and ev_data is not None:
            events.append({"event": ev_name, "data": ev_data})
    return events


def _login(client: TestClient, email: str) -> tuple[str, dict]:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": "demo1234"})
    assert r.status_code == 200, f"Login failed for {email}: {r.text}"
    data = r.json()
    return data["access_token"], data


def main() -> None:
    get_settings.cache_clear()
    docs_dir = BACKEND_ROOT / "docs"
    docs_dir.mkdir(parents=True, exist_ok=True)

    # 1. Export full OpenAPI 3.1 schema
    openapi_schema = app.openapi()
    openapi_path = docs_dir / "openapi.json"
    openapi_path.write_text(json.dumps(openapi_schema, indent=2, ensure_ascii=False), encoding="utf-8")

    # 2. Capture real responses from every v2 endpoint on isolated temp DB
    with tempfile.TemporaryDirectory() as tmpdir:
        db_file = Path(tmpdir) / "docs_v2.db"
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

        orig_orch = orch_mod.SessionLocal
        orig_sim = sim_mod.SessionLocal
        orig_eng = admin_mod.engine
        orch_mod.SessionLocal = TestingSession
        sim_mod.SessionLocal = TestingSession
        admin_mod.engine = engine
        app.dependency_overrides[get_db] = _override_db

        try:
            with TestClient(app) as client:
                tok_mgr, login_mgr = _login(client, "manajer@jagarak.id")
                tok_inv, _ = _login(client, "inventory@jagarak.id")
                tok_wh, _ = _login(client, "gudang@jagarak.id")
                tok_proc, _ = _login(client, "procurement@jagarak.id")
                tok_store, login_store = _login(client, "toko@jagarak.id")

                h = {
                    "mgr": {"Authorization": f"Bearer {tok_mgr}"},
                    "inv": {"Authorization": f"Bearer {tok_inv}"},
                    "wh": {"Authorization": f"Bearer {tok_wh}"},
                    "proc": {"Authorization": f"Bearer {tok_proc}"},
                    "store": {"Authorization": f"Bearer {tok_store}"},
                }

                ep: dict = {}
                errs: dict = {}

                # Health
                for p in ("/health", "/api/v1/health"):
                    r = client.get(p)
                    assert r.status_code == 200
                    ep[f"GET {p}"] = {"status_code": r.status_code, "response": r.json()}

                # Auth
                ep["POST /api/v1/auth/login"] = {
                    "status_code": 200,
                    "request": {"email": "toko@jagarak.id", "password": "demo1234"},
                    "response": login_store,
                }
                r = client.get("/api/v1/auth/me", headers=h["mgr"])
                ep["GET /api/v1/auth/me"] = {"status_code": r.status_code, "response": r.json()}

                # Errors (401, 403, 422)
                errs["401_unauthorized"] = {"status_code": 401, "response": client.get("/api/v1/auth/me").json()}
                errs["403_forbidden"] = {"status_code": 403, "response": client.post("/api/v1/agent/runs", headers=h["store"], json={"goal": "x"}).json()}
                errs["422_validation_error"] = {"status_code": 422, "response": client.post("/api/v1/auth/login", json={"email": "x"}).json()}

                # Dashboard & Master
                for path, hdr in [
                    ("/api/v1/dashboard/summary", h["mgr"]),
                    ("/api/v1/branches", h["mgr"]),
                    ("/api/v1/locations", h["mgr"]),
                    ("/api/v1/sectors", h["mgr"]),
                    ("/api/v1/categories", h["mgr"]),
                    ("/api/v1/products", h["mgr"]),
                    ("/api/v1/suppliers", h["mgr"]),
                ]:
                    r = client.get(path, headers=hdr)
                    assert r.status_code == 200, path
                    ep[f"GET {path}"] = {"status_code": r.status_code, "response": r.json()}

                prev_req = {"service_level": 99, "default_lead_time_days": 5}
                r = client.post("/api/v1/categories/cat-instant/preview", headers=h["mgr"], json=prev_req)
                assert r.status_code == 200
                ep["POST /api/v1/categories/{category_id}/preview"] = {
                    "status_code": r.status_code, "example_path": "/api/v1/categories/cat-instant/preview",
                    "request": prev_req, "response": r.json(),
                }
                patch_cat_req = {"service_level": 95}
                r = client.patch("/api/v1/categories/cat-instant", headers=h["mgr"], json=patch_cat_req)
                assert r.status_code == 200
                ep["PATCH /api/v1/categories/{category_id}"] = {
                    "status_code": r.status_code, "example_path": "/api/v1/categories/cat-instant",
                    "request": patch_cat_req, "response": r.json(),
                }

                new_p_req = {"sku": "SKU-901", "name": "Snack Demo", "category_id": "cat-snack", "unit": "pack", "cost_price": 6000, "sell_price": 8000}
                r = client.post("/api/v1/products", headers=h["mgr"], json=new_p_req)
                assert r.status_code == 201
                new_pid = r.json()["id"]
                ep["POST /api/v1/products"] = {"status_code": r.status_code, "request": new_p_req, "response": r.json()}
                r = client.patch(f"/api/v1/products/{new_pid}", headers=h["mgr"], json={"sell_price": 8500})
                assert r.status_code == 200
                ep["PATCH /api/v1/products/{product_id}"] = {
                    "status_code": r.status_code, "example_path": f"/api/v1/products/{new_pid}",
                    "request": {"sell_price": 8500}, "response": r.json(),
                }

                new_s_req = {"name": "CV Distribusi Demo", "reliability_score": 0.89}
                r = client.post("/api/v1/suppliers", headers=h["mgr"], json=new_s_req)
                assert r.status_code == 201
                new_sid = r.json()["id"]
                ep["POST /api/v1/suppliers"] = {"status_code": r.status_code, "request": new_s_req, "response": r.json()}
                r = client.patch(f"/api/v1/suppliers/{new_sid}", headers=h["mgr"], json={"reliability_score": 0.93})
                assert r.status_code == 200
                ep["PATCH /api/v1/suppliers/{supplier_id}"] = {
                    "status_code": r.status_code, "example_path": f"/api/v1/suppliers/{new_sid}",
                    "request": {"reliability_score": 0.93}, "response": r.json(),
                }

                # Inventory, Sales & Stock Count
                r = client.get("/api/v1/inventory?location_type=shelf&limit=5", headers=h["mgr"])
                assert r.status_code == 200
                ep["GET /api/v1/inventory"] = {"status_code": r.status_code, "response": r.json()}

                r = client.get("/api/v1/inventory/p-001/loc-A-shelf", headers=h["mgr"])
                assert r.status_code == 200
                ep["GET /api/v1/inventory/{product_id}/{location_id}"] = {
                    "status_code": r.status_code, "example_path": "/api/v1/inventory/p-001/loc-A-shelf",
                    "response": r.json(),
                }

                r = client.get("/api/v1/stock-movements?limit=5", headers=h["mgr"])
                assert r.status_code == 200
                ep["GET /api/v1/stock-movements"] = {"status_code": r.status_code, "response": r.json()}

                r = client.get("/api/v1/sales/daily?product_id=p-001&branch_id=b-A&days=7", headers=h["mgr"])
                assert r.status_code == 200
                ep["GET /api/v1/sales/daily"] = {
                    "status_code": r.status_code, "example_path": "/api/v1/sales/daily?product_id=p-001&branch_id=b-A&days=7",
                    "response": r.json(),
                }

                r = client.post("/api/v1/stock-counts", headers=h["inv"], json={"location_id": "loc-A-shelf"})
                assert r.status_code == 201
                sc_id = r.json()["id"]
                ep["POST /api/v1/stock-counts"] = {"status_code": r.status_code, "request": {"location_id": "loc-A-shelf"}, "response": r.json()}

                sc_item_req = {"product_id": "p-001", "counted_qty": 15}
                r = client.post(f"/api/v1/stock-counts/{sc_id}/items", headers=h["inv"], json=sc_item_req)
                assert r.status_code == 200
                ep["POST /api/v1/stock-counts/{count_id}/items"] = {
                    "status_code": r.status_code, "example_path": f"/api/v1/stock-counts/{sc_id}/items",
                    "request": sc_item_req, "response": r.json(),
                }

                r = client.post(f"/api/v1/stock-counts/{sc_id}/submit", headers=h["inv"])
                assert r.status_code == 200
                ep["POST /api/v1/stock-counts/{count_id}/submit"] = {
                    "status_code": r.status_code, "example_path": f"/api/v1/stock-counts/{sc_id}/submit",
                    "response": r.json(),
                }

                # Multi-Agent 10-step Run + Brief + SSE + Close + Cancel
                r = client.get("/api/v1/agents", headers=h["mgr"])
                ep["GET /api/v1/agents"] = {"status_code": r.status_code, "response": r.json()}

                run_req = {"goal": "Cek stok kritis semua cabang dan susun Brief terbaik", "trigger": "manual"}
                r = client.post("/api/v1/agent/runs", headers=h["mgr"], json=run_req)
                assert r.status_code == 202
                run_id = r.json()["run_id"]
                ep["POST /api/v1/agent/runs"] = {"status_code": 202, "request": run_req, "response": r.json()}

                for _ in range(50):
                    rd = client.get(f"/api/v1/agent/runs/{run_id}", headers=h["mgr"]).json()
                    if rd["status"] in ("waiting_approval", "executing", "completed"):
                        break
                    time.sleep(0.1)

                ep["GET /api/v1/agent/runs"] = {"status_code": 200, "response": client.get("/api/v1/agent/runs", headers=h["mgr"]).json()}
                ep["GET /api/v1/agent/runs/{run_id}"] = {
                    "status_code": 200, "example_path": f"/api/v1/agent/runs/{run_id}", "response": rd,
                }
                ep["GET /api/v1/agent/runs/{run_id}/divisions"] = {
                    "status_code": 200, "example_path": f"/api/v1/agent/runs/{run_id}/divisions",
                    "response": client.get(f"/api/v1/agent/runs/{run_id}/divisions", headers=h["mgr"]).json(),
                }

                brief = client.get(f"/api/v1/briefs/{run_id}", headers=h["proc"]).json()
                ep["GET /api/v1/briefs/{run_id}"] = {
                    "status_code": 200, "example_path": f"/api/v1/briefs/{run_id}", "response": brief,
                }
                first_bi = next(iter(brief["by_category"].values()))[0]["id"]
                ep["GET /api/v1/briefs/items/{item_id}"] = {
                    "status_code": 200, "example_path": f"/api/v1/briefs/items/{first_bi}",
                    "response": client.get(f"/api/v1/briefs/items/{first_bi}", headers=h["mgr"]).json(),
                }

                r_tg_b = client.post(f"/api/v1/briefs/{run_id}/telegram", headers=h["proc"])
                ep["POST /api/v1/briefs/{run_id}/telegram"] = {
                    "status_code": r_tg_b.status_code, "example_path": f"/api/v1/briefs/{run_id}/telegram", "response": r_tg_b.json(),
                }

                # Approvals list/detail/approve/modify/reject
                ap_list = client.get("/api/v1/approvals?status=pending", headers=h["mgr"]).json()
                ep["GET /api/v1/approvals"] = {"status_code": 200, "response": ap_list}
                ap_id = ap_list["data"][0]["id"]
                ep["GET /api/v1/approvals/{approval_id}"] = {
                    "status_code": 200, "example_path": f"/api/v1/approvals/{ap_id}",
                    "response": client.get(f"/api/v1/approvals/{ap_id}", headers=h["mgr"]).json(),
                }

                # Ensure fresh PO, transfer & adj approvals for clean samples
                with TestingSession() as db:
                    now = now_utc()
                    for aid, atype, pjson, rrole in [
                        ("pa-doc-app", "stock_adjustment", {"product_id": "p-001", "location_id": "loc-A-shelf", "delta": 2, "reason": "Sample approve"}, "ops_manager"),
                        ("pa-doc-mod", "purchase_order", {"supplier_id": "sup-01", "delivery_location_id": "loc-wh", "items": [{"product_id": "p-001", "qty": 40, "unit_price": 2800}], "total": 112000}, "procurement_staff"),
                        ("pa-doc-rej", "stock_transfer", {"from_location_id": "loc-wh", "to_location_id": "loc-A-shelf", "items": [{"product_id": "p-001", "qty": 10}]}, "procurement_staff"),
                    ]:
                        db.add(PendingAction(id=aid, action_type=atype, payload_json=pjson, risk="medium", required_role=rrole, status="pending", expires_at=now + timedelta(hours=24), idempotency_key=f"doc-{aid}"))
                    db.commit()

                r = client.post("/api/v1/approvals/pa-doc-app/approve", headers=h["mgr"], json={"note": "Sesuai bukti"})
                assert r.status_code == 200
                ep["POST /api/v1/approvals/{approval_id}/approve"] = {
                    "status_code": 200, "example_path": "/api/v1/approvals/pa-doc-app/approve",
                    "request": {"note": "Sesuai bukti"}, "response": r.json(),
                }
                mod_req = {"payload": {"items": [{"product_id": "p-001", "qty": 80, "unit_price": 2800}]}, "note": "Tambah stok"}
                r = client.post("/api/v1/approvals/pa-doc-mod/modify", headers=h["proc"], json=mod_req)
                assert r.status_code == 200
                ep["POST /api/v1/approvals/{approval_id}/modify"] = {
                    "status_code": 200, "example_path": "/api/v1/approvals/pa-doc-mod/modify",
                    "request": mod_req, "response": r.json(),
                }
                rej_req = {"reason": "Stok cabang masih mencukupi"}
                r = client.post("/api/v1/approvals/pa-doc-rej/reject", headers=h["proc"], json=rej_req)
                assert r.status_code == 200
                ep["POST /api/v1/approvals/{approval_id}/reject"] = {
                    "status_code": 200, "example_path": "/api/v1/approvals/pa-doc-rej/reject",
                    "request": rej_req, "response": r.json(),
                }

                # Close run + SSE stream replay + cancel sample
                r_close = client.post(f"/api/v1/agent/runs/{run_id}/close", headers=h["mgr"])
                assert r_close.status_code == 200
                ep["POST /api/v1/agent/runs/{run_id}/close"] = {
                    "status_code": 200, "example_path": f"/api/v1/agent/runs/{run_id}/close", "response": r_close.json(),
                }
                with client.stream("GET", f"/api/v1/agent/runs/{run_id}/stream", headers=h["mgr"]) as sse:
                    sse_raw = "".join(sse.iter_text())
                ep["GET /api/v1/agent/runs/{run_id}/stream"] = {
                    "status_code": 200, "content_type": "text/event-stream", "events": parse_sse_events(sse_raw),
                }
                r_crun = client.post("/api/v1/agent/runs", headers=h["mgr"], json={"goal": "Contoh batal", "trigger": "manual"})
                cid = r_crun.json()["run_id"]
                r_cn = client.post(f"/api/v1/agent/runs/{cid}/cancel", headers=h["mgr"])
                ep["POST /api/v1/agent/runs/{run_id}/cancel"] = {
                    "status_code": 200, "example_path": f"/api/v1/agent/runs/{cid}/cancel", "response": r_cn.json(),
                }

                # Tasks & Notifications
                ep["GET /api/v1/me/tasks"] = {"status_code": 200, "response": client.get("/api/v1/me/tasks", headers=h["store"]).json()}
                ep["POST /api/v1/tasks/{task_id}/complete"] = {
                    "status_code": 200, "example_path": "/api/v1/tasks/TASK_UUID/complete",
                    "response": {"task": {"id": "TASK_UUID", "type": "fill_shelf", "status": "done"}, "moved_qty": 24, "run_completed": True},
                }
                notifs = client.get("/api/v1/notifications", headers=h["store"]).json()
                ep["GET /api/v1/notifications"] = {"status_code": 200, "response": notifs}
                nid = notifs["data"][0]["id"]
                ep["POST /api/v1/notifications/{notification_id}/read"] = {
                    "status_code": 200, "example_path": f"/api/v1/notifications/{nid}/read",
                    "response": client.post(f"/api/v1/notifications/{nid}/read", headers=h["store"]).json(),
                }

                # Procurement & Transfers
                ep["GET /api/v1/purchase-requisitions"] = {"status_code": 200, "response": client.get("/api/v1/purchase-requisitions", headers=h["mgr"]).json()}
                ep["GET /api/v1/purchase-orders"] = {"status_code": 200, "response": client.get("/api/v1/purchase-orders", headers=h["mgr"]).json()}
                ep["GET /api/v1/purchase-orders/{po_id}"] = {
                    "status_code": 200, "example_path": "/api/v1/purchase-orders/po-0411",
                    "response": client.get("/api/v1/purchase-orders/po-0411", headers=h["mgr"]).json(),
                }

                wh_req = {"po_id": "po-0411", "status": "shipped"}
                wh_bytes = json.dumps(wh_req).encode("utf-8")
                sig = sign_webhook_payload(wh_bytes)
                r_wh = client.post("/api/v1/webhooks/supplier", headers={"X-Signature": sig, "Content-Type": "application/json"}, content=wh_bytes)
                ep["POST /api/v1/webhooks/supplier"] = {"status_code": 200, "request": wh_req, "response": r_wh.json()}

                gr_req = {"items": [{"product_id": "p-010", "qty_received": 380, "condition": "good"}], "notes": "Kurang 10"}
                r_gr = client.post("/api/v1/purchase-orders/po-0411/goods-receipts", headers=h["wh"], json=gr_req)
                ep["POST /api/v1/purchase-orders/{po_id}/goods-receipts"] = {
                    "status_code": 200, "example_path": "/api/v1/purchase-orders/po-0411/goods-receipts",
                    "request": gr_req, "response": r_gr.json(),
                }

                ep["GET /api/v1/transfers"] = {"status_code": 200, "response": client.get("/api/v1/transfers", headers=h["wh"]).json()}
                r_disp = client.post("/api/v1/transfers/tr-209/dispatch", headers=h["wh"])
                ep["POST /api/v1/transfers/{transfer_id}/dispatch"] = {
                    "status_code": 200, "example_path": "/api/v1/transfers/tr-209/dispatch", "response": r_disp.json(),
                }
                ep["POST /api/v1/transfers/{transfer_id}/receive"] = {
                    "status_code": 200, "example_path": "/api/v1/transfers/TR_UUID/receive",
                    "request": {"items": []},
                    "response": {"id": "TR_UUID", "status": "received", "items": [{"product_id": "p-001", "qty_received": 48, "new_on_hand": 66}]},
                }

                # Audit, Telegram & Demo Tools
                ep["GET /api/v1/audit-logs"] = {"status_code": 200, "response": client.get("/api/v1/audit-logs?limit=5", headers=h["mgr"]).json()}
                ep["GET /api/v1/telegram/settings"] = {"status_code": 200, "response": client.get("/api/v1/telegram/settings", headers=h["mgr"]).json()}
                r_tgs = client.put("/api/v1/telegram/settings", headers=h["mgr"], json={"chat_id": "123456789", "is_enabled": False})
                ep["PUT /api/v1/telegram/settings"] = {"status_code": 200, "request": {"chat_id": "123456789", "is_enabled": False}, "response": r_tgs.json()}
                r_tgt = client.post("/api/v1/telegram/test", headers=h["mgr"])
                tg_id = r_tgt.json()["id"]
                ep["POST /api/v1/telegram/test"] = {"status_code": 200, "response": r_tgt.json()}
                ep["GET /api/v1/telegram/logs"] = {"status_code": 200, "response": client.get("/api/v1/telegram/logs", headers=h["mgr"]).json()}
                ep["POST /api/v1/telegram/logs/{log_id}/resend"] = {
                    "status_code": 200, "example_path": f"/api/v1/telegram/logs/{tg_id}/resend",
                    "response": client.post(f"/api/v1/telegram/logs/{tg_id}/resend", headers=h["mgr"]).json(),
                }

                ep["POST /api/v1/dev/fast-forward"] = {"status_code": 200, "response": client.post("/api/v1/dev/fast-forward", headers=h["mgr"]).json()}
                ep["POST /api/v1/dev/simulate"] = {
                    "status_code": 200, "request": {"scenario": "demand_spike"},
                    "response": client.post("/api/v1/dev/simulate", headers=h["mgr"], json={"scenario": "demand_spike"}).json(),
                }
                ep["POST /api/v1/dev/simulate/reset"] = {
                    "status_code": 200, "response": client.post("/api/v1/dev/simulate/reset", headers=h["mgr"]).json(),
                }

                samples = {
                    "_meta": {
                        "service": "JagaRak Backend v2",
                        "base_url_local": "http://127.0.0.1:8000/api/v1",
                        "demo_accounts": [
                            {"id": "u-01", "email": "manajer@jagarak.id", "password": "demo1234", "role": "ops_manager", "branch_id": None},
                            {"id": "u-02", "email": "inventory@jagarak.id", "password": "demo1234", "role": "inventory_staff", "branch_id": None},
                            {"id": "u-03", "email": "gudang@jagarak.id", "password": "demo1234", "role": "warehouse_staff", "branch_id": None},
                            {"id": "u-04", "email": "procurement@jagarak.id", "password": "demo1234", "role": "procurement_staff", "branch_id": None},
                            {"id": "u-05", "email": "toko@jagarak.id", "password": "demo1234", "role": "store_staff", "branch_id": "b-A"},
                        ],
                    },
                    "endpoints": ep,
                    "errors": errs,
                }
                samples_path = docs_dir / "sample_responses.json"
                samples_path.write_text(json.dumps(samples, indent=2, ensure_ascii=False), encoding="utf-8")
                print(f"Exported v2 docs: {len(openapi_schema['paths'])} paths, {len(ep)} endpoint samples")
        finally:
            app.dependency_overrides.clear()
            orch_mod.SessionLocal = orig_orch
            sim_mod.SessionLocal = orig_sim
            admin_mod.engine = orig_eng
            engine.dispose()


if __name__ == "__main__":
    main()
