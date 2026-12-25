from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.master import User
from app.schemas.auth import LoginRequest, TokenResponse, TokenUserOut, UserOut
from app.security import create_access_token, get_current_user, verify_password

router = APIRouter(prefix="/auth", tags=["Auth"])


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user = db.execute(select(User).where(User.email == body.email.strip().lower())).scalar_one_or_none()
    if not user or not verify_password(body.password, user.password_hash):
        raise AppError("INVALID_CREDENTIALS", "Email atau kata sandi salah", status_code=401)
    if not user.is_active:
        raise AppError("FORBIDDEN", "Akun tidak aktif", status_code=403)

    token = create_access_token(user.id, user.role, user.branch_id)
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=TokenUserOut(id=user.id, name=user.name, role=user.role, branch_id=user.branch_id),
    )


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return UserOut(
        id=current_user.id,
        name=current_user.name,
        email=current_user.email,
        role=current_user.role,
        branch_id=current_user.branch_id,
    )
