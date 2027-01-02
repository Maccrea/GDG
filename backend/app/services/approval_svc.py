from datetime import timedelta
from typing import Any
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.config import get_settings
from app.enums import ActionType, ApprovalStatus, CompletionReason, RunStatus
from app.exceptions import AppError
from app.models.agent import AgentRun, FieldTask, PendingAction
from app.models.inventory import Inventory
from app.models.master import Location, Product, Supplier, User
from app.models.procurement import (
    PurchaseOrder,
    PurchaseOrderEvent,
    PurchaseOrderItem,
    PurchaseRequisition,
    Transfer,
    TransferItem,
)
from app.security import can_decide
from app.services.audit import log_audit
from app.services.inventory_svc import apply_stock_change
from app.services.sse_hub import record_and_emit_event
from app.services.supplier_sim import schedule_supplier_simulation
from app.services.task_svc import create_field_task, notify_role
from app.utils import ensure_utc, new_uuid, now_utc, to_iso_wib


def serialize_approval(pa: PendingAction) -> dict[str, Any]:
    return {
        "id": pa.id,
        "run_id": pa.run_id,
        "brief_item_id": pa.brief_item_id,
        "action_type": pa.action_type,
        "payload_json": pa.payload_json,
        "risk": pa.risk,
        "required_role": pa.required_role,
        "status": pa.status,
        "decided_by": pa.decided_by,
        "decision_note": pa.decision_note,
        "decided_at": to_iso_wib(pa.decided_at),
        "expires_at": to_iso_wib(pa.expires_at),
        "idempotency_key": pa.idempotency_key,
    }


def create_pending_action(
    db: Session,
    *,
    idempotency_key: str,
    action_type: str,
    payload_json: dict[str, Any],
    risk: str = "medium",
    run_id: str | None = None,
    brief_item_id: str | None = None,
    expires_in_hours: int | None = 24,
) -> PendingAction:
    existing = db.execute(
        select(PendingAction).where(PendingAction.idempotency_key == idempotency_key)
    ).scalar_one_or_none()
    if existing:
        return existing

    threshold = get_settings().approval_po_threshold
    required_role = "ops_manager"
    if action_type == ActionType.purchase_order.value:
        total = int(payload_json.get("total", 0))
        if total < threshold:
            required_role = "procurement_staff"
    elif action_type == ActionType.stock_transfer.value:
        required_role = "procurement_staff"

    pa = PendingAction(
        id=new_uuid(),
        run_id=run_id,
        brief_item_id=brief_item_id,
        action_type=action_type,
        payload_json=payload_json,
        risk=risk,
        required_role=required_role,
        status=ApprovalStatus.pending.value,
        expires_at=(
            now_utc() + timedelta(hours=expires_in_hours)
            if expires_in_hours is not None
            else None
        ),
        idempotency_key=idempotency_key,
    )
    db.add(pa)
    db.flush()
    return pa


def _mark_expired_if_needed(db: Session, pa: PendingAction) -> None:
    settings = get_settings()
    disable_flag = getattr(settings, "disable_approval_expiry", None)
    app_env = str(getattr(settings, "app_env", "") or "").lower()
    skip_expiry = (
        True if disable_flag is None else bool(disable_flag)
    ) or app_env in ("test", "testing", "dev", "development")

    expires_at = ensure_utc(pa.expires_at)
    if skip_expiry or expires_at is None or expires_at >= now_utc():
        return
    pa.status = ApprovalStatus.expired.value
    db.commit()
    raise AppError("APPROVAL_EXPIRED", "Usulan approval sudah kedaluwarsa", status_code=409)


