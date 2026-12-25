import json
from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.master import Product, Supplier, User
from app.models.procurement import (
    GoodsReceipt,
    GoodsReceiptItem,
    PurchaseOrder,
    PurchaseOrderEvent,
    PurchaseRequisition,
)
from app.schemas.procurement import GoodsReceiptIn, SupplierWebhookIn
from app.security import require_role, require_webhook_signature, verify_webhook_signature
from app.services.approval_svc import create_pending_action
from app.services.audit import log_audit
from app.services.inventory_svc import apply_stock_change
from app.services.supplier_sim import apply_supplier_status_update
from app.services.task_svc import complete_matching_field_task
from app.utils import new_uuid, now_utc, paginate_meta, to_iso_wib

router = APIRouter(tags=["Procurement & Webhook"])


@router.get("/purchase-requisitions")
def list_purchase_requisitions(
    status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager", "warehouse_staff", "procurement_staff")),
):
    stmt = select(PurchaseRequisition)
    if status:
        stmt = stmt.where(PurchaseRequisition.status == status)
    rows = db.execute(stmt.order_by(PurchaseRequisition.created_at.desc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {
        "data": [
            {
                "id": pr.id,
                "run_id": pr.run_id,
                "status": pr.status,
                "reason": pr.reason,
                "created_at": to_iso_wib(pr.created_at),
            }
            for pr in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/purchase-orders")
def list_purchase_orders(
    status: str | None = Query(default=None),
    supplier_id: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager", "warehouse_staff", "procurement_staff")),
):
    stmt = select(PurchaseOrder, Supplier.name).join(Supplier, PurchaseOrder.supplier_id == Supplier.id)
    if status:
        stmt = stmt.where(PurchaseOrder.status == status)
    if supplier_id:
        stmt = stmt.where(PurchaseOrder.supplier_id == supplier_id)
    rows = db.execute(stmt.order_by(PurchaseOrder.sent_at.desc())).all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {
        "data": [
            {
                "id": po.id,
                "pr_id": po.pr_id,
                "supplier_id": po.supplier_id,
                "supplier_name": sup_name,
                "delivery_location_id": po.delivery_location_id,
                "status": po.status,
                "total": int(po.total),
                "items_count": len(po.items),
                "eta": to_iso_wib(po.eta),
                "sent_at": to_iso_wib(po.sent_at),
            }
            for po, sup_name in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/purchase-orders/{po_id}")
def get_purchase_order_detail(
    po_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager", "warehouse_staff", "procurement_staff")),
):
    po = db.get(PurchaseOrder, po_id)
    if not po:
        raise AppError("NOT_FOUND", "Purchase Order tidak ditemukan", status_code=404)
    supplier = db.get(Supplier, po.supplier_id)

    items_out = []
    for it in po.items:
        prod = db.get(Product, it.product_id)
        items_out.append(
            {
                "product_id": it.product_id,
                "product_sku": prod.sku if prod else "",
                "product_name": prod.name if prod else "",
                "qty": it.qty,
                "unit_price": int(it.unit_price),
                "subtotal": int(it.qty * it.unit_price),
            }
        )

    events = db.execute(
        select(PurchaseOrderEvent)
        .where(PurchaseOrderEvent.po_id == po.id)
        .order_by(PurchaseOrderEvent.created_at.asc())
    ).scalars().all()

    return {
        "po": {
            "id": po.id,
            "pr_id": po.pr_id,
            "supplier_id": po.supplier_id,
            "supplier_name": supplier.name if supplier else "",
            "delivery_location_id": po.delivery_location_id,
            "status": po.status,
            "total": int(po.total),
            "eta": to_iso_wib(po.eta),
            "sent_at": to_iso_wib(po.sent_at),
        },
        "items": items_out,
        "events": [
            {
                "id": e.id,
                "status": e.status,
                "actor_type": e.actor_type,
                "note": e.note,
                "created_at": to_iso_wib(e.created_at),
            }
            for e in events
        ],
    }


@router.post("/webhooks/supplier")
async def supplier_webhook(
    request: Request,
    x_signature: str = Depends(require_webhook_signature),
    db: Session = Depends(get_db),
):
    raw_body = await request.body()
    if not verify_webhook_signature(raw_body, x_signature):
        raise AppError("INVALID_SIGNATURE", "Signature webhook tidak valid", status_code=401)
    try:
        data = json.loads(raw_body.decode("utf-8"))
        body = SupplierWebhookIn(**data)
    except Exception as exc:
        raise AppError("VALIDATION_ERROR", "Payload webhook tidak valid", status_code=422) from exc

    po = apply_supplier_status_update(db, body.po_id, body.status, body.eta, actor_id="supplier_webhook")
    db.commit()
    return {"status": "ok", "po_id": po.id, "po_status": po.status, "eta": to_iso_wib(po.eta)}


@router.post("/purchase-orders/{po_id}/goods-receipts")
def create_goods_receipt(
    po_id: str,
    body: GoodsReceiptIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("warehouse_staff")),
):
    po = db.get(PurchaseOrder, po_id)
    if not po:
        raise AppError("NOT_FOUND", "Purchase Order tidak ditemukan", status_code=404)
    if po.status in ("received", "cancelled"):
        raise AppError("CONFLICT", f"PO berstatus '{po.status}' tidak bisa menerima barang lagi", status_code=409)

    po_items_by_prod = {it.product_id: it for it in po.items}
    now = now_utc()
    gr = GoodsReceipt(id=new_uuid(), po_id=po.id, received_by=current_user.id, discrepancy=False, created_at=now)
    db.add(gr)
    db.flush()

    discrepancies: list[dict] = []
    for item_in in body.items:
        po_item = po_items_by_prod.get(item_in.product_id)
        if not po_item:
            raise AppError("VALIDATION_ERROR", f"Produk {item_in.product_id} tidak ada dalam PO {po.id}", status_code=422)

        db.add(
            GoodsReceiptItem(
                receipt_id=gr.id,
                product_id=item_in.product_id,
                qty_ordered=po_item.qty,
                qty_received=item_in.qty_received,
                condition=item_in.condition,
            )
        )
        apply_stock_change(
            db,
            product_id=item_in.product_id,
            location_id=po.delivery_location_id,
            qty_delta=item_in.qty_received,
            movement_type="receipt",
            ref_type="goods_receipt",
            ref_id=gr.id,
            actor_type="user",
            actor_id=current_user.id,
            on_order_delta=-min(po_item.qty, item_in.qty_received),
        )

        delta = item_in.qty_received - po_item.qty
        if delta != 0 or item_in.condition.lower() not in ("good", "baik"):
            gr.discrepancy = True
            prod = db.get(Product, item_in.product_id)
            discrepancies.append(
                {
                    "product_id": item_in.product_id,
                    "product_name": prod.name if prod else item_in.product_id,
                    "qty_ordered": po_item.qty,
                    "qty_received": item_in.qty_received,
                    "delta": delta,
                    "condition": item_in.condition,
                }
            )

    po.status = "partially_received" if any(d["delta"] < 0 for d in discrepancies) else "received"
    db.add(
        PurchaseOrderEvent(
            id=new_uuid(),
            po_id=po.id,
            status=po.status,
            actor_type="user",
            note=f"Goods receipt dicatat oleh {current_user.name}",
            created_at=now,
        )
    )

    approval_id = None
    if discrepancies:
        first = discrepancies[0]
        adj_delta = first["delta"] if first["delta"] != 0 else -1
        pa = create_pending_action(
            db,
            idempotency_key=f"gr-disc-{gr.id}-{first['product_id']}",
            action_type="stock_adjustment",
            risk="medium",
            payload_json={
                "product_id": first["product_id"],
                "location_id": po.delivery_location_id,
                "delta": adj_delta,
                "reason": f"Selisih goods receipt PO {po.id}: ordered {first['qty_ordered']}, received {first['qty_received']} ({first['condition']})",
            },
        )
        approval_id = pa.id

    complete_matching_field_task(db, task_type="receive_po", ref_id=po.id, user=current_user)
    log_audit(
        db,
        actor_type="user",
        actor_id=current_user.id,
        actor_role=current_user.role,
        action="create_goods_receipt",
        entity="goods_receipt",
        entity_id=gr.id,
        meta_json={"po_id": po.id, "discrepancy": gr.discrepancy, "approval_id": approval_id},
    )
    db.commit()

    return {
        "receipt": {
            "id": gr.id,
            "po_id": po.id,
            "po_status": po.status,
            "discrepancy": gr.discrepancy,
            "created_at": to_iso_wib(gr.created_at),
        },
        "discrepancy": {"items": discrepancies, "approval_id": approval_id} if discrepancies else None,
    }
