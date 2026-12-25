from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.config import get_settings
from app.database import Base, engine, get_db
from app.exceptions import AppError
from app.models.inventory import Inventory
from app.models.ops import AuditLog, TelegramLog
from app.models.master import User
from app.models.procurement import PurchaseOrder, PurchaseOrderEvent, Transfer
from app.schemas.agent import SimulateIn
from app.security import require_role
from app.services.approval_svc import create_pending_action
from app.services.audit import log_audit
from app.services.inventory_svc import apply_stock_change
from app.services.telegram_svc import get_or_create_telegram_settings, resend_telegram_log, send_telegram_message
from app.utils import new_uuid, now_utc, paginate_meta, to_iso_wib

router = APIRouter(tags=["Audit, Telegram & Demo Tools"])


class TelegramSettingsIn(BaseModel):
    chat_id: str
    is_enabled: bool


@router.get("/audit-logs")
def list_audit_logs(
    actor: str | None = Query(default=None),
    entity: str | None = Query(default=None),
    run_id: str | None = Query(default=None),
    date_from: str | None = Query(default=None, alias="from"),
    date_to: str | None = Query(default=None, alias="to"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager", "inventory_staff", "procurement_staff")),
):
    stmt = select(AuditLog)
    if actor:
        stmt = stmt.where((AuditLog.actor_id.ilike(f"%{actor.strip()}%")) | (AuditLog.actor_role.ilike(f"%{actor.strip()}%")))
    if entity:
        stmt = stmt.where(AuditLog.entity == entity)
    if run_id:
        stmt = stmt.where(AuditLog.run_id == run_id)
    if date_from:
        try:
            stmt = stmt.where(AuditLog.created_at >= datetime.fromisoformat(date_from))
        except ValueError as exc:
            raise AppError("VALIDATION_ERROR", "Format tanggal 'from' tidak valid", status_code=422) from exc
    if date_to:
        try:
            stmt = stmt.where(AuditLog.created_at <= datetime.fromisoformat(date_to))
        except ValueError as exc:
            raise AppError("VALIDATION_ERROR", "Format tanggal 'to' tidak valid", status_code=422) from exc

    rows = db.execute(stmt.order_by(AuditLog.created_at.desc())).scalars().all()
    total = len(rows)
    sliced = rows[(page - 1) * limit : page * limit]
    return {
        "data": [
            {
                "id": a.id,
                "run_id": a.run_id,
                "snapshot_id": a.snapshot_id,
                "actor_type": a.actor_type,
                "actor_id": a.actor_id,
                "actor_role": a.actor_role,
                "action": a.action,
                "entity": a.entity,
                "entity_id": a.entity_id,
                "meta_json": a.meta_json,
                "created_at": to_iso_wib(a.created_at),
            }
            for a in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


# --- Telegram ---

@router.get("/telegram/logs")
def list_telegram_logs(
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager", "procurement_staff")),
):
    rows = db.execute(select(TelegramLog).order_by(TelegramLog.attempts.desc())).scalars().all()
    return {
        "data": [
            {
                "id": l.id,
                "run_id": l.run_id,
                "kind": l.kind,
                "message": l.message,
                "status": l.status,
                "attempts": l.attempts,
                "error": l.error,
                "sent_at": to_iso_wib(l.sent_at),
            }
            for l in rows
        ]
    }


@router.post("/telegram/logs/{log_id}/resend")
def resend_telegram(
    log_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager")),
):
    log = resend_telegram_log(db, log_id)
    db.commit()
    return {"id": log.id, "status": log.status, "attempts": log.attempts, "error": log.error}


@router.get("/telegram/settings")
def get_telegram_settings(
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager")),
):
    cfg = get_or_create_telegram_settings(db)
    settings = get_settings()
    db.commit()
    return {
        "chat_id": cfg.chat_id,
        "is_enabled": cfg.is_enabled,
        "bot_token_configured": bool(settings.telegram_bot_token.strip()),
    }


@router.put("/telegram/settings")
def update_telegram_settings(
    body: TelegramSettingsIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    cfg = get_or_create_telegram_settings(db)
    cfg.chat_id = body.chat_id.strip()
    cfg.is_enabled = body.is_enabled
    cfg.updated_by = current_user.id
    db.commit()
    return {"chat_id": cfg.chat_id, "is_enabled": cfg.is_enabled}


@router.post("/telegram/test")
def test_telegram(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    log = send_telegram_message(
        db,
        kind="task_notice",
        message=f"[JagaRak Uji Koneksi] Pesan uji dikirim oleh {current_user.name}.",
    )
    db.commit()
    return {"id": log.id, "status": log.status, "error": log.error}


# --- Demo Tools ---

@router.post("/dev/simulate")
def simulate_scenario(
    body: SimulateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    now = now_utc()
    scenario = body.scenario

    if scenario == "demand_spike":
        affected = []
        for pid, loc_id, new_oh in [("p-001", "loc-B-shelf", 0), ("p-003", "loc-D-shelf", 6)]:
            inv = db.get(Inventory, (pid, loc_id))
            if inv and inv.on_hand > new_oh:
                apply_stock_change(
                    db, pid, loc_id, -(inv.on_hand - new_oh), "sale",
                    ref_type="simulator", actor_type="system", actor_id="simulator",
                )
                affected.append({"product_id": pid, "location_id": loc_id, "new_on_hand": new_oh})
        log_audit(db, actor_type="user", actor_id=current_user.id, actor_role=current_user.role, action="simulate_demand_spike", entity="simulator", entity_id=new_uuid(), meta_json={"affected": affected})
        db.commit()
        return {"scenario": scenario, "affected": affected}

    if scenario == "supplier_delay":
        po = db.execute(select(PurchaseOrder).where(PurchaseOrder.status.in_(["sent", "confirmed", "shipped"]))).scalars().first()
        if not po:
            raise AppError("NOT_FOUND", "Tidak ada PO aktif", status_code=404)
        po.eta = (po.eta or now) + timedelta(days=3)
        db.add(PurchaseOrderEvent(id=new_uuid(), po_id=po.id, status=po.status, actor_type="supplier", note="Simulasi keterlambatan +3 hari", created_at=now))
        db.commit()
        return {"scenario": scenario, "po_id": po.id, "new_eta": to_iso_wib(po.eta)}

    # short_delivery
    po = db.execute(select(PurchaseOrder).where(PurchaseOrder.status.in_(["shipped", "confirmed", "sent"]))).scalars().first()
    if not po or not po.items:
        raise AppError("NOT_FOUND", "Tidak ada PO aktif untuk simulasi", status_code=404)
    it = po.items[0]
    short_qty = max(1, it.qty // 4)
    pa = create_pending_action(
        db,
        idempotency_key=f"sim-short-{po.id}-{now.timestamp()}",
        action_type="stock_adjustment",
        risk="high",
        payload_json={"product_id": it.product_id, "location_id": po.delivery_location_id, "delta": -short_qty, "reason": f"Simulasi short_delivery PO {po.id}"},
    )
    db.commit()
    return {"scenario": scenario, "approval_id": pa.id, "short_qty": short_qty}


@router.post("/dev/simulate/reset")
def reset_seed_data(
    db: Session = Depends(get_db),
    _: User = Depends(require_role("ops_manager")),
):
    from scripts.seed_data import seed_database
    db.close()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with Session(engine) as fresh:
        result = seed_database(fresh)
    return {"reset": True, **result}


@router.post("/dev/fast-forward")
def fast_forward_demo(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("ops_manager")),
):
    if not get_settings().demo_mode:
        raise AppError("FORBIDDEN", "Fast-forward hanya aktif jika DEMO_MODE=true", status_code=403)
    now = now_utc()
    po_updated = 0
    for po in db.execute(select(PurchaseOrder).where(PurchaseOrder.status.in_(["sent", "confirmed"]))).scalars().all():
        po.status = "shipped"
        db.add(PurchaseOrderEvent(id=new_uuid(), po_id=po.id, status="shipped", actor_type="system", note="Fast-forward demo", created_at=now))
        po_updated += 1
    tr_updated = 0
    for tr in db.execute(select(Transfer).where(Transfer.status == "approved")).scalars().all():
        tr.status = "in_transit"
        tr_updated += 1
    log_audit(db, actor_type="user", actor_id=current_user.id, actor_role=current_user.role, action="fast_forward", entity="demo", entity_id="demo", meta_json={"po_updated": po_updated, "tr_updated": tr_updated})
    db.commit()
    return {"po_shipped": po_updated, "transfers_in_transit": tr_updated}