def _execute_po(db: Session, pa: PendingAction, payload: dict[str, Any], user: User) -> dict[str, Any]:
    supplier_id = payload.get("supplier_id")
    delivery_location_id = payload.get("delivery_location_id")
    raw_items = payload.get("items") or []
    if not supplier_id or not delivery_location_id or not isinstance(raw_items, list) or not raw_items:
        raise AppError(
            "VALIDATION_ERROR",
            "Payload PO wajib memiliki supplier_id, delivery_location_id, dan items",
            status_code=422,
        )

    supplier = db.get(Supplier, supplier_id)
    location = db.get(Location, delivery_location_id)
    if not supplier or not location:
        raise AppError("NOT_FOUND", "Supplier atau lokasi pengiriman tidak ditemukan", status_code=404)

    now = now_utc()
    po_items: list[PurchaseOrderItem] = []
    total = 0
    for it in raw_items:
        if not isinstance(it, dict) or not it.get("product_id"):
            raise AppError("VALIDATION_ERROR", "Setiap item PO wajib memiliki product_id", status_code=422)
        prod = db.get(Product, it["product_id"])
        if not prod:
            raise AppError("NOT_FOUND", f"Produk {it['product_id']} tidak ditemukan", status_code=404)
        try:
            qty = int(it["qty"])
        except (KeyError, TypeError, ValueError) as exc:
            raise AppError("VALIDATION_ERROR", "Qty PO tidak valid", status_code=422) from exc
        if qty <= 0:
            raise AppError("VALIDATION_ERROR", "Qty PO harus > 0", status_code=422)
        raw_price = it.get("unit_price")
        unit_price = int(raw_price) if raw_price is not None else int(prod.cost_price)
        total += qty * unit_price
        po_items.append(PurchaseOrderItem(product_id=prod.id, qty=qty, unit_price=unit_price))

    po = PurchaseOrder(
        id=new_uuid(),
        pr_id=payload.get("pr_id"),
        supplier_id=supplier.id,
        delivery_location_id=location.id,
        status="sent",
        total=total,
        eta=now + timedelta(days=3),
        sent_at=now,
    )
    db.add(po)
    db.flush()

    for pi in po_items:
        pi.po_id = po.id
        db.add(pi)
        inv = db.execute(
            select(Inventory).where(Inventory.product_id == pi.product_id, Inventory.location_id == location.id)
        ).scalar_one_or_none()
        if inv:
            inv.on_order += pi.qty

    db.add(
        PurchaseOrderEvent(
            id=new_uuid(),
            po_id=po.id,
            status="sent",
            actor_type="user",
            note=f"Disetujui oleh {user.name} dan dikirim ke {supplier.name}",
            created_at=now,
        )
    )

    if payload.get("pr_id"):
        pr = db.get(PurchaseRequisition, payload["pr_id"])
        if pr:
            pr.status = "converted"

    task_id = None
    if pa.run_id:
        ft = create_field_task(
            db,
            run_id=pa.run_id,
            action_id=pa.id,
            assignee_role="warehouse_staff",
            branch_id=location.branch_id,
            task_type="receive_po",
            ref_type="purchase_order",
            ref_id=po.id,
            message=f"Tugas baru: terima barang PO {po.id[:8]} dari {supplier.name} di {location.name}.",
        )
        task_id = ft.id

    log_audit(
        db,
        actor_type="user",
        actor_id=user.id,
        actor_role=user.role,
        action="approve_purchase_order",
        entity="purchase_order",
        entity_id=po.id,
        meta_json={"total": total, "supplier_id": supplier.id, "task_id": task_id},
        run_id=pa.run_id,
    )
    return {"po_id": po.id, "status": po.status, "total": total, "task_id": task_id}


