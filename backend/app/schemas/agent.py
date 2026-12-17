from typing import Any, Literal
from pydantic import BaseModel, Field


class AgentRunScopeIn(BaseModel):
    branch_id: str | None = None


class AgentRunCreateIn(BaseModel):
    goal: str = Field(..., min_length=1)
    trigger: Literal["manual", "schedule", "chat", "event"] = "manual"
    scope: AgentRunScopeIn | None = None


class SimulateIn(BaseModel):
    scenario: Literal["demand_spike", "supplier_delay", "short_delivery"]


class AuditLogOut(BaseModel):
    id: str
    actor: str
    actor_role: str
    action: str
    entity_type: str
    entity_id: str
    details: dict[str, Any]
    is_agent: bool
    created_at: str
