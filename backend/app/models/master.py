from decimal import Decimal
from sqlalchemy import BigInteger, Boolean, ForeignKey, Integer, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base
from app.utils import new_uuid


class Branch(Base):
    __tablename__ = "branches"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)

    locations: Mapped[list["Location"]] = relationship(back_populates="branch")


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    # ENUM: ops_manager, inventory_staff, warehouse_staff, procurement_staff, store_staff
    role: Mapped[str] = mapped_column(String(32), nullable=False)
    branch_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("branches.id"), nullable=True, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class Location(Base):
    __tablename__ = "locations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    # NULL allowed specifically for central warehouse location
    branch_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("branches.id"), nullable=True, index=True)
    type: Mapped[str] = mapped_column(String(24), nullable=False)  # warehouse | backroom | shelf
    name: Mapped[str] = mapped_column(String(255), nullable=False)

    branch: Mapped[Branch | None] = relationship(back_populates="locations")


class Sector(Base):
    __tablename__ = "sectors"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(255), nullable=False)

    categories: Mapped[list["Category"]] = relationship(back_populates="sector")


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    sector_id: Mapped[str] = mapped_column(String(36), ForeignKey("sectors.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    stock_method: Mapped[str] = mapped_column(String(50), nullable=False, default="rop_safety")
    service_level: Mapped[int] = mapped_column(Integer, nullable=False, default=95)
    default_lead_time_days: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    pack_size: Mapped[int] = mapped_column(Integer, nullable=False, default=12)
    moq: Mapped[int] = mapped_column(Integer, nullable=False, default=24)
    po_threshold: Mapped[int] = mapped_column(BigInteger, nullable=False, default=5000000)

    sector: Mapped[Sector] = relationship(back_populates="categories")


class Product(Base):
    __tablename__ = "products"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    sku: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    category_id: Mapped[str] = mapped_column(String(36), ForeignKey("categories.id"), nullable=False, index=True)
    unit: Mapped[str] = mapped_column(String(50), nullable=False, default="pcs")
    cost_price: Mapped[int] = mapped_column(BigInteger, nullable=False, default=10000)
    sell_price: Mapped[int] = mapped_column(BigInteger, nullable=False, default=12000)


class Supplier(Base):
    __tablename__ = "suppliers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    reliability_score: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("0.85"))


class SupplierProduct(Base):
    __tablename__ = "supplier_products"

    supplier_id: Mapped[str] = mapped_column(String(36), ForeignKey("suppliers.id"), primary_key=True)
    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id"), primary_key=True)
    unit_price: Mapped[int] = mapped_column(BigInteger, nullable=False)
    lead_time_days: Mapped[int] = mapped_column(Integer, nullable=False, default=3)
    moq: Mapped[int] = mapped_column(Integer, nullable=False, default=24)
    reliability: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False, default=Decimal("0.85"))
