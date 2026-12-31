from decimal import Decimal
from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.master import Supplier, SupplierProduct, User
from app.schemas.master import SupplierCreateIn, SupplierUpdateIn
from app.security import get_current_user, require_role
from app.services.audit import log_audit
from app.routers._serializers import serialize_supplier as _serialize_supplier
from app.utils import new_uuid, paginate_meta

router = APIRouter(tags=["Master Data & Dashboard"])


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
