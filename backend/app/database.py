import os
from collections.abc import Generator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import certifi
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from app.config import get_settings


class Base(DeclarativeBase):
    pass


def normalize_database_url(raw_url: str) -> tuple[str, dict]:
    """
    Normalize cloud MySQL URLs (e.g. TiDB Cloud / Aiven / Railway):
    - Convert `mysql://` prefix to `mysql+pymysql://`
    - Strip unsupported PyMySQL query params (`ssl-mode`, `ssl`, `sslmode`)
      and attach proper TLS CA dict via `certifi` when connecting to cloud TLS DBs.
    """
    url = raw_url.strip()
    if url.startswith("mysql://"):
        url = "mysql+pymysql://" + url[len("mysql://"):]

    if url.startswith("sqlite"):
        if os.getenv("VERCEL") and url.startswith("sqlite:///./"):
            filename = url[len("sqlite:///./"):]
            url = f"sqlite:////tmp/{filename}"
        return url, {"check_same_thread": False}

    parts = urlsplit(url)
    query_items = parse_qsl(parts.query, keep_blank_values=True)
    need_ssl = "tidbcloud.com" in parts.netloc.lower() or "aivencloud.com" in parts.netloc.lower()

    clean_query: list[tuple[str, str]] = []
    for k, v in query_items:
        kl = k.lower()
        if kl in ("ssl-mode", "sslmode", "ssl"):
            if v.lower() not in ("disabled", "false", "0", ""):
                need_ssl = True
            continue
        clean_query.append((k, v))

    # Ensure utf8mb4 charset for MySQL unless explicitly set
    if url.startswith("mysql+pymysql://") and not any(k.lower() == "charset" for k, _ in clean_query):
        clean_query.append(("charset", "utf8mb4"))

    normalized = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(clean_query), parts.fragment))
    connect_args = {"ssl": {"ca": certifi.where()}} if need_ssl else {}
    return normalized, connect_args


def _build_engine(raw_database_url: str):
    database_url, connect_args = normalize_database_url(raw_database_url)
    if database_url.startswith("sqlite"):
        engine = create_engine(database_url, connect_args=connect_args, future=True)

        @event.listens_for(engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        return engine

    return create_engine(
        database_url,
        connect_args=connect_args,
        pool_pre_ping=True,
        pool_recycle=1800,
        future=True,
    )


settings = get_settings()
engine = _build_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
