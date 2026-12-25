from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=1)


class UserOut(BaseModel):
    id: str
    name: str
    role: str
    branch_id: str | None = None
    email: str | None = None


class TokenUserOut(BaseModel):
    id: str
    name: str
    role: str
    branch_id: str | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: TokenUserOut
