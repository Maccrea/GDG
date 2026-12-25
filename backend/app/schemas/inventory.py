from pydantic import BaseModel, Field


class StockCountCreateIn(BaseModel):
    location_id: str


class StockCountItemIn(BaseModel):
    product_id: str
    counted_qty: int = Field(..., ge=0)