def _execute_transfer(db: Session, pa: PendingAction, payload: dict[str, Any], user: User) -> dict[str, Any]:
    from_loc_id = payload.get("from_location_id")
    to_loc_id = payload.get("to_location_id")
    raw_items = payload.get("items")
    if not raw_items and payload.get("product_id") and payload.get("qty"):
        raw_items = [{"product_id": payload["product_id"], "qty": int(payload["qty"])}]

    if not from_loc_id or not to_loc_id or not raw_items:
        raise AppError("VALIDATION_ERROR", "Payload transfer tidak lengkap", status_code=422)

    to_loc = db.get(Location, to_loc_id)
    if not db.get(Location, from_loc_id) or not to_loc:
        raise AppError("NOT_FOUND", "Lokasi asal atau tujuan transfer tidak ditemukan", status_code=404)

    for it in raw_items:
        if not isinstance(it, dict) or not it.get("product_id"):
            raise AppError("VALIDATION_ERROR", "Setiap item transfer wajib memiliki product_id", status_code=422)
        try:
            qty = int(it["qty"])
        except (KeyError, TypeError, ValueError) as exc:
            raise AppError("VALIDATION_ERROR", "Qty transfer tidak valid", status_code=422) from exc
        if qty <= 0:
            raise AppError("VALIDATION_ERROR", "Qty transfer harus > 0", status_code=422)
        inv = db.execute(
            select(Inventory).where(Inventory.product_id == it["product_id"], Inventory.location_id == from_loc_id)
        ).scalar_one_or_none()
        if not inv or inv.on_hand < qty:
            raise AppError("INSUFFICIENT_STOCK", "Stok lokasi asal tidak mencukupi untuk transfer", status_code=400)

    tr = Transfer(
        id=new_uuid(),
        from_location_id=from_loc_id,
        to_location_id=to_loc_id,
        status="approved",
        action_id=pa.id,
        created_at=now_utc(),
    )
    db.add(tr)
    db.flush()

    for it in raw_items:
        db.add(TransferItem(transfer_id=tr.id, product_id=it["product_id"], qty=int(it["qty"]), qty_received=0))

    task_id = None
    if pa.run_id:
        ft = create_field_task(
            db,
            run_id=pa.run_id,
            action_id=pa.id,
            assignee_role="warehouse_staff",
            branch_id=None,
            task_type="ship_transfer",
            ref_type="transfer",
            ref_id=tr.id,
            message=f"Tugas baru: kirim transfer {tr.id[:8]} menuju {to_loc.name}.",
        )
        task_id = ft.id

    log_audit(
        db,
        actor_type="user",
        actor_id=user.id,
        actor_role=user.role,
        action="approve_stock_transfer",
        entity="transfer",
        entity_id=tr.id,
        meta_json={"items_count": len(raw_items), "task_id": task_id},
        run_id=pa.run_id,
    )
    return {"transfer_id": tr.id, "status": tr.status, "task_id": task_id}


def _execute_adjustment(db: Session, pa: PendingAction, payload: dict[str, Any], user: User) -> dict[str, Any]:
    product_id = payload.get("product_id")
    location_id = payload.get("location_id")
    try:
        delta = int(payload.get("delta", 0))
    except (TypeError, ValueError) as exc:
        raise AppError("VALIDATION_ERROR", "Delta adjustment tidak valid", status_code=422) from exc
    reason = payload.get("reason", "Penyesuaian stok disetujui")
    if not product_id or not location_id or delta == 0:
        raise AppError(
            "VALIDATION_ERROR",
            "Payload adjustment wajib berisi product_id, location_id, dan delta != 0",
            status_code=422,
        )

    inv, mv = apply_stock_change(
        db,
        product_id=product_id,
        location_id=location_id,
        qty_delta=delta,
        movement_type="adjustment",
        ref_type="pending_action",
        ref_id=pa.id,
        actor_type="user",
        actor_id=user.id,
    )
    log_audit(
        db,
        actor_type="user",
        actor_id=user.id,
        actor_role=user.role,
        action="approve_stock_adjustment",
        entity="inventory",
        entity_id=location_id,
        meta_json={"product_id": product_id, "delta": delta, "new_on_hand": inv.on_hand, "reason": reason},
        run_id=pa.run_id,
    )
    return {"movement_id": mv.id, "new_on_hand": inv.on_hand, "status": inv.status}


