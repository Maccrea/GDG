from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.agent import FieldTask
from app.models.master import Location, Product, User
from app.models.procurement import Transfer
from app.schemas.procurement import TransferReceiveIn
from app.security import require_role
from app.services.audit import log_audit
from app.services.inventory_svc import apply_stock_change
from app.services.task_svc import complete_matching_field_task, create_field_task
from app.utils import paginate_meta, to_iso_wib

router = APIRouter(prefix="/transfers", tags=["Transfers & Store Ops"])


def _serialize_transfer(tr: Transfer, locations: dict[str, Location], products: dict[str, Product]) -> dict:
    to_loc = locations.get(tr.to_location_id)
    from_loc = locations.get(tr.from_location_id)
    return {
        "id": tr.id,
        "from_location_id": tr.from_location_id,
        "from_location_name": from_loc.name if from_loc else "",
        "to_location_id": tr.to_location_id,
        "to_location_name": to_loc.name if to_loc else "",
        "to_branch_id": to_loc.branch_id if to_loc else None,
        "status": tr.status,
        "action_id": tr.action_id,
        "items": [
            {
                "product_id": it.product_id,
                "product_name": products[it.product_id].name if it.product_id in products else "",
                "qty": it.qty,
                "qty_received": it.qty_received,
            }
            for it in tr.items
        ],
        "created_at": to_iso_wib(tr.created_at),
    }


@router.get("")
def list_transfers(
    status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager", "warehouse_staff", "procurement_staff", "store_staff")),
):
    stmt = select(Transfer).join(Location, Transfer.to_location_id == Location.id)
    if current_user.role == "store_staff" and current_user.branch_id:
        stmt = stmt.where(Location.branch_id == current_user.branch_id)
    if status:
        stmt = stmt.where(Transfer.status == status)

    rows = db.execute(stmt.order_by(Transfer.created_at.desc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]

    locations = {l.id: l for l in db.execute(select(Location)).scalars().all()}
    products = {p.id: p for p in db.execute(select(Product)).scalars().all()}
    return {
        "data": [_serialize_transfer(tr, locations, products) for tr in sliced],
        "meta": paginate_meta(page, limit, total),
    }


@router.post("/{transfer_id}/dispatch")
def dispatch_transfer(
    transfer_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("warehouse_staff")),
):
    tr = db.get(Transfer, transfer_id)
    if not tr:
        raise AppError("NOT_FOUND", "Transfer tidak ditemukan", status_code=404)
    if tr.status not in ("approved", "proposed", "picking", "packed"):
        raise AppError("CONFLICT", f"Transfer berstatus '{tr.status}' tidak bisa di-dispatch", status_code=409)

    for it in tr.items:
        apply_stock_change(
            db,
            product_id=it.product_id,
            location_id=tr.from_location_id,
            qty_delta=-it.qty,
            movement_type="transfer_out",
            ref_type="transfer",
            ref_id=tr.id,
            actor_type="user",
            actor_id=current_user.id,
        )

    tr.status = "in_transit"
    to_loc = db.get(Location, tr.to_location_id)

    # If ship_transfer task belonged to a run, complete it & spawn receive_transfer task for destination store_staff
    ship_task = db.execute(
        select(FieldTask).where(FieldTask.type == "ship_transfer", FieldTask.ref_id == tr.id)
    ).scalars().first()
    if ship_task:
        create_field_task(
            db,
            run_id=ship_task.run_id,
            action_id=ship_task.action_id,
            assignee_role="store_staff",
            branch_id=to_loc.branch_id if to_loc else None,
            task_type="receive_transfer",
            ref_type="transfer",
            ref_id=tr.id,
            message=f"Transfer {tr.id[:8]} sedang dikirim menuju {to_loc.name if to_loc else 'cabang'}. Harap konfirmasi saat tiba.",
        )
        complete_matching_field_task(db, task_type="ship_transfer", ref_id=tr.id, user=current_user)

    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="dispatch_transfer",
        entity="transfer",
        entity_id=tr.id,
        meta_json={"status": "in_transit", "items_count": len(tr.items)},
    )
    db.commit()
    return {"id": tr.id, "status": tr.status, "items_count": len(tr.items)}


@router.post("/{transfer_id}/receive")
def receive_transfer(
    transfer_id: str,
    body: TransferReceiveIn | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("store_staff")),
):
    tr = db.get(Transfer, transfer_id)
    if not tr:
        raise AppError("NOT_FOUND", "Transfer tidak ditemukan", status_code=404)
    to_loc = db.get(Location, tr.to_location_id)
    if to_loc and to_loc.branch_id != current_user.branch_id:
        raise AppError("FORBIDDEN", "Peran tidak berwenang", status_code=403)
    if tr.status == "received":
        raise AppError("CONFLICT", "Transfer ini sudah dikonfirmasi diterima", status_code=409)

    override_map = {it.product_id: it.qty_received for it in (body.items if body else []) if it.product_id}
    received_summary = []

    for it in tr.items:
        qty_rcv = override_map.get(it.product_id, it.qty)
        it.qty_received = qty_rcv
        inv, _ = apply_stock_change(
            db,
            product_id=it.product_id,
            location_id=tr.to_location_id,
            qty_delta=qty_rcv,
            movement_type="transfer_in",
            ref_type="transfer",
            ref_id=tr.id,
            actor_type="user",
            actor_id=current_user.id,
        )
        received_summary.append({"product_id": it.product_id, "qty_received": qty_rcv, "new_on_hand": inv.on_hand})

    tr.status = "received"
    complete_matching_field_task(db, task_type="receive_transfer", ref_id=tr.id, user=current_user)
    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="receive_transfer",
        entity="transfer",
        entity_id=tr.id,
        meta_json={"items": received_summary},
    )
    db.commit()
    return {"id": tr.id, "status": tr.status, "items": received_summary}
