from typing import Any
from sqlalchemy.orm import Session
from app.models.ops import AuditLog
from app.utils import now_utc


def log_audit(
    db: Session,
    *,
    actor_type: str,
    actor_id: str,
    actor_role: str,
    action: str,
    entity: str,
    entity_id: str,
    meta_json: dict[str, Any] | None = None,
    run_id: str | None = None,
    snapshot_id: str | None = None,
) -> AuditLog:
    entry = AuditLog(
        run_id=run_id,
        snapshot_id=snapshot_id,
        actor_type=actor_type,
        actor_id=actor_id,
        actor_role=actor_role,
        action=action,
        entity=entity,
        entity_id=entity_id,
        meta_json=meta_json or {},
        created_at=now_utc(),
    )
    db.add(entry)
    return entry
