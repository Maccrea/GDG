from typing import Any
from pydantic import BaseModel


class PaginatedMeta(BaseModel):
    page: int
    limit: int
    total: int


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: dict[str, Any] = {}


class ErrorResponse(BaseModel):
    error: ErrorDetail
