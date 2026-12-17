from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.inventory import Inventory, SalesDaily, StockMovement
from app.models.master import Branch, Location, Product, Supplier, SupplierProduct, User
from app.schemas.inventory import (
    ForecastDetailOut,
    InventoryDetailOut,
    InventoryItemOut,
    MovementOut,
)
from app.security import get_current_user
from app.services.forecast import compute_forecast_metrics, score_suppliers
from app.utils import now_wib, paginate_meta, to_iso_wib

router = APIRouter(tags=["Inventory & Sales"])


def _serialize_inventory(inv: Inventory, prod: Product, loc: Location, branch: Branch | None) -> InventoryItemOut:
    days_left = round(inv.on_hand / inv.avg_daily, 1) if inv.avg_daily > 0 else 999.0
    return InventoryItemOut(
        product_id=prod.id,
        product_sku=prod.sku,
        product_name=prod.name,
        category=prod.category,
        location_id=loc.id,
        location_name=loc.name,
        location_type=loc.type,
        branch_id=loc.branch_id,
        branch_name=branch.name if branch else "Gudang Pusat",
        on_hand=inv.on_hand,
        reserved=inv.reserved,
        on_order=inv.on_order,
        min=inv.min_stock,
        max=inv.max_stock,
        safety=inv.safety_stock,
        rop=inv.rop,
        avg_daily=inv.avg_daily,
        sigma_daily=inv.sigma_daily,
        days_to_stockout=days_left,
        status=inv.status,
        updated_at=to_iso_wib(inv.updated_at) or "",
    )


