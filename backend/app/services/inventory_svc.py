from datetime import timedelta
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.inventory import Inventory, SalesDaily, StockMovement
from app.models.master import Category, Location, Product
from app.services.forecast import classify_stock_status, compute_forecast_metrics
from app.utils import now_utc


def get_branch_sales_28d(db: Session, product_id: str, branch_id: str) -> list[tuple[int, bool]]:
    cutoff = now_utc().date() - timedelta(days=28)
    rows = db.execute(
        select(SalesDaily.qty)
        .where(
            SalesDaily.product_id == product_id,
            SalesDaily.branch_id == branch_id,
            SalesDaily.date >= cutoff,
        )
        .order_by(SalesDaily.date.asc())
    ).all()
    return [(int(r[0]), False) for r in rows]


def refresh_inventory_metrics(
    db: Session,
    inv: Inventory,
    *,
    lead_time_days: int | None = None,
    service_level: int | None = None,
    review_days: int = 7,
) -> Inventory:
    loc = db.get(Location, inv.location_id)
    prod = db.get(Product, inv.product_id)
    cat = db.get(Category, prod.category_id) if prod else None

    lt = lead_time_days if lead_time_days is not None else (cat.default_lead_time_days if cat else 3)
    sl = service_level if service_level is not None else (cat.service_level if cat else 95)

    if loc and loc.branch_id:
        sales_rows = get_branch_sales_28d(db, inv.product_id, loc.branch_id)
        if sales_rows:
            metrics = compute_forecast_metrics(
                sales_rows,
                lead_time_days=lt,
                review_days=review_days,
                on_hand=inv.on_hand,
                service_level=sl,
            )
            inv.safety_stock = metrics.safety_stock
            if loc.type == "backroom":
                inv.rop = max(10, metrics.rop // 2)
                inv.min_level = max(1, metrics.rop // 3)
            else:
                inv.rop = metrics.rop
                inv.min_level = max(1, metrics.rop // 2)
            inv.max_level = metrics.target_max

    inv.status = classify_stock_status(inv.on_hand, inv.rop, inv.max_level)
    return inv


def recalculate_category_inventory(db: Session, category: Category) -> int:
    rows = db.execute(
        select(Inventory)
        .join(Product, Inventory.product_id == Product.id)
        .where(Product.category_id == category.id)
    ).scalars().all()
    for inv in rows:
        refresh_inventory_metrics(
            db,
            inv,
            lead_time_days=category.default_lead_time_days,
            service_level=category.service_level,
        )
    return len(rows)


def apply_stock_change(
    db: Session,
    product_id: str,
    location_id: str,
    qty_delta: int,
    movement_type: str,
    *,
    ref_type: str | None = None,
    ref_id: str | None = None,
    actor_type: str = "system",
    actor_id: str | None = None,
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
            on_order=0,
            min_level=10,
            max_level=200,
            safety_stock=10,
            rop=30,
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
        type=movement_type,
        qty=qty_delta,
        ref_type=ref_type,
        ref_id=ref_id,
        actor_type=actor_type,
        actor_id=actor_id,
        created_at=now_utc(),
    )
    db.add(movement)
    db.flush()
    return inv, movement
