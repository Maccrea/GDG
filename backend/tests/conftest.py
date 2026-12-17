import os
import sys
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
import app.services.agent_orchestrator as orchestrator_mod  # noqa: E402
import app.services.supplier_sim as supplier_sim_mod  # noqa: E402
from app.main import app  # noqa: E402
from scripts.seed_data import seed_database  # noqa: E402


@pytest.fixture(scope="module")
def test_client(tmp_path_factory):
    get_settings.cache_clear()
    db_file = tmp_path_factory.mktemp("db") / "test_jagarak.db"
    test_engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(test_engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    TestingSessionLocal = sessionmaker(
        bind=test_engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    Base.metadata.create_all(bind=test_engine)
    with TestingSessionLocal() as db:
        seed_database(db)

    def _override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    orig_orch_session = orchestrator_mod.SessionLocal
    orig_sim_session = supplier_sim_mod.SessionLocal
    orchestrator_mod.SessionLocal = TestingSessionLocal
    supplier_sim_mod.SessionLocal = TestingSessionLocal
    app.dependency_overrides[get_db] = _override_get_db

    with TestClient(app) as client:
        yield client, TestingSessionLocal

    app.dependency_overrides.clear()
    orchestrator_mod.SessionLocal = orig_orch_session
    supplier_sim_mod.SessionLocal = orig_sim_session
    test_engine.dispose()


@pytest.fixture(scope="module")
def auth_headers(test_client):
    client, _ = test_client
    res = client.post(
        "/api/v1/auth/login",
        json={"email": "manajer@jagarak.id", "password": "demo1234"},
    )
    assert res.status_code == 200, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
