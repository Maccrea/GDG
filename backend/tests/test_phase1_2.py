import os
import sys
from pathlib import Path

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, inspect
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings  # noqa: E402
from app.database import Base, get_db  # noqa: E402
import app.models  # noqa: E402, F401
from app.main import app  # noqa: E402
from app.security import can_decide, decode_access_token, require_role  # noqa: E402
from scripts.seed_data import seed_database  # noqa: E402


@pytest.fixture(scope="module")
def v2_client(tmp_path_factory):
    get_settings.cache_clear()
    db_file = tmp_path_factory.mktemp("db_v2") / "test_jagarak_v2.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _set_pragma(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    Base.metadata.create_all(bind=engine)
    with TestingSession() as db:
        seed_result = seed_database(db)

    def _override_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db

    # Mount a temporary RBAC test route (only for testing require_role dependency)
    @app.get("/api/v1/_test/manager-only")
    def _manager_only(user=Depends(require_role("ops_manager"))):
        return {"ok": True, "role": user.role}

    with TestClient(app) as client:
        yield client, engine, seed_result

    app.dependency_overrides.clear()
    app.router.routes = [r for r in app.router.routes if getattr(r, "path", "") != "/api/v1/_test/manager-only"]
    engine.dispose()


def test_33_tables_and_seed_counts(v2_client):
    _client, engine, seed_result = v2_client
    table_names = inspect(engine).get_table_names()
    assert len(Base.metadata.tables) == 33
    assert len(table_names) == 33
    assert seed_result["seeded"] is True
    assert seed_result["users"] == 5
    assert seed_result["branches"] == 4
    assert seed_result["locations"] == 9
    assert seed_result["sectors"] == 2
    assert seed_result["categories"] == 6
    assert seed_result["products"] == 40
    assert seed_result["sales_daily_rows"] == 14400
    assert seed_result["inventory_rows"] == 360


def test_health_endpoints(v2_client):
    client, _, _ = v2_client
    for path in ("/health", "/api/v1/health"):
        res = client.get(path)
        assert res.status_code == 200
        assert res.json()["status"] == "ok"


@pytest.mark.parametrize(
    "email,expected_id,expected_role,expected_branch",
    [
        ("manajer@jagarak.id", "u-01", "ops_manager", None),
        ("inventory@jagarak.id", "u-02", "inventory_staff", None),
        ("gudang@jagarak.id", "u-03", "warehouse_staff", None),
        ("procurement@jagarak.id", "u-04", "procurement_staff", None),
        ("toko@jagarak.id", "u-05", "store_staff", "b-A"),
    ],
)
def test_login_all_5_demo_roles_and_jwt_claims(v2_client, email, expected_id, expected_role, expected_branch):
    client, _, _ = v2_client
    res = client.post("/api/v1/auth/login", json={"email": email, "password": "demo1234"})
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["token_type"] == "bearer"
    assert data["user"]["id"] == expected_id
    assert data["user"]["role"] == expected_role
    assert data["user"]["branch_id"] == expected_branch

    claims = decode_access_token(data["access_token"])
    assert claims["sub"] == expected_id
    assert claims["role"] == expected_role
    assert claims["branch_id"] == expected_branch

    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {data['access_token']}"})
    assert me.status_code == 200
    assert me.json()["role"] == expected_role
    assert me.json()["branch_id"] == expected_branch


def test_rbac_401_and_exact_403_format(v2_client):
    client, _, _ = v2_client

    no_tok = client.get("/api/v1/auth/me")
    assert no_tok.status_code == 401
    assert no_tok.json()["error"]["code"] == "UNAUTHORIZED"

    toko_token = client.post("/api/v1/auth/login", json={"email": "toko@jagarak.id", "password": "demo1234"}).json()["access_token"]
    mgr_token = client.post("/api/v1/auth/login", json={"email": "manajer@jagarak.id", "password": "demo1234"}).json()["access_token"]

    denied = client.get("/api/v1/_test/manager-only", headers={"Authorization": f"Bearer {toko_token}"})
    assert denied.status_code == 403
    assert denied.json() == {"error": {"code": "FORBIDDEN", "message": "Peran tidak berwenang"}}

    allowed = client.get("/api/v1/_test/manager-only", headers={"Authorization": f"Bearer {mgr_token}"})
    assert allowed.status_code == 200
    assert allowed.json()["role"] == "ops_manager"


def test_can_decide_matrix():
    # purchase_order < 5_000_000
    assert can_decide("ops_manager", "purchase_order", {"total": 2000000}) is True
    assert can_decide("procurement_staff", "purchase_order", {"total": 4999999}) is True
    assert can_decide("inventory_staff", "purchase_order", {"total": 1000000}) is False
    assert can_decide("warehouse_staff", "purchase_order", {"total": 1000000}) is False
    assert can_decide("store_staff", "purchase_order", {"total": 1000000}) is False

    # purchase_order >= 5_000_000
    assert can_decide("ops_manager", "purchase_order", {"total": 5000000}) is True
    assert can_decide("procurement_staff", "purchase_order", {"total": 5000000}) is False
    assert can_decide("procurement_staff", "purchase_order", {"total": 9000000}) is False

    # stock_transfer
    assert can_decide("ops_manager", "stock_transfer", {}) is True
    assert can_decide("procurement_staff", "stock_transfer", {}) is True
    assert can_decide("store_staff", "stock_transfer", {}) is False

    # stock_adjustment & invoice_release
    for atype in ("stock_adjustment", "invoice_release"):
        assert can_decide("ops_manager", atype, {}) is True
        assert can_decide("procurement_staff", atype, {}) is False
        assert can_decide("inventory_staff", atype, {}) is False
        assert can_decide("warehouse_staff", atype, {}) is False
        assert can_decide("store_staff", atype, {}) is False