@router.get("/inventory")
def list_inventory(
    branch_id: str | None = Query(default=None),
    location_id: str | None = Query(default=None),
    location_type: str | None = Query(default=None),
    status: str | None = Query(default=None),
    q: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = (
        select(Inventory, Product, Location, Branch)
        .join(Product, Inventory.product_id == Product.id)
        .join(Location, Inventory.location_id == Location.id)
        .outerjoin(Branch, Location.branch_id == Branch.id)
    )
    if branch_id:
        stmt = stmt.where(Location.branch_id == branch_id)
    if location_id:
        stmt = stmt.where(Location.id == location_id)
    if location_type:
        stmt = stmt.where(Location.type == location_type)
    if status:
        stmt = stmt.where(Inventory.status == status)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where((Product.name.ilike(like)) | (Product.sku.ilike(like)) | (Location.name.ilike(like)))

    rows = db.execute(stmt.order_by(Product.sku.asc(), Location.code.asc())).all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {
        "data": [_serialize_inventory(inv, prod, loc, br).model_dump() for inv, prod, loc, br in sliced],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/inventory/{product_id}/{location_id}", response_model=InventoryDetailOut)
def get_inventory_detail(
    product_id: str,
    location_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    row = db.execute(
        select(Inventory, Product, Location, Branch)
        .join(Product, Inventory.product_id == Product.id)
        .join(Location, Inventory.location_id == Location.id)
        .outerjoin(Branch, Location.branch_id == Branch.id)
        .where(Inventory.product_id == product_id, Inventory.location_id == location_id)
    ).first()
    if not row:
        raise AppError("NOT_FOUND", "Data stok produk di lokasi tersebut tidak ditemukan", status_code=404)

    inv, prod, loc, br = row
    item_out = _serialize_inventory(inv, prod, loc, br)

    # Calculate deterministic forecast using 28-day history
    if loc.branch_id:
        cutoff = now_wib().date() - timedelta(days=28)
        sales_rows = db.execute(
            select(SalesDaily.qty_sold, SalesDaily.was_stockout)
            .where(
                SalesDaily.product_id == product_id,
                SalesDaily.branch_id == loc.branch_id,
                SalesDaily.sales_date >= cutoff,
            )
            .order_by(SalesDaily.sales_date.asc())
        ).all()
        metrics = compute_forecast_metrics(
            [(r[0], r[1]) for r in sales_rows],
            lead_time_days=3,
            review_days=prod.review_days,
            horizon_days=14,
            on_hand=inv.on_hand,
        )
    else:
        metrics = compute_forecast_metrics(
            [(int(round(inv.avg_daily)), False)] * 14,
            lead_time_days=3,
            review_days=prod.review_days,
            horizon_days=14,
            on_hand=inv.on_hand,
        )

    forecast_out = ForecastDetailOut(
        avg_daily=metrics.avg_daily,
        sigma=metrics.sigma_daily,
        safety_stock=metrics.safety_stock,
        rop=metrics.rop,
        target_max=metrics.target_max,
        forecast_14d=metrics.forecast_qty,
        days_to_stockout=metrics.days_to_stockout,
        formula_note="SS = 1.65 * sigma * sqrt(lead_time); ROP = avg_daily * lead_time + SS",
    )

    movements = db.execute(
        select(StockMovement)
        .where(StockMovement.product_id == product_id, StockMovement.location_id == location_id)
        .order_by(StockMovement.created_at.desc())
        .limit(20)
    ).scalars().all()

    mv_out = [
        MovementOut(
            id=m.id,
            product_id=m.product_id,
            product_name=prod.name,
            location_id=m.location_id,
            location_name=loc.name,
            movement_type=m.movement_type,
            qty_delta=m.qty_delta,
            balance_after=m.balance_after,
            reference_type=m.reference_type,
            reference_id=m.reference_id,
            notes=m.notes,
            created_by=m.created_by,
            created_at=to_iso_wib(m.created_at) or "",
        )
        for m in movements
    ]

    sp_rows = db.execute(
        select(SupplierProduct, Supplier)
        .join(Supplier, SupplierProduct.supplier_id == Supplier.id)
        .where(SupplierProduct.product_id == product_id)
    ).all()
    candidates = [
        {
            "supplier_id": sup.id,
            "supplier_name": sup.name,
            "unit_price": sp.unit_price,
            "lead_time_days": sp.lead_time_days,
            "moq": sp.moq,
            "reliability": sup.reliability_score,
            "is_preferred": sp.is_preferred,
        }
        for sp, sup in sp_rows
    ]
    scored_suppliers = score_suppliers(candidates, desired_qty=max(24, metrics.target_max - inv.on_hand))

    return InventoryDetailOut(
        item=item_out,
        forecast=forecast_out,
        movements=mv_out,
        supplier_options=scored_suppliers,
    )


@router.get("/stock-movements")
def list_stock_movements(
    product_id: str | None = Query(default=None),
    location_id: str | None = Query(default=None),
    type: str | None = Query(default=None),
    date_from: str | None = Query(default=None, alias="from"),
    date_to: str | None = Query(default=None, alias="to"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = (
        select(StockMovement, Product.name, Location.name)
        .join(Product, StockMovement.product_id == Product.id)
        .join(Location, StockMovement.location_id == Location.id)
    )
    if product_id:
        stmt = stmt.where(StockMovement.product_id == product_id)
    if location_id:
        stmt = stmt.where(StockMovement.location_id == location_id)
    if type:
        stmt = stmt.where(StockMovement.movement_type == type)
    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from)
            stmt = stmt.where(StockMovement.created_at >= dt_from)
        except ValueError as exc:
            raise AppError("VALIDATION_ERROR", "Format tanggal 'from' tidak valid", status_code=422) from exc
    if date_to:
        try:
            dt_to = datetime.fromisoformat(date_to)
            stmt = stmt.where(StockMovement.created_at <= dt_to)
        except ValueError as exc:
            raise AppError("VALIDATION_ERROR", "Format tanggal 'to' tidak valid", status_code=422) from exc

    rows = db.execute(stmt.order_by(StockMovement.created_at.desc())).all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]

    return {
        "data": [
            {
                "id": m.id,
                "product_id": m.product_id,
                "product_name": prod_name,
                "location_id": m.location_id,
                "location_name": loc_name,
                "movement_type": m.movement_type,
                "qty_delta": m.qty_delta,
                "balance_after": m.balance_after,
                "reference_type": m.reference_type,
                "reference_id": m.reference_id,
                "notes": m.notes,
                "created_by": m.created_by,
                "created_at": to_iso_wib(m.created_at),
            }
            for m, prod_name, loc_name in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/sales/daily")
def get_sales_daily(
    product_id: str | None = Query(default=None),
    branch_id: str | None = Query(default=None),
    days: int = Query(default=28, ge=1, le=90),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    cutoff = now_wib().date() - timedelta(days=days - 1)
    stmt = select(SalesDaily).where(SalesDaily.sales_date >= cutoff)
    if product_id:
        stmt = stmt.where(SalesDaily.product_id == product_id)
    if branch_id:
        stmt = stmt.where(SalesDaily.branch_id == branch_id)

    rows = db.execute(stmt.order_by(SalesDaily.sales_date.asc())).scalars().all()

    # Aggregate by date when querying across multiple products/branches
    agg: dict[str, dict] = {}
    for r in rows:
        key = r.sales_date.isoformat()
        bucket = agg.setdefault(key, {"date": key, "qty": 0, "was_stockout": False})
        bucket["qty"] += r.qty_sold
        bucket["was_stockout"] = bucket["was_stockout"] or r.was_stockout

    return {"data": list(agg.values())}
