from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.master import Location, Product, User
from app.models.procurement import Transfer
from app.schemas.procurement import TransferReceiveIn
from app.security import get_current_user
from app.services.audit import log_audit
from app.services.inventory_svc import apply_stock_change
from app.utils import now_wib, paginate_meta, to_iso_wib

router = APIRouter(prefix="/transfers", tags=["Transfers & Store Ops"])


@router.get("")
def list_transfers(
    status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(Transfer)
    if status:
        stmt = stmt.where(Transfer.status == status)
    rows = db.execute(stmt.order_by(Transfer.created_at.desc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]

    products = {p.id: p for p in db.execute(select(Product)).scalars().all()}
    locations = {l.id: l for l in db.execute(select(Location)).scalars().all()}

    return {
        "data": [
            {
                "id": t.id,
                "transfer_number": t.transfer_number,
                "product_id": t.product_id,
                "product_name": products[t.product_id].name if t.product_id in products else "",
                "from_location_id": t.from_location_id,
                "from_location_name": locations[t.from_location_id].name if t.from_location_id in locations else "",
                "to_location_id": t.to_location_id,
                "to_location_name": locations[t.to_location_id].name if t.to_location_id in locations else "",
                "qty": t.qty,
                "qty_received": t.qty_received,
                "status": t.status,
                "created_by": t.created_by,
                "created_at": to_iso_wib(t.created_at),
                "received_at": to_iso_wib(t.received_at),
            }
            for t in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.post("/{transfer_id}/receive")
def receive_transfer(
    transfer_id: str,
    body: TransferReceiveIn | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tr = db.get(Transfer, transfer_id)
    if not tr:
        raise AppError("NOT_FOUND", "Transfer tidak ditemukan", status_code=404)
    if tr.status == "received":
        raise AppError("CONFLICT", "Transfer ini sudah dikonfirmasi diterima", status_code=409)

    qty_to_receive = tr.qty
    if body and body.items:
        qty_to_receive = sum(item.qty_received for item in body.items)

    inv, _mv = apply_stock_change(
        db,
        product_id=tr.product_id,
        location_id=tr.to_location_id,
        qty_delta=qty_to_receive,
        movement_type="transfer_in",
        reference_type="transfer",
        reference_id=tr.id,
        notes=f"Penerimaan transfer {tr.transfer_number}",
        created_by=current_user.name,
    )
    tr.qty_received = qty_to_receive
    tr.status = "received"
    tr.received_at = now_wib()

    log_audit(
        db,
        actor=current_user.name,
        actor_role=current_user.role,
        action=f"Mengonfirmasi penerimaan transfer {tr.transfer_number} ({qty_to_receive} unit)",
        entity_type="transfer",
        entity_id=tr.id,
        details={"qty_received": qty_to_receive, "new_balance": inv.on_hand},
    )
    db.commit()

    return {
        "id": tr.id,
        "transfer_number": tr.transfer_number,
        "status": tr.status,
        "qty_received": tr.qty_received,
        "destination_on_hand": inv.on_hand,
        "received_at": to_iso_wib(tr.received_at),
    }
