from typing import Any
from pydantic import BaseModel, Field


class ApprovalItemOut(BaseModel):
    id: str
    run_id: str | None
    action_type: str
    risk: str
    title: str
    payload: dict[str, Any]
    modified_payload: dict[str, Any] | None = None
    reasoning: str
    evidence: list[dict[str, Any]]
    status: str
    required_role: str
    decision_note: str | None = None
    decided_by: str | None = None
    decided_at: str | None = None
    execution_result: dict[str, Any] | None = None
    expires_at: str | None
    created_at: str


class ApproveIn(BaseModel):
    note: str | None = None


class ModifyIn(BaseModel):
    payload: dict[str, Any]
    note: str | None = None


class RejectIn(BaseModel):
    reason: str = Field(..., min_length=1)
