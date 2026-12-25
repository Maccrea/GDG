import uuid
from datetime import datetime, timedelta, timezone

WIB = timezone(timedelta(hours=7))


def new_uuid() -> str:
    return str(uuid.uuid4())


def now_utc() -> datetime:
    """UTC timestamp stored in database (Specification v2 section 1)."""
    return datetime.now(timezone.utc)


def now_wib() -> datetime:
    return datetime.now(WIB)


def ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def ensure_wib(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        # DB stores UTC naive datetimes on SQLite/MySQL
        return dt.replace(tzinfo=timezone.utc).astimezone(WIB)
    return dt.astimezone(WIB)


def to_iso_wib(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return ensure_wib(dt).isoformat(timespec="seconds")


def paginate_meta(page: int, limit: int, total: int) -> dict:
    return {"page": page, "limit": limit, "total": total}
