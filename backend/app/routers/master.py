from decimal import Decimal
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.agent import PendingAction
from app.models.inventory import Inventory
from app.models.master import Branch, Category, Location, Product, Sector, Supplier, SupplierProduct, User
from app.models.procurement import PurchaseOrder
from app.schemas.master import (
    CategoryUpdateIn,
    ProductCreateIn,
    ProductUpdateIn,
    SupplierCreateIn,
    SupplierUpdateIn,
)
from app.security import get_current_user, require_role
from app.services.audit import log_audit
from app.services.forecast import classify_stock_status, compute_forecast_metrics
from app.services.inventory_svc import get_branch_sales_28d, recalculate_category_inventory
from app.utils import new_uuid, paginate_meta

router = APIRouter(tags=["Master Data & Dashboard"])

BRANCH_CITY_MAP = {
    "b-A": "Jakarta Selatan",
    "b-B": "Bandung",
    "b-C": "Surabaya",
    "b-D": "Semarang",
}


def _supplier_code(supplier_id: str) -> str:
    return supplier_id.upper() if supplier_id.lower().startswith("sup-") else f"SUP-{supplier_id[:6].upper()}"


def _get_supplier_stats(db: Session, supplier_ids: list[str]) -> dict[str, tuple[int, int]]:
    if not supplier_ids:
        return {}
    rows = db.execute(
        select(
            SupplierProduct.supplier_id,
            func.avg(SupplierProduct.lead_time_days),
            func.min(SupplierProduct.moq),
        )
        .where(SupplierProduct.supplier_id.in_(supplier_ids))
        .group_by(SupplierProduct.supplier_id)
    ).all()
    stats: dict[str, tuple[int, int]] = {}
    for sup_id, avg_lt, min_moq in rows:
        lt_val = int(round(float(avg_lt))) if avg_lt is not None else 3
        moq_val = int(min_moq) if min_moq is not None else 24
        stats[sup_id] = (lt_val, moq_val)
    return stats


@router.get("/dashboard/summary")
def get_dashboard_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = (
        select(Inventory, Location, Branch)
        .join(Location, Inventory.location_id == Location.id)
        .outerjoin(Branch, Location.branch_id == Branch.id)
        .where(Location.type == "shelf")
    )
    if current_user.role == "store_staff" and current_user.branch_id:
        stmt = stmt.where(Location.branch_id == current_user.branch_id)

    shelf_rows = db.execute(stmt).all()
    counts = {"stockout": 0, "critical": 0, "low": 0, "overstock": 0, "ok": 0}
    branch_map: dict[str, dict] = {}

    for inv, _loc, branch in shelf_rows:
        st = inv.status if inv.status in counts else "ok"
        counts[st] += 1
        if branch:
            entry = branch_map.setdefault(
                branch.id,
                {
                    "branch_id": branch.id,
                    "branch_name": branch.name,
                    "total_skus": 0,
                    "ok_count": 0,
                    "low_count": 0,
                    "critical_count": 0,
                    "stockout_count": 0,
                    "overstock_count": 0,
                },
            )
            entry["total_skus"] += 1
            entry[f"{st}_count"] += 1

    branch_health = []
    for entry in sorted(branch_map.values(), key=lambda x: x["branch_name"]):
        total = max(1, entry["total_skus"])
        penalty = (
            entry["stockout_count"] * 1.0
            + entry["critical_count"] * 0.75
            + entry["low_count"] * 0.35
            + entry["overstock_count"] * 0.15
        )
        branch_health.append({**entry, "health_score": round(max(0.0, 100.0 - (penalty / total) * 100.0), 1)})

    pending_approvals = db.execute(
        select(func.count(PendingAction.id)).where(PendingAction.status == "pending")
    ).scalar_one()

    open_pos = db.execute(
        select(func.count(PurchaseOrder.id)).where(
            PurchaseOrder.status.in_(["draft", "pending_approval", "approved", "sent", "confirmed", "shipped", "partially_received"])
        )
    ).scalar_one()

    return {
        "stockout_count": counts["stockout"],
        "critical_count": counts["critical"],
        "low_count": counts["low"],
        "overstock_count": counts["overstock"],
        "ok_count": counts["ok"],
        "pending_approvals": pending_approvals if current_user.role in ("ops_manager", "procurement_staff") else 0,
        "open_pos": open_pos,
        "branch_filter": current_user.branch_id if current_user.role == "store_staff" else None,
        "branch_health": branch_health,
    }


