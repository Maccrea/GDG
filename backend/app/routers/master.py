from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.agent import PendingAction
from app.models.inventory import Inventory
from app.models.master import Branch, Location, Product, Supplier, User
from app.models.procurement import PurchaseOrder
from app.schemas.inventory import BranchHealthOut, DashboardSummaryOut
from app.security import get_current_user
from app.utils import paginate_meta, to_iso_wib

router = APIRouter(tags=["Master & Dashboard"])


@router.get("/dashboard/summary", response_model=DashboardSummaryOut)
def get_dashboard_summary(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    shelf_rows = db.execute(
        select(Inventory, Location, Branch)
        .join(Location, Inventory.location_id == Location.id)
        .outerjoin(Branch, Location.branch_id == Branch.id)
        .where(Location.type == "shelf")
    ).all()

    counts = {"stockout": 0, "critical": 0, "low": 0, "overstock": 0, "ok": 0}
    branch_map: dict[str, dict] = {}

    for inv, loc, branch in shelf_rows:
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
        score = round(max(0.0, 100.0 - (penalty / total) * 100.0), 1)
        branch_health.append(BranchHealthOut(**entry, health_score=score))

    pending_approvals = db.execute(
        select(func.count(PendingAction.id)).where(PendingAction.status == "pending")
    ).scalar_one()

    open_pos = db.execute(
        select(func.count(PurchaseOrder.id)).where(
            PurchaseOrder.status.in_(["draft", "pending_approval", "approved", "sent", "confirmed", "shipped", "partially_received"])
        )
    ).scalar_one()

    return DashboardSummaryOut(
        stockout_count=counts["stockout"],
        critical_count=counts["critical"],
        low_count=counts["low"],
        overstock_count=counts["overstock"],
        ok_count=counts["ok"],
        pending_approvals=pending_approvals,
        open_pos=open_pos,
        branch_health=branch_health,
    )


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
        stmt = stmt.where((Branch.name.ilike(like)) | (Branch.city.ilike(like)) | (Branch.code.ilike(like)))
    all_rows = db.execute(stmt.order_by(Branch.code.asc())).scalars().all()
    total = len(all_rows)
    sliced = all_rows[(page - 1) * limit : page * limit]

    locs = db.execute(select(Location)).scalars().all()
    loc_by_branch: dict[str, list[dict]] = {}
    for l in locs:
        if l.branch_id:
            loc_by_branch.setdefault(l.branch_id, []).append(
                {"id": l.id, "code": l.code, "name": l.name, "type": l.type}
            )

    return {
        "data": [
            {
                "id": b.id,
                "code": b.code,
                "name": b.name,
                "city": b.city,
                "address": b.address,
                "locations": loc_by_branch.get(b.id, []),
                "created_at": to_iso_wib(b.created_at),
            }
            for b in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/products")
def list_products(
    q: str | None = Query(default=None),
    category: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Product).where(Product.is_active.is_(True))
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where((Product.name.ilike(like)) | (Product.sku.ilike(like)) | (Product.category.ilike(like)))
    if category:
        stmt = stmt.where(Product.category == category)

    all_rows = db.execute(stmt.order_by(Product.sku.asc())).scalars().all()
    total = len(all_rows)
    sliced = all_rows[(page - 1) * limit : page * limit]
    return {
        "data": [
            {
                "id": p.id,
                "sku": p.sku,
                "name": p.name,
                "category": p.category,
                "unit": p.unit,
                "pack_size": p.pack_size,
                "unit_price": p.unit_price,
                "review_days": p.review_days,
                "created_at": to_iso_wib(p.created_at),
            }
            for p in sliced
        ],
        "meta": paginate_meta(page, limit, total),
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
        like = f"%{q.strip()}%"
        stmt = stmt.where((Supplier.name.ilike(like)) | (Supplier.code.ilike(like)))
    all_rows = db.execute(stmt.order_by(Supplier.code.asc())).scalars().all()
    total = len(all_rows)
    sliced = all_rows[(page - 1) * limit : page * limit]
    return {
        "data": [
            {
                "id": s.id,
                "code": s.code,
                "name": s.name,
                "contact_email": s.contact_email,
                "phone": s.phone,
                "reliability_score": s.reliability_score,
                "default_lead_time_days": s.default_lead_time_days,
                "created_at": to_iso_wib(s.created_at),
            }
            for s in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }
