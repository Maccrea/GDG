import threading
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from app.config import get_settings
from app.database import Base, SessionLocal, engine
import app.models  # noqa: F401 - register all 33 SQLAlchemy models
from app.exceptions import (
    AppError,
    app_error_handler,
    http_exception_handler,
    validation_error_handler,
)
from app.routers import admin, agent, approvals, auth, inventory, master, procurement, tasks, transfers

settings = get_settings()
_db_init_lock = threading.Lock()
_db_initialized = False


def ensure_db_ready() -> None:
    global _db_initialized
    if not settings.auto_init_db or _db_initialized:
        return
    with _db_init_lock:
        if _db_initialized:
            return
        from scripts.seed_data import seed_database

        Base.metadata.create_all(bind=engine)
        with SessionLocal() as db:
            seed_database(db)
        _db_initialized = True


@asynccontextmanager
async def lifespan(_: FastAPI):
    ensure_db_ready()
    yield


app = FastAPI(
    title=settings.app_name,
    version="2.0.0",
    description="Backend API & Multi-Agent SCM Orchestrator untuk JagaRak (v2)",
    lifespan=lifespan,
)

origins = settings.cors_origin_list
if "*" in origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=".*",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

app.add_exception_handler(AppError, app_error_handler)
app.add_exception_handler(RequestValidationError, validation_error_handler)
app.add_exception_handler(HTTPException, http_exception_handler)


@app.middleware("http")
async def ensure_db_on_first_request(request: Request, call_next):
    ensure_db_ready()
    return await call_next(request)

API_PREFIX = "/api/v1"
app.include_router(auth.router, prefix=API_PREFIX)
app.include_router(master.router, prefix=API_PREFIX)
app.include_router(inventory.router, prefix=API_PREFIX)
app.include_router(approvals.router, prefix=API_PREFIX)
app.include_router(procurement.router, prefix=API_PREFIX)
app.include_router(transfers.router, prefix=API_PREFIX)
app.include_router(tasks.router, prefix=API_PREFIX)
app.include_router(agent.router, prefix=API_PREFIX)
app.include_router(admin.router, prefix=API_PREFIX)


@app.get("/", tags=["Health"])
def root_info():
    return {
        "service": settings.app_name,
        "version": "2.0.0",
        "api_base": API_PREFIX,
        "health": f"{API_PREFIX}/health",
        "docs": "/docs",
    }


@app.get("/health", tags=["Health"])
@app.get(f"{API_PREFIX}/health", tags=["Health"])
def health_check():
    return {"status": "ok", "service": settings.app_name, "version": "2.0.0"}