def _sync_run_after_decision(db: Session, pa: PendingAction) -> None:
    if not pa.run_id:
        return
    run = db.get(AgentRun, pa.run_id)
    if not run:
        return

    pending_left = db.execute(
        select(func.count(PendingAction.id)).where(
            PendingAction.run_id == run.id,
            PendingAction.status == ApprovalStatus.pending.value,
        )
    ).scalar_one()

    open_tasks = db.execute(
        select(func.count(FieldTask.id)).where(
            FieldTask.run_id == run.id,
            FieldTask.status == "open",
        )
    ).scalar_one()

    if open_tasks > 0 and run.status in (
        RunStatus.waiting_approval.value,
        RunStatus.running.value,
        RunStatus.synthesizing.value,
    ):
        run.status = RunStatus.executing.value
        record_and_emit_event(
            db,
            run.id,
            "run.executing",
            {"open_tasks": open_tasks},
            division="manager",
            result_summary=f"Run beralih ke executing dengan {open_tasks} tugas lapangan.",
        )
    elif pending_left == 0 and open_tasks == 0 and run.status == RunStatus.waiting_approval.value:
        run.status = RunStatus.completed.value
        run.completion_reason = CompletionReason.all_done.value
        run.finished_at = now_utc()
        run.summary = "Seluruh usulan telah diputuskan tanpa tugas lapangan tersisa."
        record_and_emit_event(
            db,
            run.id,
            "run.completed",
            {"completion_reason": run.completion_reason, "summary": run.summary},
            division="manager",
            result_summary=run.summary,
        )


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

    _mark_expired_if_needed(db, pa)

    base_payload = pa.payload_json if isinstance(pa.payload_json, dict) else {}
    if not can_decide(user.role, pa.action_type, base_payload):
        raise AppError("FORBIDDEN", "Peran tidak berwenang", status_code=403)

    effective = dict(base_payload)
    is_modified = modified_payload is not None
    if modified_payload is not None:
        effective.update(modified_payload)
        if pa.action_type == ActionType.purchase_order.value and "items" in effective:
            items = effective["items"]
            if not isinstance(items, list) or not items:
                raise AppError("VALIDATION_ERROR", "Items PO tidak boleh kosong", status_code=422)
            recomputed = 0
            normalized_items: list[dict[str, Any]] = []
            for it in items:
                if not isinstance(it, dict) or not it.get("product_id"):
                    raise AppError("VALIDATION_ERROR", "Setiap item PO wajib memiliki product_id", status_code=422)
                prod = db.get(Product, it["product_id"])
                raw_price = it.get("unit_price")
                unit_price = int(raw_price) if raw_price is not None else int(prod.cost_price if prod else 0)
                try:
                    qty = int(it["qty"])
                except (KeyError, TypeError, ValueError) as exc:
                    raise AppError("VALIDATION_ERROR", "Qty PO tidak valid", status_code=422) from exc
                if qty <= 0:
                    raise AppError("VALIDATION_ERROR", "Qty PO harus > 0", status_code=422)
                updated_item = {**it, "unit_price": unit_price, "qty": qty}
                normalized_items.append(updated_item)
                recomputed += qty * unit_price
            effective["items"] = normalized_items
            effective["total"] = recomputed
        if not can_decide(user.role, pa.action_type, effective):
            raise AppError("FORBIDDEN", "Peran tidak berwenang", status_code=403)

    if pa.action_type == ActionType.purchase_order.value:
        result = _execute_po(db, pa, effective, user)
    elif pa.action_type == ActionType.stock_transfer.value:
        result = _execute_transfer(db, pa, effective, user)
    elif pa.action_type == ActionType.stock_adjustment.value:
        result = _execute_adjustment(db, pa, effective, user)
    elif pa.action_type == ActionType.invoice_release.value:
        result = {"released": True}
        log_audit(
            db,
            actor_type="user",
            actor_id=user.id,
            actor_role=user.role,
            action="approve_invoice_release",
            entity="pending_action",
            entity_id=pa.id,
            meta_json=effective,
            run_id=pa.run_id,
        )
    else:
        raise AppError("VALIDATION_ERROR", f"Unsupported action_type: {pa.action_type}", status_code=422)

    pa.payload_json = effective
    pa.status = ApprovalStatus.modified.value if is_modified else ApprovalStatus.approved.value
    pa.decided_by = user.id
    pa.decision_note = note
    pa.decided_at = now_utc()

    _sync_run_after_decision(db, pa)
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
    base_payload = pa.payload_json if isinstance(pa.payload_json, dict) else {}
    if not can_decide(user.role, pa.action_type, base_payload):
        raise AppError("FORBIDDEN", "Peran tidak berwenang", status_code=403)
    _mark_expired_if_needed(db, pa)

    pa.status = ApprovalStatus.rejected.value
    pa.decided_by = user.id
    pa.decision_note = reason.strip()
    pa.decided_at = now_utc()

    log_audit(
        db,
        actor_type="user",
        actor_id=user.id,
        actor_role=user.role,
        action="reject_action",
        entity="pending_action",
        entity_id=pa.id,
        meta_json={"reason": pa.decision_note, "action_type": pa.action_type},
        run_id=pa.run_id,
    )
    notify_role(db, "ops_manager", f"Usulan {pa.action_type} ditolak oleh {user.name}: {pa.decision_note}")
    _sync_run_after_decision(db, pa)
    db.commit()
    db.refresh(pa)
    return pa