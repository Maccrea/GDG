from typing import Literal
from pydantic import BaseModel, Field


class GoodsReceiptItemIn(BaseModel):
    product_id: str
    qty_received: int = Field(..., ge=0)
    condition: str = Field(default="good", min_length=1)


class GoodsReceiptIn(BaseModel):
    items: list[GoodsReceiptItemIn] = Field(..., min_length=1)
    notes: str = ""


class TransferReceiveItemIn(BaseModel):
    product_id: str | None = None
    qty_received: int = Field(..., ge=0)


class TransferReceiveIn(BaseModel):
    items: list[TransferReceiveItemIn] = []


class SupplierWebhookIn(BaseModel):
    po_id: str
    status: Literal["confirmed", "shipped"]
    eta: str | None = None
