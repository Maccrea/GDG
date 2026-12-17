from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.database import get_db
from app.exceptions import AppError
from app.models.agent import AuditLog
from app.models.inventory import Inventory
from app.models.master import Branch, Location, Product, User
from app.models.procurement import PurchaseOrder
from app.schemas.agent import SimulateIn
from app.security import get_current_user
from app.services.approval_svc import create_pending_action
from app.services.audit import log_audit
from app.services.inventory_svc import apply_stock_change
from app.utils import new_uuid, now_wib, paginate_meta, to_iso_wib

router = APIRouter(tags=["Audit & Demo Simulator"])


@router.get("/audit-logs")
def list_audit_logs(
    actor: str | None = Query(default=None),
    entity: str | None = Query(default=None),
    date_from: str | None = Query(default=None, alias="from"),
    date_to: str | None = Query(default=None, alias="to"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(AuditLog)
    if actor:
        stmt = stmt.where(AuditLog.actor.ilike(f"%{actor.strip()}%"))
    if entity:
        stmt = stmt.where(AuditLog.entity_type == entity)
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
                "actor": a.actor,
                "actor_role": a.actor_role,
                "action": a.action,
                "entity_type": a.entity_type,
                "entity_id": a.entity_id,
                "details": a.details,
                "is_agent": a.is_agent,
                "created_at": to_iso_wib(a.created_at),
            }
            for a in sliced
        ],
        "meta": paginate_meta(page, limit, total),
    }


@router.post("/dev/simulate")
def simulate_scenario(
    body: SimulateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scenario = body.scenario
    now = now_wib()

    if scenario == "demand_spike":
        # Set Cabang B Mie Goreng to stockout (0) and Cabang D Susu UHT to critical
        loc_b = db.execute(select(Location).where(Location.code == "BR-B-SHELF")).scalar_one_or_none()
        loc_d = db.execute(select(Location).where(Location.code == "BR-D-SHELF")).scalar_one_or_none()
        mie = db.execute(select(Product).where(Product.sku == "SKU-001")).scalar_one_or_none()
        susu = db.execute(select(Product).where(Product.sku == "SKU-003")).scalar_one_or_none()

        affected = []
        if loc_b and mie:
            inv_b = db.execute(
                select(Inventory).where(Inventory.product_id == mie.id, Inventory.location_id == loc_b.id)
            ).scalar_one_or_none()
            if inv_b and inv_b.on_hand > 0:
                apply_stock_change(
                    db,
                    product_id=mie.id,
                    location_id=loc_b.id,
                    qty_delta=-inv_b.on_hand,
                    movement_type="sale",
                    reference_type="simulator",
                    notes="Simulasi lonjakan permintaan: stok Mie Goreng Cabang B habis",
                    created_by="Simulator",
                )
                affected.append({"product": mie.name, "location": loc_b.name, "new_on_hand": 0})
        if loc_d and susu:
            inv_d = db.execute(
                select(Inventory).where(Inventory.product_id == susu.id, Inventory.location_id == loc_d.id)
            ).scalar_one_or_none()
            if inv_d and inv_d.on_hand > 6:
                apply_stock_change(
                    db,
                    product_id=susu.id,
                    location_id=loc_d.id,
                    qty_delta=-(inv_d.on_hand - 6),
                    movement_type="sale",
                    reference_type="simulator",
                    notes="Simulasi lonjakan permintaan: Susu UHT Cabang D turun ke kritis",
                    created_by="Simulator",
                )
                affected.append({"product": susu.name, "location": loc_d.name, "new_on_hand": 6})

        log_audit(
            db,
            actor=current_user.name,
            actor_role=current_user.role,
            action="Menjalankan simulasi lonjakan permintaan (demand_spike)",
            entity_type="simulator",
            entity_id=new_uuid(),
            details={"scenario": scenario, "affected": affected},
        )
        db.commit()
        return {"scenario": scenario, "message": "Lonjakan permintaan diterapkan", "affected": affected}

    if scenario == "supplier_delay":
        open_po = db.execute(
            select(PurchaseOrder)
            .where(PurchaseOrder.status.in_(["sent", "confirmed", "shipped"]))
            .order_by(PurchaseOrder.created_at.desc())
        ).scalars().first()
        if not open_po:
            raise AppError("NOT_FOUND", "Tidak ada PO berjalan untuk disimulasikan keterlambatan", status_code=404)

        old_eta = open_po.eta or now
        open_po.eta = old_eta + timedelta(days=3)
        timeline = list(open_po.timeline or [])
        timeline.append(
            {
                "status": open_po.status,
                "at": to_iso_wib(now),
                "note": "Supplier melaporkan keterlambatan pengiriman (+3 hari)",
            }
        )
        open_po.timeline = timeline

        log_audit(
            db,
            actor="Simulator",
            actor_role="supplier",
            action=f"Simulasi keterlambatan supplier pada {open_po.po_number} (+3 hari)",
            entity_type="purchase_order",
            entity_id=open_po.id,
            details={"po_number": open_po.po_number, "new_eta": to_iso_wib(open_po.eta)},
        )
        db.commit()
        return {
            "scenario": scenario,
            "message": f"{open_po.po_number} ditunda +3 hari",
            "po_id": open_po.id,
            "new_eta": to_iso_wib(open_po.eta),
        }

    # short_delivery
    open_po = db.execute(
        select(PurchaseOrder)
        .where(PurchaseOrder.status.in_(["shipped", "confirmed", "sent"]))
        .order_by(PurchaseOrder.created_at.desc())
    ).scalars().first()
    if not open_po or not open_po.items:
        raise AppError("NOT_FOUND", "Tidak ada PO aktif untuk simulasi short_delivery", status_code=404)

    first_item = open_po.items[0]
    prod = db.get(Product, first_item.product_id)
    short_qty = max(1, first_item.qty_ordered // 4)
    pa = create_pending_action(
        db,
        idempotency_key=f"sim-short-{open_po.id}-{now.timestamp()}",
        action_type="stock_adjustment",
        risk="high",
        title=f"Simulasi kiriman kurang pada {open_po.po_number} ({prod.name if prod else ''})",
        payload={
            "product_id": first_item.product_id,
            "location_id": open_po.delivery_location_id,
            "delta": -short_qty,
            "reason": f"Simulasi short_delivery: kurang {short_qty} unit dari {open_po.po_number}",
        },
        reasoning="Kiriman dari supplier lebih sedikit dari jumlah pesanan pada PO. Perlu approval adjustment.",
        evidence=[{"tool": "goods_receipt_reconciliation", "summary": f"Selisih -{short_qty} unit"}],
    )
    log_audit(
        db,
        actor="Simulator",
        actor_role="system",
        action=f"Simulasi short_delivery pada {open_po.po_number} (-{short_qty} unit)",
        entity_type="pending_action",
        entity_id=pa.id,
        details={"po_number": open_po.po_number, "short_qty": short_qty},
    )
    db.commit()
    return {
        "scenario": scenario,
        "message": f"Simulasi kiriman kurang dibuat sebagai approval {pa.id}",
        "approval_id": pa.id,
    }
