from datetime import date, datetime
from sqlalchemy import Date, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base
from app.utils import new_uuid, now_utc


class Inventory(Base):
    __tablename__ = "inventory"

    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id"), primary_key=True)
    location_id: Mapped[str] = mapped_column(String(36), ForeignKey("locations.id"), primary_key=True)
    on_hand: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    on_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    min_level: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    max_level: Mapped[int] = mapped_column(Integer, nullable=False, default=200)
    safety_stock: Mapped[int] = mapped_column(Integer, nullable=False, default=10)
    rop: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    status: Mapped[str] = mapped_column(String(50), nullable=False, default="ok", index=True)


class StockMovement(Base):
    __tablename__ = "stock_movements"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id"), nullable=False, index=True)
    location_id: Mapped[str] = mapped_column(String(36), ForeignKey("locations.id"), nullable=False, index=True)
    # receipt | sale | transfer_out | transfer_in | adjustment | replenish
    type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    qty: Mapped[int] = mapped_column(Integer, nullable=False)
    ref_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    ref_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    # user | agent | system
    actor_type: Mapped[str] = mapped_column(String(24), nullable=False, default="system")
    actor_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc, nullable=False, index=True)


class SalesDaily(Base):
    __tablename__ = "sales_daily"

    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id"), primary_key=True)
    branch_id: Mapped[str] = mapped_column(String(36), ForeignKey("branches.id"), primary_key=True)
    date: Mapped[date] = mapped_column(Date, primary_key=True, index=True)
    qty: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class StockCount(Base):
    __tablename__ = "stock_counts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    location_id: Mapped[str] = mapped_column(String(36), ForeignKey("locations.id"), nullable=False, index=True)
    counted_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="draft")  # draft | submitted
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now_utc, nullable=False)

    items: Mapped[list["StockCountItem"]] = relationship(back_populates="stock_count", cascade="all, delete-orphan")


class StockCountItem(Base):
    __tablename__ = "stock_count_items"

    count_id: Mapped[str] = mapped_column(String(36), ForeignKey("stock_counts.id", ondelete="CASCADE"), primary_key=True)
    product_id: Mapped[str] = mapped_column(String(36), ForeignKey("products.id"), primary_key=True)
    system_qty: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    counted_qty: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    variance: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    stock_count: Mapped[StockCount] = relationship(back_populates="items")
