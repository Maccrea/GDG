from datetime import timedelta
from typing import Any
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.config import get_settings
from app.enums import ActionType, ApprovalStatus, RunStatus
from app.exceptions import AppError
from app.models.agent import AgentRun, AgentStep, PendingAction
from app.models.inventory import Inventory
from app.models.master import Location, Product, Supplier, User
from app.models.procurement import PurchaseOrder, PurchaseOrderItem, PurchaseRequisition, Transfer
from app.schemas.approvals import ApprovalItemOut
from app.services.audit import log_audit
from app.services.inventory_svc import apply_stock_change
from app.services.sse_hub import record_and_emit_step
from app.services.supplier_sim import schedule_supplier_simulation
from app.utils import ensure_wib, now_wib, to_iso_wib


def serialize_approval(pa: PendingAction) -> ApprovalItemOut:
    return ApprovalItemOut(
        id=pa.id,
        run_id=pa.run_id,
        action_type=pa.action_type,
        risk=pa.risk,
        title=pa.title,
        payload=pa.payload,
        modified_payload=pa.modified_payload,
        reasoning=pa.reasoning,
        evidence=pa.evidence or [],
        status=pa.status,
        required_role=pa.required_role,
        decision_note=pa.decision_note,
        decided_by=pa.decided_by,
        decided_at=to_iso_wib(pa.decided_at),
        execution_result=pa.execution_result,
        expires_at=to_iso_wib(pa.expires_at) or "",
        created_at=to_iso_wib(pa.created_at) or "",
    )


def create_pending_action(
    db: Session,
    *,
    idempotency_key: str,
    action_type: str,
    title: str,
    payload: dict[str, Any],
    reasoning: str,
    evidence: list[dict[str, Any]],
    risk: str = "medium",
    run_id: str | None = None,
) -> PendingAction:
    existing = db.execute(
        select(PendingAction).where(PendingAction.idempotency_key == idempotency_key)
    ).scalar_one_or_none()
    if existing:
        return existing

    settings = get_settings()
    required_role = "ops_manager"
    if action_type == ActionType.purchase_order.value and settings.approval_owner_threshold > 0:
        total = int(payload.get("total", 0))
        if total > settings.approval_owner_threshold:
            required_role = "owner"

    now = now_wib()
    pa = PendingAction(
        run_id=run_id,
        idempotency_key=idempotency_key,
        action_type=action_type,
        risk=risk,
        title=title,
        payload=payload,
        reasoning=reasoning,
        evidence=evidence,
        status=ApprovalStatus.pending.value,
        required_role=required_role,
        expires_at=now + timedelta(hours=24),
        created_at=now,
    )
    db.add(pa)
    db.flush()
    return pa


def _next_doc_number(db: Session, model_cls, prefix: str) -> str:
    count = db.execute(select(func.count(model_cls.id))).scalar_one()
    return f"{prefix}-{400 + count + 1:04d}"


def _resume_agent_run_after_decision(
    db: Session,
    pa: PendingAction,
    decision: str,
    summary_note: str,
) -> None:
    if not pa.run_id:
        return
    run = db.get(AgentRun, pa.run_id)
    if not run:
        return

    step_count = db.execute(
        select(func.count(AgentStep.id)).where(AgentStep.run_id == run.id)
    ).scalar_one()

    record_and_emit_step(
        db,
        run.id,
        step_count + 1,
        "run.resumed",
        {"approval_id": pa.id, "decision": decision},
    )

    still_pending = db.execute(
        select(func.count(PendingAction.id)).where(
            PendingAction.run_id == run.id,
            PendingAction.status == ApprovalStatus.pending.value,
        )
    ).scalar_one()

    if still_pending == 0 and run.status == RunStatus.waiting_approval.value:
        run.status = RunStatus.completed.value
        run.completed_at = now_wib()
        run.summary = summary_note
        run.output_json = {
            "summary": summary_note,
            "actions_proposed": [
                {
                    "approval_id": pa.id,
                    "action_type": pa.action_type,
                    "status": pa.status,
                    "title": pa.title,
                }
            ],
            "risks": [],
        }
        record_and_emit_step(
            db,
            run.id,
            step_count + 2,
            "run.completed",
            {
                "summary": summary_note,
                "stats": {"steps": step_count + 2, "decision": decision},
            },
        )


