import hashlib
import hmac
from datetime import datetime, timedelta, timezone
import bcrypt
import jwt
from fastapi import Depends, Header
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from app.config import get_settings
from app.database import get_db
from app.exceptions import AppError

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))


def create_access_token(user_id: str, role: str) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.jwt_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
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


def require_webhook_signature(x_signature: str | None = Header(default=None, alias="X-Signature")) -> str:
    if not x_signature:
        raise AppError("INVALID_SIGNATURE", "Missing X-Signature header", status_code=401)
    return x_signature
