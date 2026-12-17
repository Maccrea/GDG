from typing import Any
from pydantic import BaseModel


class InventoryItemOut(BaseModel):
    product_id: str
    product_sku: str
    product_name: str
    category: str
    location_id: str
    location_name: str
    location_type: str
    branch_id: str | None
    branch_name: str | None
    on_hand: int
    reserved: int
    on_order: int
    min: int
    max: int
    safety: int
    rop: int
    avg_daily: float
    sigma_daily: float
    days_to_stockout: float
    status: str
    updated_at: str


class ForecastDetailOut(BaseModel):
    avg_daily: float
    sigma: float
    safety_stock: int
    rop: int
    target_max: int
    forecast_14d: int
    days_to_stockout: float
    formula_note: str


class MovementOut(BaseModel):
    id: str
    product_id: str
    product_name: str | None = None
    location_id: str
    location_name: str | None = None
    movement_type: str
    qty_delta: int
    balance_after: int
    reference_type: str | None
    reference_id: str | None
    notes: str
    created_by: str
    created_at: str


class InventoryDetailOut(BaseModel):
    item: InventoryItemOut
    forecast: ForecastDetailOut
    movements: list[MovementOut]
    supplier_options: list[dict[str, Any]]


class SalesDailyPointOut(BaseModel):
    date: str
    qty: int
    was_stockout: bool


class BranchHealthOut(BaseModel):
    branch_id: str
    branch_name: str
    total_skus: int
    ok_count: int
    low_count: int
    critical_count: int
    stockout_count: int
    overstock_count: int
    health_score: float


class DashboardSummaryOut(BaseModel):
    stockout_count: int
    critical_count: int
    low_count: int
    overstock_count: int
    ok_count: int
    pending_approvals: int
    open_pos: int
    branch_health: list[BranchHealthOut]
