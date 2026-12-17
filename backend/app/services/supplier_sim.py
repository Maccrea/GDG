import asyncio
import json
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from app.config import get_settings
from app.database import SessionLocal
from app.exceptions import AppError
from app.models.procurement import PurchaseOrder
from app.security import sign_webhook_payload
from app.services.audit import log_audit
from app.utils import now_wib, to_iso_wib


def apply_supplier_status_update(
    db: Session,
    po_id: str,
    status: str,
    eta: str | None = None,
    *,
    actor: str = "Supplier Simulator",
) -> PurchaseOrder:
    po = db.get(PurchaseOrder, po_id)
    if not po:
        raise AppError("NOT_FOUND", "Purchase Order tidak ditemukan", status_code=404)

    now = now_wib()
    po.status = status
    if eta:
        try:
            po.eta = datetime.fromisoformat(eta)
        except ValueError as exc:
            raise AppError("VALIDATION_ERROR", "Format eta tidak valid (gunakan ISO 8601)", status_code=422) from exc
    elif status == "confirmed" and po.eta is None:
        po.eta = now + timedelta(days=3)

    timeline = list(po.timeline or [])
    note = "Dikonfirmasi oleh supplier" if status == "confirmed" else "Barang dikirim oleh supplier"
    timeline.append({"status": status, "at": to_iso_wib(now), "note": note})
    po.timeline = timeline
    po.updated_at = now

    log_audit(
        db,
        actor=actor,
        actor_role="supplier",
        action=f"Memperbarui status {po.po_number} menjadi {status}",
        entity_type="purchase_order",
        entity_id=po.id,
        details={"po_number": po.po_number, "status": status, "eta": to_iso_wib(po.eta)},
        is_agent=False,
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
        body_bytes = json.dumps({"po_id": po_id, "status": "confirmed"}).encode("utf-8")
        _sig = sign_webhook_payload(body_bytes)
        apply_supplier_status_update(
            db,
            po_id,
            "confirmed",
            to_iso_wib(now_wib() + timedelta(days=2)),
            actor=f"Supplier Simulator (sig:{_sig[:8]})",
        )
        db.commit()

    await asyncio.sleep(delay)
    with SessionLocal() as db:
        po = db.get(PurchaseOrder, po_id)
        if not po or po.status != "confirmed":
            return
        body_bytes = json.dumps({"po_id": po_id, "status": "shipped"}).encode("utf-8")
        _sig = sign_webhook_payload(body_bytes)
        apply_supplier_status_update(
            db,
            po_id,
            "shipped",
            to_iso_wib(now_wib() + timedelta(days=1)),
            actor=f"Supplier Simulator (sig:{_sig[:8]})",
        )
        db.commit()


def schedule_supplier_simulation(po_id: str) -> None:
    settings = get_settings()
    if not settings.enable_supplier_simulator:
        return
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(_run_supplier_lifecycle(po_id))
    except RuntimeError:
        # Outside an async event loop (e.g. synchronous script); skip async background sim
        pass
