from datetime import timedelta
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.inventory import Inventory, SalesDaily, StockMovement
from app.models.master import Location, Product
from app.services.forecast import classify_stock_status, compute_forecast_metrics
from app.utils import now_wib


def refresh_inventory_metrics(
    db: Session,
    inv: Inventory,
    lead_time_days: int = 3,
    review_days: int = 7,
) -> Inventory:
    loc = db.get(Location, inv.location_id)
    product = db.get(Product, inv.product_id)
    rev_days = product.review_days if product else review_days

    if loc and loc.branch_id:
        cutoff = now_wib().date() - timedelta(days=28)
        rows = db.execute(
            select(SalesDaily.qty_sold, SalesDaily.was_stockout)
            .where(
                SalesDaily.product_id == inv.product_id,
                SalesDaily.branch_id == loc.branch_id,
                SalesDaily.sales_date >= cutoff,
            )
            .order_by(SalesDaily.sales_date.asc())
        ).all()
        if rows:
            metrics = compute_forecast_metrics(
                [(r[0], r[1]) for r in rows],
                lead_time_days=lead_time_days,
                review_days=rev_days,
                on_hand=inv.on_hand,
            )
            inv.avg_daily = metrics.avg_daily
            inv.sigma_daily = metrics.sigma_daily
            inv.safety_stock = metrics.safety_stock
            inv.rop = metrics.rop
            inv.min_stock = max(1, metrics.rop // 2)
            inv.max_stock = metrics.target_max

    inv.status = classify_stock_status(inv.on_hand, inv.rop, inv.max_stock)
    inv.updated_at = now_wib()
    return inv


def apply_stock_change(
    db: Session,
    product_id: str,
    location_id: str,
    qty_delta: int,
    movement_type: str,
    *,
    reference_type: str | None = None,
    reference_id: str | None = None,
    notes: str = "",
    created_by: str = "system",
    on_order_delta: int = 0,
) -> tuple[Inventory, StockMovement]:
    inv = db.execute(
        select(Inventory).where(
            Inventory.product_id == product_id,
            Inventory.location_id == location_id,
        )
    ).scalar_one_or_none()

    if inv is None:
        inv = Inventory(
            product_id=product_id,
            location_id=location_id,
            on_hand=0,
            reserved=0,
            on_order=0,
            min_stock=10,
            max_stock=200,
            safety_stock=10,
            rop=30,
            avg_daily=5.0,
            sigma_daily=1.5,
            status="ok",
        )
        db.add(inv)
        db.flush()

    inv.on_hand = max(0, inv.on_hand + qty_delta)
    inv.on_order = max(0, inv.on_order + on_order_delta)
    refresh_inventory_metrics(db, inv)

    movement = StockMovement(
        product_id=product_id,
        location_id=location_id,
        movement_type=movement_type,
        qty_delta=qty_delta,
        balance_after=inv.on_hand,
        reference_type=reference_type,
        reference_id=reference_id,
        notes=notes,
        created_by=created_by,
        created_at=now_wib(),
    )
    db.add(movement)
    db.flush()
    return inv, movement