@router.get("/branches")
def list_branches(
    q: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Branch)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where((Branch.name.ilike(like)) | (Branch.code.ilike(like)))
    rows = db.execute(stmt.order_by(Branch.code.asc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {
        "data": [
            {
                "id": b.id,
                "code": b.code,
                "name": b.name,
                "city": BRANCH_CITY_MAP.get(b.id, "Jakarta"),
            }
            for b in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/locations")
def list_locations(
    q: str | None = Query(default=None),
    branch_id: str | None = Query(default=None),
    type: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Location)
    if q:
        stmt = stmt.where(Location.name.ilike(f"%{q.strip()}%"))
    if branch_id:
        stmt = stmt.where(Location.branch_id == branch_id)
    if type:
        stmt = stmt.where(Location.type == type)
    rows = db.execute(stmt.order_by(Location.id.asc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {
        "data": [{"id": l.id, "branch_id": l.branch_id, "type": l.type, "name": l.name} for l in sliced],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/sectors")
def list_sectors(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = db.execute(select(Sector).order_by(Sector.id.asc())).scalars().all()
    return {"data": [{"id": s.id, "name": s.name} for s in rows], "meta": paginate_meta(1, max(1, len(rows)), len(rows))}


def _serialize_category(c: Category) -> dict:
    return {
        "id": c.id,
        "sector_id": c.sector_id,
        "name": c.name,
        "stock_method": c.stock_method,
        "service_level": c.service_level,
        "default_lead_time_days": c.default_lead_time_days,
        "pack_size": c.pack_size,
        "moq": c.moq,
        "po_threshold": int(c.po_threshold),
    }


@router.get("/categories")
def list_categories(
    q: str | None = Query(default=None),
    sector_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Category)
    if q:
        stmt = stmt.where(Category.name.ilike(f"%{q.strip()}%"))
    if sector_id:
        stmt = stmt.where(Category.sector_id == sector_id)
    rows = db.execute(stmt.order_by(Category.id.asc())).scalars().all()
    return {"data": [_serialize_category(c) for c in rows], "meta": paginate_meta(1, max(1, len(rows)), len(rows))}


@router.post("/categories/{category_id}/preview")
def preview_category_change(
    category_id: str,
    body: CategoryUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager")),
):
    cat = db.get(Category, category_id)
    if not cat:
        raise AppError("NOT_FOUND", "Kategori tidak ditemukan", status_code=404)

    sim_lt = body.default_lead_time_days if body.default_lead_time_days is not None else cat.default_lead_time_days
    sim_sl = body.service_level if body.service_level is not None else cat.service_level

    shelf_rows = db.execute(
        select(Inventory, Product, Location)
        .join(Product, Inventory.product_id == Product.id)
        .join(Location, Inventory.location_id == Location.id)
        .where(Product.category_id == cat.id, Location.type == "shelf")
    ).all()

    old_rop_sum = 0
    new_rop_sum = 0
    status_changes: list[dict] = []

    for inv, prod, loc in shelf_rows:
        old_rop_sum += inv.rop
        if loc.branch_id:
            sales = get_branch_sales_28d(db, prod.id, loc.branch_id)
            m = compute_forecast_metrics(sales, lead_time_days=sim_lt, service_level=sim_sl, on_hand=inv.on_hand)
            new_rop = m.rop
            new_status = classify_stock_status(inv.on_hand, new_rop, m.target_max)
        else:
            new_rop = inv.rop
            new_status = inv.status
        new_rop_sum += new_rop
        if new_status != inv.status:
            status_changes.append(
                {
                    "product_id": prod.id,
                    "product_name": prod.name,
                    "location_id": loc.id,
                    "old_rop": inv.rop,
                    "new_rop": new_rop,
                    "old_status": inv.status,
                    "new_status": new_status,
                }
            )

    n = max(1, len(shelf_rows))
    return {
        "category_id": cat.id,
        "simulated_params": {"service_level": sim_sl, "default_lead_time_days": sim_lt},
        "affected_shelf_items": len(shelf_rows),
        "avg_rop_before": round(old_rop_sum / n, 1),
        "avg_rop_after": round(new_rop_sum / n, 1),
        "status_changes_count": len(status_changes),
        "status_changes": status_changes[:20],
    }


@router.patch("/categories/{category_id}")
def update_category(
    category_id: str,
    body: CategoryUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    cat = db.get(Category, category_id)
    if not cat:
        raise AppError("NOT_FOUND", "Kategori tidak ditemukan", status_code=404)

    updates = body.model_dump(exclude_none=True)
    for k, v in updates.items():
        setattr(cat, k, v)
    db.flush()

    recalculated = recalculate_category_inventory(db, cat)
    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="update_category",
        entity="category",
        entity_id=cat.id,
        meta_json={"updates": updates, "recalculated_inventory": recalculated},
    )
    db.commit()
    db.refresh(cat)
    return {**_serialize_category(cat), "recalculated_inventory": recalculated}


def _serialize_product(p: Product, category_name: str | None = None) -> dict:
    return {
        "id": p.id,
        "sku": p.sku,
        "name": p.name,
        "category_id": p.category_id,
        "category_name": category_name or "",
        "unit": p.unit,
        "cost_price": int(p.cost_price),
        "sell_price": int(p.sell_price),
    }


@router.get("/products")
def list_products(
    q: str | None = Query(default=None),
    category_id: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Product)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where((Product.name.ilike(like)) | (Product.sku.ilike(like)))
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    rows = db.execute(stmt.order_by(Product.sku.asc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    cat_map = {c.id: c.name for c in db.execute(select(Category)).scalars().all()}
    return {
        "data": [_serialize_product(p, cat_map.get(p.category_id, "")) for p in sliced],
        "meta": paginate_meta(page, limit, total),
    }


@router.post("/products", status_code=status.HTTP_201_CREATED)
def create_product(
    body: ProductCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    cat = db.get(Category, body.category_id)
    if not cat:
        raise AppError("NOT_FOUND", "Kategori tidak ditemukan", status_code=404)
    exists = db.execute(select(Product).where(Product.sku == body.sku)).scalar_one_or_none()
    if exists:
        raise AppError("CONFLICT", f"SKU '{body.sku}' sudah digunakan", status_code=409)

    prod = Product(id=new_uuid(), **body.model_dump())
    db.add(prod)
    db.flush()
    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="create_product",
        entity="product",
        entity_id=prod.id,
        meta_json={"sku": prod.sku, "name": prod.name},
    )
    db.commit()
    return _serialize_product(prod, cat.name)


@router.patch("/products/{product_id}")
def update_product(
    product_id: str,
    body: ProductUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    prod = db.get(Product, product_id)
    if not prod:
        raise AppError("NOT_FOUND", "Produk tidak ditemukan", status_code=404)
    updates = body.model_dump(exclude_none=True)
    if "category_id" in updates and not db.get(Category, updates["category_id"]):
        raise AppError("NOT_FOUND", "Kategori tidak ditemukan", status_code=404)
    for k, v in updates.items():
        setattr(prod, k, v)
    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="update_product",
        entity="product",
        entity_id=prod.id,
        meta_json=updates,
    )
    db.commit()
    cat = db.get(Category, prod.category_id)
    return _serialize_product(prod, cat.name if cat else "")


def _serialize_supplier(
    s: Supplier,
    default_lead_time_days: int = 3,
    minimum_order: int = 24,
) -> dict:
    return {
        "id": s.id,
        "code": _supplier_code(s.id),
        "name": s.name,
        "reliability_score": float(s.reliability_score),
        "default_lead_time_days": default_lead_time_days,
        "minimum_order": minimum_order,
    }


@router.get("/suppliers")
def list_suppliers(
    q: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Supplier)
    if q:
        stmt = stmt.where(Supplier.name.ilike(f"%{q.strip()}%"))
    rows = db.execute(stmt.order_by(Supplier.id.asc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    stats_map = _get_supplier_stats(db, [s.id for s in sliced])
    return {
        "data": [
            _serialize_supplier(s, *stats_map.get(s.id, (3, 24)))
            for s in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.post("/suppliers", status_code=status.HTTP_201_CREATED)
def create_supplier(
    body: SupplierCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    sup = Supplier(
        id=new_uuid(),
        name=body.name.strip(),
        reliability_score=Decimal(str(round(body.reliability_score, 2))),
    )
    db.add(sup)
    db.flush()
    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="create_supplier",
        entity="supplier",
        entity_id=sup.id,
        meta_json={"name": sup.name},
    )
    db.commit()
    stats_map = _get_supplier_stats(db, [sup.id])
    return _serialize_supplier(sup, *stats_map.get(sup.id, (3, 24)))


@router.patch("/suppliers/{supplier_id}")
def update_supplier(
    supplier_id: str,
    body: SupplierUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    sup = db.get(Supplier, supplier_id)
    if not sup:
        raise AppError("NOT_FOUND", "Supplier tidak ditemukan", status_code=404)
    updates = body.model_dump(exclude_none=True)
    if "name" in updates:
        sup.name = updates["name"].strip()
    if "reliability_score" in updates:
        sup.reliability_score = Decimal(str(round(updates["reliability_score"], 2)))
    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="update_supplier",
        entity="supplier",
        entity_id=sup.id,
        meta_json=updates,
    )
    db.commit()
    stats_map = _get_supplier_stats(db, [sup.id])
    return _serialize_supplier(sup, *stats_map.get(sup.id, (3, 24)))
