import asyncio
import json
import os
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from app.config import get_settings
from app.database import SessionLocal
from app.exceptions import AppError
from app.models.procurement import PurchaseOrder, PurchaseOrderEvent
from app.security import sign_webhook_payload
from app.services.audit import log_audit
from app.utils import new_uuid, now_utc, to_iso_wib


def apply_supplier_status_update(
    db: Session,
    po_id: str,
    status: str,
    eta: str | None = None,
    *,
    actor_type: str = "supplier",
    actor_id: str = "supplier_simulator",
) -> PurchaseOrder:
    po = db.get(PurchaseOrder, po_id)
    if not po:
        raise AppError("NOT_FOUND", "Purchase Order tidak ditemukan", status_code=404)

    now = now_utc()
    po.status = status
    if eta:
        try:
            po.eta = datetime.fromisoformat(eta)
        except ValueError as exc:
            raise AppError("VALIDATION_ERROR", "Format eta tidak valid (gunakan ISO 8601)", status_code=422) from exc
    elif status == "confirmed" and po.eta is None:
        po.eta = now + timedelta(days=3)

    note = "Dikonfirmasi oleh supplier" if status == "confirmed" else "Barang dikirim oleh supplier"
    db.add(
        PurchaseOrderEvent(
            id=new_uuid(),
            po_id=po.id,
            status=status,
            actor_type=actor_type,
            note=note,
            created_at=now,
        )
    )

    log_audit(
        db,
        actor_type="supplier",
        actor_id=actor_id,
        actor_role="supplier",
        action=f"po_{status}",
        entity="purchase_order",
        entity_id=po.id,
        meta_json={"status": status, "eta": to_iso_wib(po.eta)},
    )
    return po


async def _run_supplier_lifecycle(po_id: str) -> None:
    settings = get_settings()
    delay = max(0.2, float(settings.supplier_sim_delay_seconds))

    await asyncio.sleep(delay)
    with SessionLocal() as db:
        po = db.get(PurchaseOrder, po_id)
        if not po or po.status != "sent":
            return
        sig = sign_webhook_payload(json.dumps({"po_id": po_id, "status": "confirmed"}).encode("utf-8"))
        apply_supplier_status_update(
            db,
            po_id,
            "confirmed",
            to_iso_wib(now_utc() + timedelta(days=2)),
            actor_id=f"sim:{sig[:8]}",
        )
        db.commit()

    await asyncio.sleep(delay)
    with SessionLocal() as db:
        po = db.get(PurchaseOrder, po_id)
        if not po or po.status != "confirmed":
            return
        sig = sign_webhook_payload(json.dumps({"po_id": po_id, "status": "shipped"}).encode("utf-8"))
        apply_supplier_status_update(
            db,
            po_id,
            "shipped",
            to_iso_wib(now_utc() + timedelta(days=1)),
            actor_id=f"sim:{sig[:8]}",
        )
        db.commit()


def schedule_supplier_simulation(po_id: str) -> None:
    if os.getenv("VERCEL"):
        return
    settings = get_settings()
    if not settings.enable_supplier_simulator:
        return
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(_run_supplier_lifecycle(po_id))
    except RuntimeError:
        pass