def _execute_purchase_order(db: Session, payload: dict[str, Any], user: User) -> dict[str, Any]:
    supplier_id = payload.get("supplier_id")
    delivery_location_id = payload.get("delivery_location_id")
    raw_items = payload.get("items") or []
    if not supplier_id or not delivery_location_id or not raw_items:
        raise AppError("VALIDATION_ERROR", "Payload PO wajib memiliki supplier_id, delivery_location_id, dan items", status_code=422)

    supplier = db.get(Supplier, supplier_id)
    location = db.get(Location, delivery_location_id)
    if not supplier or not location:
        raise AppError("NOT_FOUND", "Supplier atau lokasi pengiriman tidak ditemukan", status_code=404)

    now = now_wib()
    po_number = _next_doc_number(db, PurchaseOrder, "PO")
    total_amount = 0
    po_items: list[PurchaseOrderItem] = []

    for it in raw_items:
        prod = db.get(Product, it["product_id"])
        if not prod:
            raise AppError("NOT_FOUND", f"Produk {it['product_id']} tidak ditemukan", status_code=404)
        qty = int(it["qty"])
        if qty <= 0:
            raise AppError("VALIDATION_ERROR", "Qty PO harus lebih besar dari 0", status_code=422)
        unit_price = int(it.get("unit_price") or prod.unit_price)
        total_amount += qty * unit_price
        po_items.append(
            PurchaseOrderItem(
                product_id=prod.id,
                qty_ordered=qty,
                qty_received=0,
                unit_price=unit_price,
            )
        )

    po = PurchaseOrder(
        po_number=po_number,
        pr_id=payload.get("pr_id"),
        supplier_id=supplier.id,
        delivery_location_id=location.id,
        status="sent",
        total_amount=total_amount,
        eta=now + timedelta(days=supplier.default_lead_time_days),
        approved_by=user.id,
        timeline=[
            {"status": "draft", "at": to_iso_wib(now), "note": "Disusun oleh Agen Prima"},
            {"status": "approved", "at": to_iso_wib(now), "note": f"Disetujui oleh {user.name}"},
            {"status": "sent", "at": to_iso_wib(now), "note": f"Dikirim ke {supplier.name}"},
        ],
    )
    db.add(po)
    db.flush()

    for pi in po_items:
        pi.po_id = po.id
        db.add(pi)
        inv = db.execute(
            select(Inventory).where(
                Inventory.product_id == pi.product_id,
                Inventory.location_id == location.id,
            )
        ).scalar_one_or_none()
        if inv:
            inv.on_order += pi.qty_ordered

    if payload.get("pr_id"):
        pr = db.get(PurchaseRequisition, payload["pr_id"])
        if pr:
            pr.status = "converted"

    log_audit(
        db,
        actor=user.name,
        actor_role=user.role,
        action=f"Menyetujui dan mengirim {po.po_number} ke {supplier.name}",
        entity_type="purchase_order",
        entity_id=po.id,
        details={"po_number": po.po_number, "total": total_amount, "items_count": len(po_items)},
    )
    return {
        "po_id": po.id,
        "po_number": po.po_number,
        "status": po.status,
        "total": total_amount,
    }


def _execute_stock_transfer(db: Session, payload: dict[str, Any], user: User) -> dict[str, Any]:
    product_id = payload.get("product_id")
    from_loc_id = payload.get("from_location_id")
    to_loc_id = payload.get("to_location_id")
    qty = int(payload.get("qty", 0))
    if not product_id or not from_loc_id or not to_loc_id or qty <= 0:
        raise AppError("VALIDATION_ERROR", "Payload transfer tidak lengkap", status_code=422)

    from_inv = db.execute(
        select(Inventory).where(Inventory.product_id == product_id, Inventory.location_id == from_loc_id)
    ).scalar_one_or_none()
    if not from_inv or from_inv.on_hand < qty:
        raise AppError("INSUFFICIENT_STOCK", "Stok lokasi asal tidak mencukupi untuk transfer", status_code=400)

    tr_number = _next_doc_number(db, Transfer, "TR")
    tr = Transfer(
        transfer_number=tr_number,
        product_id=product_id,
        from_location_id=from_loc_id,
        to_location_id=to_loc_id,
        qty=qty,
        status="in_transit",
        created_by=user.name,
    )
    db.add(tr)
    db.flush()

    apply_stock_change(
        db,
        product_id=product_id,
        location_id=from_loc_id,
        qty_delta=-qty,
        movement_type="transfer_out",
        reference_type="transfer",
        reference_id=tr.id,
        notes=f"Transfer keluar {tr_number}",
        created_by=user.name,
    )

    log_audit(
        db,
        actor=user.name,
        actor_role=user.role,
        action=f"Menyetujui transfer {tr_number} sebanyak {qty} unit",
        entity_type="transfer",
        entity_id=tr.id,
        details={"transfer_number": tr_number, "qty": qty},
    )
    return {"transfer_id": tr.id, "transfer_number": tr_number, "status": tr.status, "qty": qty}


