from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.database import get_db
from app.models.agent import PendingAction
from app.models.inventory import Inventory
from app.models.master import Branch, Location, Sector, User
from app.models.procurement import PurchaseOrder
from app.security import get_current_user
from app.utils import paginate_meta

router = APIRouter(tags=["Master Data & Dashboard"])

BRANCH_CITY_MAP = {
    "b-A": "Jakarta Selatan",
    "b-B": "Bandung",
    "b-C": "Surabaya",
    "b-D": "Semarang",
}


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
