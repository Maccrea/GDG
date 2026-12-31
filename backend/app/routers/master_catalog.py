from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.inventory import Inventory
from app.models.master import Category, Location, Product, User
from app.schemas.master import CategoryUpdateIn, ProductCreateIn, ProductUpdateIn
from app.security import get_current_user, require_role
from app.services.audit import log_audit
from app.services.forecast import classify_stock_status, compute_forecast_metrics
from app.services.inventory_svc import get_branch_sales_28d, recalculate_category_inventory
from app.routers._serializers import serialize_category as _serialize_category
from app.routers._serializers import serialize_product as _serialize_product
from app.utils import new_uuid, paginate_meta

router = APIRouter(tags=["Master Data & Dashboard"])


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
