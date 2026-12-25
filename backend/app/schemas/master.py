from pydantic import BaseModel, Field


class CategoryUpdateIn(BaseModel):
    name: str | None = None
    stock_method: str | None = None
    service_level: int | None = Field(default=None, ge=80, le=99)
    default_lead_time_days: int | None = Field(default=None, ge=1, le=30)
    pack_size: int | None = Field(default=None, ge=1)
    moq: int | None = Field(default=None, ge=1)
    po_threshold: int | None = Field(default=None, ge=0)


class ProductCreateIn(BaseModel):
    sku: str = Field(..., min_length=2, max_length=100)
    name: str = Field(..., min_length=2, max_length=255)
    category_id: str
    unit: str = Field(default="pcs", min_length=1, max_length=50)
    cost_price: int = Field(..., ge=0)
    sell_price: int = Field(..., ge=0)


class ProductUpdateIn(BaseModel):
    sku: str | None = None
    name: str | None = None
    category_id: str | None = None
    unit: str | None = None
    cost_price: int | None = Field(default=None, ge=0)
    sell_price: int | None = Field(default=None, ge=0)


class SupplierCreateIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    reliability_score: float = Field(default=0.85, ge=0.0, le=1.0)


class SupplierUpdateIn(BaseModel):
    name: str | None = None
    reliability_score: float | None = Field(default=None, ge=0.0, le=1.0)
