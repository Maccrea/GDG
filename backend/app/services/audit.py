from typing import Any
from sqlalchemy.orm import Session
from app.models.agent import AuditLog
from app.utils import now_wib


def log_audit(
    db: Session,
    actor: str,
    action: str,
    entity_type: str,
    entity_id: str,
    *,
    actor_role: str = "system",
    details: dict[str, Any] | None = None,
    is_agent: bool = False,
) -> AuditLog:
    entry = AuditLog(
        actor=actor,
        actor_role=actor_role,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        details=details or {},
        is_agent=is_agent,
        created_at=now_wib(),
    )
    db.add(entry)
    return entry
