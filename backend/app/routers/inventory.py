from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.agent import PendingAction
from app.models.inventory import Inventory, SalesDaily, StockCount, StockCountItem, StockMovement
from app.models.master import Branch, Category, Location, Product, Supplier, SupplierProduct, User
from app.schemas.inventory import StockCountCreateIn, StockCountItemIn
from app.security import get_current_user, require_role
from app.services.audit import log_audit
from app.services.forecast import compute_forecast_metrics, score_suppliers
from app.services.inventory_svc import get_branch_sales_28d
from app.utils import new_uuid, now_utc, paginate_meta, to_iso_wib

router = APIRouter(tags=["Inventory, Sales & Stock Count"])


def _serialize_inv(inv: Inventory, prod: Product, loc: Location, br: Branch | None, cat: Category | None) -> dict:
    return {
        "product_id": prod.id,
        "product_sku": prod.sku,
        "product_name": prod.name,
        "category_id": prod.category_id,
        "category_name": cat.name if cat else "",
        "location_id": loc.id,
        "location_name": loc.name,
        "location_type": loc.type,
        "branch_id": loc.branch_id,
        "branch_name": br.name if br else "Gudang Pusat",
        "on_hand": inv.on_hand,
        "on_order": inv.on_order,
        "min_level": inv.min_level,
        "max_level": inv.max_level,
        "safety_stock": inv.safety_stock,
        "rop": inv.rop,
        "status": inv.status,
    }