def _execute_stock_adjustment(db: Session, payload: dict[str, Any], user: User) -> dict[str, Any]:
    product_id = payload.get("product_id")
    location_id = payload.get("location_id")
    delta = int(payload.get("delta", 0))
    reason = payload.get("reason", "Penyesuaian stok disetujui")
    if not product_id or not location_id or delta == 0:
        raise AppError("VALIDATION_ERROR", "Payload adjustment wajib berisi product_id, location_id, dan delta != 0", status_code=422)

    inv, mv = apply_stock_change(
        db,
        product_id=product_id,
        location_id=location_id,
        qty_delta=delta,
        movement_type="adjustment",
        reference_type="approval",
        notes=reason,
        created_by=user.name,
    )
    log_audit(
        db,
        actor=user.name,
        actor_role=user.role,
        action=f"Menyetujui penyesuaian stok ({delta:+d}) karena: {reason}",
        entity_type="inventory",
        entity_id=inv.id,
        details={"delta": delta, "balance_after": inv.on_hand, "reason": reason},
    )
    return {"movement_id": mv.id, "balance_after": inv.on_hand, "status": inv.status}


def approve_or_modify_action(
    db: Session,
    pa: PendingAction,
    user: User,
    *,
    modified_payload: dict[str, Any] | None = None,
    note: str | None = None,
) -> tuple[PendingAction, dict[str, Any]]:
    if pa.status != ApprovalStatus.pending.value:
        raise AppError("CONFLICT", f"Approval sudah berstatus '{pa.status}'", status_code=409)
    now = now_wib()
    if ensure_wib(pa.expires_at) and ensure_wib(pa.expires_at) < now:
        pa.status = ApprovalStatus.expired.value
        db.commit()
        raise AppError("APPROVAL_EXPIRED", "Usulan approval sudah kedaluwarsa", status_code=409)

    effective_payload = dict(pa.payload)
    is_modified = modified_payload is not None
    if modified_payload is not None:
        effective_payload.update(modified_payload)
        # Recompute total deterministically on server if PO items were changed
        if pa.action_type == ActionType.purchase_order.value and "items" in effective_payload:
            recomputed_total = 0
            for it in effective_payload["items"]:
                prod = db.get(Product, it["product_id"])
                unit_price = int(it.get("unit_price") or (prod.unit_price if prod else 0))
                it["unit_price"] = unit_price
                recomputed_total += int(it["qty"]) * unit_price
            effective_payload["total"] = recomputed_total
        pa.modified_payload = effective_payload

    if pa.action_type == ActionType.purchase_order.value:
        result = _execute_purchase_order(db, effective_payload, user)
    elif pa.action_type == ActionType.stock_transfer.value:
        result = _execute_stock_transfer(db, effective_payload, user)
    elif pa.action_type == ActionType.stock_adjustment.value:
        result = _execute_stock_adjustment(db, effective_payload, user)
    elif pa.action_type == ActionType.invoice_release.value:
        result = {"released": True, "payload": effective_payload}
    else:
        raise AppError("VALIDATION_ERROR", f"Unsupported action_type: {pa.action_type}", status_code=422)

    pa.status = ApprovalStatus.modified.value if is_modified else ApprovalStatus.approved.value
    pa.decision_note = note
    pa.decided_by = user.id
    pa.decided_at = now
    pa.execution_result = result

    decision_label = "modified" if is_modified else "approved"
    _resume_agent_run_after_decision(
        db,
        pa,
        decision_label,
        f"Usulan '{pa.title}' telah {decision_label} oleh {user.name} dan dieksekusi.",
    )
    db.commit()
    db.refresh(pa)

    if pa.action_type == ActionType.purchase_order.value and result.get("po_id"):
        schedule_supplier_simulation(result["po_id"])

    return pa, result


def reject_action(
    db: Session,
    pa: PendingAction,
    user: User,
    reason: str,
) -> PendingAction:
    if pa.status != ApprovalStatus.pending.value:
        raise AppError("CONFLICT", f"Approval sudah berstatus '{pa.status}'", status_code=409)

    now = now_wib()
    pa.status = ApprovalStatus.rejected.value
    pa.decision_note = reason.strip()
    pa.decided_by = user.id
    pa.decided_at = now
    pa.execution_result = {"rejected": True, "reason": pa.decision_note}

    log_audit(
        db,
        actor=user.name,
        actor_role=user.role,
        action=f"Menolak usulan '{pa.title}': {pa.decision_note}",
        entity_type="pending_action",
        entity_id=pa.id,
        details={"reason": pa.decision_note, "action_type": pa.action_type},
    )

    _resume_agent_run_after_decision(
        db,
        pa,
        "rejected",
        f"Usulan '{pa.title}' ditolak oleh {user.name}. Alasan: {pa.decision_note}.",
    )
    db.commit()
    db.refresh(pa)
    return pa
