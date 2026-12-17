import json
from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.master import Product, Supplier, User
from app.models.procurement import (
    GoodsReceipt,
    GoodsReceiptItem,
    PurchaseOrder,
    PurchaseOrderItem,
    PurchaseRequisition,
)
from app.schemas.procurement import GoodsReceiptIn, SupplierWebhookIn
from app.security import get_current_user, require_webhook_signature, verify_webhook_signature
from app.services.approval_svc import create_pending_action
from app.services.audit import log_audit
from app.services.inventory_svc import apply_stock_change
from app.services.supplier_sim import apply_supplier_status_update
from app.utils import now_wib, paginate_meta, to_iso_wib

router = APIRouter(tags=["Procurement"])


@router.get("/purchase-requisitions")
def list_purchase_requisitions(
    status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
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
                "pr_number": pr.pr_number,
                "status": pr.status,
                "reason": pr.reason,
                "run_id": pr.run_id,
                "created_by": pr.created_by,
                "items_count": len(pr.items),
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
    _: User = Depends(get_current_user),
):
    stmt = select(PurchaseOrder, Supplier.name).join(Supplier, PurchaseOrder.supplier_id == Supplier.id)
    if status:
        stmt = stmt.where(PurchaseOrder.status == status)
    if supplier_id:
        stmt = stmt.where(PurchaseOrder.supplier_id == supplier_id)
    rows = db.execute(stmt.order_by(PurchaseOrder.created_at.desc())).all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {
        "data": [
            {
                "id": po.id,
                "po_number": po.po_number,
                "pr_id": po.pr_id,
                "supplier_id": po.supplier_id,
                "supplier_name": sup_name,
                "delivery_location_id": po.delivery_location_id,
                "status": po.status,
                "total_amount": po.total_amount,
                "items_count": len(po.items),
                "eta": to_iso_wib(po.eta),
                "created_at": to_iso_wib(po.created_at),
            }
            for po, sup_name in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.get("/purchase-orders/{po_id}")
def get_purchase_order_detail(
    po_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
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
                "id": it.id,
                "product_id": it.product_id,
                "product_sku": prod.sku if prod else "",
                "product_name": prod.name if prod else "",
                "qty_ordered": it.qty_ordered,
                "qty_received": it.qty_received,
                "unit_price": it.unit_price,
                "subtotal": it.qty_ordered * it.unit_price,
            }
        )

    return {
        "po": {
            "id": po.id,
            "po_number": po.po_number,
            "pr_id": po.pr_id,
            "supplier_id": po.supplier_id,
            "supplier_name": supplier.name if supplier else "",
            "delivery_location_id": po.delivery_location_id,
            "status": po.status,
            "total_amount": po.total_amount,
            "eta": to_iso_wib(po.eta),
            "created_at": to_iso_wib(po.created_at),
        },
        "items": items_out,
        "timeline": po.timeline or [],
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

    po = apply_supplier_status_update(
        db,
        body.po_id,
        body.status,
        body.eta,
        actor="Supplier Webhook",
    )
    db.commit()
    return {"status": "ok", "po_id": po.id, "po_status": po.status, "eta": to_iso_wib(po.eta)}


@router.post("/purchase-orders/{po_id}/goods-receipts")
def create_goods_receipt(
    po_id: str,
    body: GoodsReceiptIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    po = db.get(PurchaseOrder, po_id)
    if not po:
        raise AppError("NOT_FOUND", "Purchase Order tidak ditemukan", status_code=404)
    if po.status in ("received", "cancelled"):
        raise AppError("CONFLICT", f"PO berstatus '{po.status}' tidak bisa menerima barang lagi", status_code=409)

    po_items_by_prod = {it.product_id: it for it in po.items}
    rc_count = db.execute(select(func.count(GoodsReceipt.id))).scalar_one()
    receipt_number = f"GR-{400 + rc_count + 1:04d}"

    gr = GoodsReceipt(
        receipt_number=receipt_number,
        po_id=po.id,
        received_by=current_user.name,
        notes=body.notes,
        has_discrepancy=False,
    )
    db.add(gr)
    db.flush()

    discrepancies: list[dict] = []
    for item_in in body.items:
        po_item = po_items_by_prod.get(item_in.product_id)
        if not po_item:
            raise AppError(
                "VALIDATION_ERROR",
                f"Produk {item_in.product_id} tidak ada dalam PO {po.po_number}",
                status_code=422,
            )

        remaining_expected = max(0, po_item.qty_ordered - po_item.qty_received)
        po_item.qty_received += item_in.qty_received

        gr_item = GoodsReceiptItem(
            receipt_id=gr.id,
            product_id=item_in.product_id,
            qty_expected=remaining_expected,
            qty_received=item_in.qty_received,
            condition=item_in.condition,
        )
        db.add(gr_item)

        apply_stock_change(
            db,
            product_id=item_in.product_id,
            location_id=po.delivery_location_id,
            qty_delta=item_in.qty_received,
            movement_type="receipt",
            reference_type="goods_receipt",
            reference_id=gr.id,
            notes=f"Penerimaan {receipt_number} untuk {po.po_number} ({item_in.condition})",
            created_by=current_user.name,
            on_order_delta=-min(remaining_expected, item_in.qty_received),
        )

        delta = item_in.qty_received - remaining_expected
        if delta != 0 or item_in.condition.lower() not in ("good", "baik"):
            gr.has_discrepancy = True
            prod = db.get(Product, item_in.product_id)
            discrepancies.append(
                {
                    "product_id": item_in.product_id,
                    "product_name": prod.name if prod else item_in.product_id,
                    "qty_expected": remaining_expected,
                    "qty_received": item_in.qty_received,
                    "delta": delta,
                    "condition": item_in.condition,
                }
            )

    all_complete = all(it.qty_received >= it.qty_ordered for it in po.items)
    po.status = "received" if all_complete else "partially_received"
    now = now_wib()
    timeline = list(po.timeline or [])
    timeline.append(
        {
            "status": po.status,
            "at": to_iso_wib(now),
            "note": f"Goods receipt {receipt_number} dicatat oleh {current_user.name}",
        }
    )
    po.timeline = timeline

    created_approval = None
    if discrepancies:
        first = discrepancies[0]
        adj_delta = first["delta"] if first["delta"] != 0 else -1
        pa = create_pending_action(
            db,
            idempotency_key=f"gr-discrepancy-{gr.id}-{first['product_id']}",
            action_type="stock_adjustment",
            risk="medium",
            title=f"Rekonsiliasi selisih penerimaan {po.po_number} ({first['product_name']})",
            payload={
                "product_id": first["product_id"],
                "location_id": po.delivery_location_id,
                "delta": adj_delta,
                "reason": f"Selisih goods receipt {receipt_number}: expected {first['qty_expected']}, received {first['qty_received']} ({first['condition']})",
            },
            reasoning=(
                f"Terdeteksi selisih pada penerimaan {receipt_number} untuk {po.po_number}. "
                f"Diperlukan persetujuan penyesuaian stok."
            ),
            evidence=[
                {
                    "tool": "goods_receipt_reconciliation",
                    "summary": f"{first['product_name']}: dipesan {first['qty_expected']}, diterima {first['qty_received']}",
                }
            ],
        )
        created_approval = pa.id

    log_audit(
        db,
        actor=current_user.name,
        actor_role=current_user.role,
        action=f"Mencatat goods receipt {receipt_number} untuk {po.po_number}",
        entity_type="goods_receipt",
        entity_id=gr.id,
        details={"po_number": po.po_number, "has_discrepancy": gr.has_discrepancy, "discrepancies": discrepancies},
    )
    db.commit()

    return {
        "receipt": {
            "id": gr.id,
            "receipt_number": gr.receipt_number,
            "po_id": po.id,
            "po_status": po.status,
            "has_discrepancy": gr.has_discrepancy,
            "created_at": to_iso_wib(gr.created_at),
        },
        "discrepancy": (
            {"items": discrepancies, "approval_id": created_approval}
            if discrepancies
            else None
        ),
    }
