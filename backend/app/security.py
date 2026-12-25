import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt
from fastapi import Depends, Header
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.enums import ActionType, UserRole
from app.exceptions import AppError

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))


def create_access_token(user_id: str, role: str, branch_id: str | None = None) -> str:
    """Create JWT containing standard claims: sub (user ID), role, and branch_id."""
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": user_id,
        "role": role,
        "branch_id": branch_id,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        return jwt.decode(token, settings.jwt_secret_key, algorithms=[settings.jwt_algorithm])
    except jwt.ExpiredSignatureError as exc:
        raise AppError("TOKEN_EXPIRED", "Access token has expired", status_code=401) from exc
    except jwt.InvalidTokenError as exc:
        raise AppError("UNAUTHORIZED", "Invalid access token", status_code=401) from exc


def sign_webhook_payload(raw_body: bytes) -> str:
    settings = get_settings()
    return hmac.new(
        settings.webhook_secret.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()


def verify_webhook_signature(raw_body: bytes, signature: str | None) -> bool:
    if not signature:
        return False
    expected = sign_webhook_payload(raw_body)
    provided = signature.removeprefix("sha256=").strip()
    return hmac.compare_digest(expected, provided)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    from app.models.master import User

    if not credentials or not credentials.credentials:
        raise AppError("UNAUTHORIZED", "Missing Bearer access token", status_code=401)
    payload = decode_access_token(credentials.credentials)
    user_id = payload.get("sub")
    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise AppError("UNAUTHORIZED", "User not found or inactive", status_code=401)
    return user


def require_role(*allowed_roles: str):
    """FastAPI dependency enforcing RBAC from verified JWT user role."""
    allowed = set(allowed_roles)

    def _checker(current_user=Depends(get_current_user)):
        if current_user.role not in allowed:
            raise AppError("FORBIDDEN", "Peran tidak berwenang", status_code=403)
        return current_user

    return _checker


def can_decide(role: str, action_type: str, payload: dict[str, Any] | None = None, threshold: int | None = None) -> bool:
    """
    Evaluate approval decision permission per Specification v2 section 2.3:
    - purchase_order (total < threshold): procurement_staff, ops_manager
    - purchase_order (total >= threshold): ops_manager only
    - stock_transfer: procurement_staff, ops_manager
    - stock_adjustment, invoice_release: ops_manager only
    """
    if role == UserRole.ops_manager.value:
        return True

    limit = threshold if threshold is not None else get_settings().approval_po_threshold
    data = payload or {}

    if action_type == ActionType.purchase_order.value:
        total = int(data.get("total", 0))
        return role == UserRole.procurement_staff.value and total < limit

    if action_type == ActionType.stock_transfer.value:
        return role == UserRole.procurement_staff.value

    if action_type in (ActionType.stock_adjustment.value, ActionType.invoice_release.value):
        return False

    return False


def require_webhook_signature(x_signature: str | None = Header(default=None, alias="X-Signature")) -> str:
    if not x_signature:
        raise AppError("INVALID_SIGNATURE", "Missing X-Signature header", status_code=401)
    return x_signature
