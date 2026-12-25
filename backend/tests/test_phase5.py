import os
import sys
import time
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
import app.routers.admin as admin_mod  # noqa: E402
import app.services.agent_orchestrator as orch_mod  # noqa: E402
import app.services.supplier_sim as sim_mod  # noqa: E402
from app.main import app  # noqa: E402
from app.tools.registry import execute_tool  # noqa: E402
from app.exceptions import AppError  # noqa: E402
from scripts.seed_data import seed_database  # noqa: E402


def _login(client: TestClient, email: str) -> dict[str, str]:
    res = client.post("/api/v1/auth/login", json={"email": email, "password": "demo1234"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


@pytest.fixture(scope="module")
def p5_env(tmp_path_factory):
    get_settings.cache_clear()
    db_file = tmp_path_factory.mktemp("db_p5") / "test_p5.db"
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
    orig_admin_eng = admin_mod.engine
    orch_mod.SessionLocal = TestingSession
    sim_mod.SessionLocal = TestingSession
    admin_mod.engine = engine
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
    orch_mod.SessionLocal = orig_orch
    sim_mod.SessionLocal = orig_sim
    admin_mod.engine = orig_admin_eng
    engine.dispose()


def test_agent_registry_and_tool_locking(p5_env):
    client, tokens, TestingSession = p5_env

    agents = client.get("/api/v1/agents", headers=tokens["wh"]).json()["data"]
    assert len(agents) == 5
    names = {a["id"] for a in agents}
    assert names == {"ino", "wiro", "prima", "tari", "manager"}

    with TestingSession() as db:
        with pytest.raises(AppError) as exc:
            # Ino (inventory) MUST NOT call draft_purchase_order!
            execute_tool(db, "draft_purchase_order", {"supplier_id": "sup-01", "items": []}, division="inventory")
        assert exc.value.code == "TOOL_FORBIDDEN"


def test_full_10_step_multi_agent_pipeline_and_sse(p5_env):
    client, tokens, _ = p5_env

    # Non-manager blocked from starting a run
    assert client.post("/api/v1/agent/runs", headers=tokens["proc"], json={"goal": "Test", "trigger": "manual"}).status_code == 403
    assert client.post("/api/v1/agent/runs", headers=tokens["store"], json={"goal": "Test", "trigger": "manual"}).status_code == 403

    start = client.post(
        "/api/v1/agent/runs",
        headers=tokens["mgr"],
        json={"goal": "Analisis stok seluruh cabang dan susun Brief terbaik", "trigger": "manual"},
    )
    assert start.status_code == 202
    run_id = start.json()["run_id"]
    assert start.json()["snapshot_id"]

    # Wait for 4 parallel divisions + synthesis to finish
    detail = None
    for _ in range(50):
        r = client.get(f"/api/v1/agent/runs/{run_id}", headers=tokens["mgr"])
        assert r.status_code == 200
        detail = r.json()
        if detail["status"] in ("waiting_approval", "executing", "completed"):
            break
        time.sleep(0.1)

    assert detail is not None
    assert detail["status"] in ("waiting_approval", "executing")

    # Verify all 4 division reports exist
    divs = client.get(f"/api/v1/agent/runs/{run_id}/divisions", headers=tokens["mgr"]).json()["divisions"]
    for d in ("inventory", "warehouse", "procurement", "store"):
        assert len(divs[d]) > 0

    # Verify Brief Manager per category & item detail
    brief = client.get(f"/api/v1/briefs/{run_id}", headers=tokens["proc"])
    assert brief.status_code == 200
    assert brief.json()["total_items"] > 0
    first_cat_items = next(iter(brief.json()["by_category"].values()))
    bi_id = first_cat_items[0]["id"]
    bi_det = client.get(f"/api/v1/briefs/items/{bi_id}", headers=tokens["mgr"])
    assert bi_det.status_code == 200

    # Send brief summary to Telegram manually (graceful skipped when no token)
    tg_brief = client.post(f"/api/v1/briefs/{run_id}/telegram", headers=tokens["proc"])
    assert tg_brief.status_code == 200
    assert tg_brief.json()["status"] in ("sent", "skipped", "failed")

    # Close run manually by manager (Step 9 -> Step 10 Telegram final report)
    closed = client.post(f"/api/v1/agent/runs/{run_id}/close", headers=tokens["mgr"])
    assert closed.status_code == 200
    assert closed.json()["status"] == "completed"
    assert closed.json()["completion_reason"] == "closed_by_manager"

    # Stream SSE replays all key v2 events
    with client.stream("GET", f"/api/v1/agent/runs/{run_id}/stream", headers=tokens["mgr"]) as sse:
        assert sse.status_code == 200
        body = "".join(sse.iter_text())
        assert "event: snapshot.created" in body
        assert "event: division.started" in body
        assert "event: division.report" in body
        assert "event: brief.ready" in body
        assert "event: run.completed" in body
        assert "event: telegram.sent" in body

    # Cancel endpoint check on a fresh run
    r2 = client.post("/api/v1/agent/runs", headers=tokens["mgr"], json={"goal": "Cancel test", "trigger": "manual"})
    rid2 = r2.json()["run_id"]
    cn = client.post(f"/api/v1/agent/runs/{rid2}/cancel", headers=tokens["mgr"])
    assert cn.status_code == 200
    assert cn.json()["status"] == "cancelled"


def test_telegram_audit_and_demo_tools(p5_env):
    client, tokens, _ = p5_env

    # Telegram settings (ops_manager only)
    assert client.get("/api/v1/telegram/settings", headers=tokens["proc"]).status_code == 403
    upd_tg = client.put("/api/v1/telegram/settings", headers=tokens["mgr"], json={"chat_id": "123456", "is_enabled": False})
    assert upd_tg.status_code == 200
    assert upd_tg.json()["chat_id"] == "123456"

    tst = client.post("/api/v1/telegram/test", headers=tokens["mgr"])
    assert tst.status_code == 200
    log_id = tst.json()["id"]

    logs = client.get("/api/v1/telegram/logs", headers=tokens["proc"])
    assert logs.status_code == 200
    assert len(logs.json()["data"]) >= 1

    rs = client.post(f"/api/v1/telegram/logs/{log_id}/resend", headers=tokens["mgr"])
    assert rs.status_code == 200
    assert rs.json()["attempts"] == 2

    # Audit logs RBAC (store_staff gets 403)
    assert client.get("/api/v1/audit-logs", headers=tokens["store"]).status_code == 403
    aud = client.get("/api/v1/audit-logs", headers=tokens["inv"])
    assert aud.status_code == 200
    assert len(aud.json()["data"]) > 0

    # Demo tools (ops_manager only)
    assert client.post("/api/v1/dev/fast-forward", headers=tokens["proc"]).status_code == 403
    ff = client.post("/api/v1/dev/fast-forward", headers=tokens["mgr"])
    assert ff.status_code == 200
    assert "po_shipped" in ff.json()

    sp = client.post("/api/v1/dev/simulate", headers=tokens["mgr"], json={"scenario": "demand_spike"})
    assert sp.status_code == 200

    dl = client.post("/api/v1/dev/simulate", headers=tokens["mgr"], json={"scenario": "supplier_delay"})
    assert dl.status_code == 200

    sd = client.post("/api/v1/dev/simulate", headers=tokens["mgr"], json={"scenario": "short_delivery"})
    assert sd.status_code == 200

    # Reset seed data on isolated temp test DB
    assert client.post("/api/v1/dev/simulate/reset", headers=tokens["wh"]).status_code == 403
    rst = client.post("/api/v1/dev/simulate/reset", headers=tokens["mgr"])
    assert rst.status_code == 200
    assert rst.json()["reset"] is True
    assert rst.json()["products"] == 40