@router.get("/inventory")
def list_inventory(
    branch_id: str | None = Query(default=None),
    location_id: str | None = Query(default=None),
    location_type: str | None = Query(default=None),
    category_id: str | None = Query(default=None),
    status: str | None = Query(default=None),
    q: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = (
        select(Inventory, Product, Location, Branch, Category)
        .join(Product, Inventory.product_id == Product.id)
        .join(Location, Inventory.location_id == Location.id)
        .outerjoin(Branch, Location.branch_id == Branch.id)
        .outerjoin(Category, Product.category_id == Category.id)
    )
    # Enforce automatic branch scoping for store_staff
    effective_branch = current_user.branch_id if current_user.role == "store_staff" else branch_id
    if effective_branch:
        stmt = stmt.where(Location.branch_id == effective_branch)
    if location_id:
        stmt = stmt.where(Location.id == location_id)
    if location_type:
        stmt = stmt.where(Location.type == location_type)
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    if status:
        stmt = stmt.where(Inventory.status == status)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where((Product.name.ilike(like)) | (Product.sku.ilike(like)) | (Location.name.ilike(like)))

    rows = db.execute(stmt.order_by(Product.sku.asc(), Location.id.asc())).all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {
        "data": [_serialize_inv(inv, prod, loc, br, cat) for inv, prod, loc, br, cat in sliced],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/inventory/{product_id}/{location_id}")
def get_inventory_detail(
    product_id: str,
    location_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = db.execute(
        select(Inventory, Product, Location, Branch, Category)
        .join(Product, Inventory.product_id == Product.id)
        .join(Location, Inventory.location_id == Location.id)
        .outerjoin(Branch, Location.branch_id == Branch.id)
        .outerjoin(Category, Product.category_id == Category.id)
        .where(Inventory.product_id == product_id, Inventory.location_id == location_id)
    ).first()
    if not row:
        raise AppError("NOT_FOUND", "Data stok produk di lokasi tersebut tidak ditemukan", status_code=404)

    inv, prod, loc, br, cat = row
    if current_user.role == "store_staff" and loc.branch_id != current_user.branch_id:
        raise AppError("FORBIDDEN", "Peran tidak berwenang", status_code=403)

    lt = cat.default_lead_time_days if cat else 3
    sl = cat.service_level if cat else 95
    if loc.branch_id:
        sales_rows = get_branch_sales_28d(db, product_id, loc.branch_id)
        metrics = compute_forecast_metrics(sales_rows, lead_time_days=lt, service_level=sl, on_hand=inv.on_hand)
    else:
        metrics = compute_forecast_metrics([(10, False)] * 14, lead_time_days=lt, service_level=sl, on_hand=inv.on_hand)

    mvs = db.execute(
        select(StockMovement)
        .where(StockMovement.product_id == product_id, StockMovement.location_id == location_id)
        .order_by(StockMovement.created_at.desc())
        .limit(20)
    ).scalars().all()

    sp_rows = db.execute(
        select(SupplierProduct, Supplier)
        .join(Supplier, SupplierProduct.supplier_id == Supplier.id)
        .where(SupplierProduct.product_id == product_id)
    ).all()
    candidates = [
        {
            "supplier_id": sup.id,
            "supplier_name": sup.name,
            "unit_price": int(sp.unit_price),
            "lead_time_days": sp.lead_time_days,
            "moq": sp.moq,
            "reliability": float(sp.reliability),
        }
        for sp, sup in sp_rows
    ]

    return {
        "item": _serialize_inv(inv, prod, loc, br, cat),
        "forecast": {
            "avg_daily": metrics.avg_daily,
            "sigma": metrics.sigma_daily,
            "service_level": metrics.service_level,
            "z_score": metrics.z_score,
            "lead_time_days": lt,
            "safety_stock": metrics.safety_stock,
            "rop": metrics.rop,
            "target_max": metrics.target_max,
            "forecast_14d": metrics.forecast_qty,
            "days_to_stockout": metrics.days_to_stockout,
        },
        "movements": [
            {
                "id": m.id,
                "type": m.type,
                "qty": m.qty,
                "ref_type": m.ref_type,
                "ref_id": m.ref_id,
                "actor_type": m.actor_type,
                "actor_id": m.actor_id,
                "created_at": to_iso_wib(m.created_at),
            }
            for m in mvs
        ],
        "supplier_options": score_suppliers(candidates, desired_qty=max(24, metrics.target_max - inv.on_hand)),
    }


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
    current_user: User = Depends(get_current_user),
):
    stmt = (
        select(StockMovement, Product.name, Location.name, Location.branch_id)
        .join(Product, StockMovement.product_id == Product.id)
        .join(Location, StockMovement.location_id == Location.id)
    )
    if current_user.role == "store_staff" and current_user.branch_id:
        stmt = stmt.where(Location.branch_id == current_user.branch_id)
    if product_id:
        stmt = stmt.where(StockMovement.product_id == product_id)
    if location_id:
        stmt = stmt.where(StockMovement.location_id == location_id)
    if type:
        stmt = stmt.where(StockMovement.type == type)
    if date_from:
        try:
            stmt = stmt.where(StockMovement.created_at >= datetime.fromisoformat(date_from))
        except ValueError as exc:
            raise AppError("VALIDATION_ERROR", "Format tanggal 'from' tidak valid", status_code=422) from exc
    if date_to:
        try:
            stmt = stmt.where(StockMovement.created_at <= datetime.fromisoformat(date_to))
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
                "type": m.type,
                "qty": m.qty,
                "ref_type": m.ref_type,
                "ref_id": m.ref_id,
                "actor_type": m.actor_type,
                "actor_id": m.actor_id,
                "created_at": to_iso_wib(m.created_at),
            }
            for m, prod_name, loc_name, _br in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/sales/daily")
def get_sales_daily(
    product_id: str | None = Query(default=None),
    branch_id: str | None = Query(default=None),
    days: int = Query(default=28, ge=1, le=90),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    cutoff = now_utc().date() - timedelta(days=days - 1)
    stmt = select(SalesDaily).where(SalesDaily.date >= cutoff)
    effective_branch = current_user.branch_id if current_user.role == "store_staff" else branch_id
    if effective_branch:
        stmt = stmt.where(SalesDaily.branch_id == effective_branch)
    if product_id:
        stmt = stmt.where(SalesDaily.product_id == product_id)

    rows = db.execute(stmt.order_by(SalesDaily.date.asc())).scalars().all()
    agg: dict[str, int] = {}
    for r in rows:
        key = r.date.isoformat()
        agg[key] = agg.get(key, 0) + r.qty
    return {"data": [{"date": k, "qty": v} for k, v in agg.items()]}


# --- Stock Count & Reconciliation (ops_manager, inventory_staff) ---

@router.post("/stock-counts", status_code=status.HTTP_201_CREATED)
def create_stock_count(
    body: StockCountCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager", "inventory_staff")),
):
    loc = db.get(Location, body.location_id)
    if not loc:
        raise AppError("NOT_FOUND", "Lokasi tidak ditemukan", status_code=404)

    sc = StockCount(
        id=new_uuid(),
        location_id=loc.id,
        counted_by=current_user.id,
        status="draft",
        created_at=now_utc(),
    )
    db.add(sc)
    db.flush()
    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="create_stock_count",
        entity="stock_count",
        entity_id=sc.id,
        meta_json={"location_id": loc.id},
    )
    db.commit()
    return {"id": sc.id, "location_id": sc.location_id, "status": sc.status, "created_at": to_iso_wib(sc.created_at)}


@router.post("/stock-counts/{count_id}/items")
def add_stock_count_item(
    count_id: str,
    body: StockCountItemIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager", "inventory_staff")),
):
    sc = db.get(StockCount, count_id)
    if not sc:
        raise AppError("NOT_FOUND", "Sesi stock count tidak ditemukan", status_code=404)
    if sc.status != "draft":
        raise AppError("CONFLICT", "Sesi stock count sudah disubmit", status_code=409)
    if not db.get(Product, body.product_id):
        raise AppError("NOT_FOUND", "Produk tidak ditemukan", status_code=404)

    inv = db.execute(
        select(Inventory).where(Inventory.product_id == body.product_id, Inventory.location_id == sc.location_id)
    ).scalar_one_or_none()
    sys_qty = inv.on_hand if inv else 0
    variance = body.counted_qty - sys_qty

    item = db.execute(
        select(StockCountItem).where(
            StockCountItem.count_id == sc.id,
            StockCountItem.product_id == body.product_id,
        )
    ).scalar_one_or_none()
    if item:
        item.system_qty = sys_qty
        item.counted_qty = body.counted_qty
        item.variance = variance
    else:
        item = StockCountItem(
            count_id=sc.id,
            product_id=body.product_id,
            system_qty=sys_qty,
            counted_qty=body.counted_qty,
            variance=variance,
        )
        db.add(item)
    db.commit()
    return {
        "count_id": sc.id,
        "product_id": body.product_id,
        "system_qty": sys_qty,
        "counted_qty": body.counted_qty,
        "variance": variance,
    }


@router.post("/stock-counts/{count_id}/submit")
def submit_stock_count(
    count_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager", "inventory_staff")),
):
    sc = db.get(StockCount, count_id)
    if not sc:
        raise AppError("NOT_FOUND", "Sesi stock count tidak ditemukan", status_code=404)
    if sc.status != "draft":
        raise AppError("CONFLICT", "Sesi stock count sudah disubmit sebelumnya", status_code=409)

    items = db.execute(select(StockCountItem).where(StockCountItem.count_id == sc.id)).scalars().all()
    if not items:
        raise AppError("VALIDATION_ERROR", "Minimal harus ada 1 item yang dihitung sebelum submit", status_code=422)

    now = now_utc()
    sc.status = "submitted"
    created_actions: list[str] = []

    for it in items:
        if it.variance != 0:
            idem = f"stock-count-{sc.id}-{it.product_id}"
            pa = PendingAction(
                id=new_uuid(),
                run_id=None,
                brief_item_id=None,
                action_type="stock_adjustment",
                payload_json={
                    "product_id": it.product_id,
                    "location_id": sc.location_id,
                    "delta": it.variance,
                    "reason": f"Selisih stock count ({it.system_qty} sistem vs {it.counted_qty} fisik)",
                },
                risk="medium" if abs(it.variance) <= 10 else "high",
                required_role="ops_manager",
                status="pending",
                expires_at=now + timedelta(hours=24),
                idempotency_key=idem,
            )
            db.add(pa)
            db.flush()
            created_actions.append(pa.id)

    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="submit_stock_count",
        entity="stock_count",
        entity_id=sc.id,
        meta_json={"items_count": len(items), "pending_actions_created": created_actions},
    )
    db.commit()
    return {
        "id": sc.id,
        "status": sc.status,
        "items_count": len(items),
        "pending_action_ids": created_actions,
    }
