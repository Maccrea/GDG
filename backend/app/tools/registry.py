from datetime import timedelta
from typing import Any, Callable
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.exceptions import AppError
from app.models.inventory import Inventory, SalesDaily
from app.models.master import Branch, Location, Product, Supplier, SupplierProduct
from app.models.procurement import PurchaseOrder, PurchaseOrderItem, PurchaseRequisition, PurchaseRequisitionItem
from app.services.approval_svc import create_pending_action
from app.services.audit import log_audit
from app.services.forecast import compute_forecast_metrics, compute_order_qty, score_suppliers
from app.services.inventory_svc import apply_stock_change
from app.utils import new_uuid, now_wib, to_iso_wib


# --- Pydantic input schemas (Blueprint p.7-8) ---

class GetInventorySnapshotArgs(BaseModel):
    branch_id: str | None = None
    category: str | None = None
    status: str | None = None


class GetSalesHistoryArgs(BaseModel):
    product_id: str
    branch_id: str
    days: int = Field(default=28, ge=1, le=90)


class ForecastDemandArgs(BaseModel):
    product_id: str
    branch_id: str
    horizon_days: int = Field(default=14, ge=1, le=60)


class GetWarehouseStockArgs(BaseModel):
    product_id: str


class GetOpenOrdersArgs(BaseModel):
    product_id: str


class GetSupplierOptionsArgs(BaseModel):
    product_id: str
    desired_qty: int = Field(default=100, ge=1)


class PRItemArg(BaseModel):
    product_id: str
    location_id: str
    qty: int = Field(..., ge=1)


class CreatePurchaseRequisitionArgs(BaseModel):
    items: list[PRItemArg] = Field(..., min_length=1)
    reason: str = Field(..., min_length=3)
    run_id: str | None = None
    idempotency_key: str | None = None


class POItemArg(BaseModel):
    product_id: str
    qty: int = Field(..., ge=1)


class DraftPurchaseOrderArgs(BaseModel):
    pr_id: str | None = None
    supplier_id: str
    delivery_location_id: str | None = None
    items: list[POItemArg] = Field(..., min_length=1)
    reasoning: str = "Pengadaan otomatis berdasarkan analisis ROP dan forecast."
    evidence: list[dict[str, Any]] = []
    run_id: str | None = None
    idempotency_key: str | None = None


class ProposeStockTransferArgs(BaseModel):
    product_id: str
    from_location_id: str
    to_location_id: str
    qty: int = Field(..., ge=1)
    reasoning: str = "Transfer stok dari gudang ke cabang kritis."
    evidence: list[dict[str, Any]] = []
    run_id: str | None = None
    idempotency_key: str | None = None


class ProposeStockAdjustmentArgs(BaseModel):
    product_id: str
    location_id: str
    delta: int
    reason: str = Field(..., min_length=3)
    run_id: str | None = None
    idempotency_key: str | None = None


class ProposeShelfReplenishmentArgs(BaseModel):
    product_id: str
    branch_id: str
    qty: int = Field(..., ge=1)
    idempotency_key: str | None = None


class NotifyUserArgs(BaseModel):
    role: str = "ops_manager"
    message: str = Field(..., min_length=1)


# --- Tool implementations ---

def tool_get_inventory_snapshot(db: Session, args: GetInventorySnapshotArgs) -> dict[str, Any]:
    stmt = (
        select(Inventory, Product, Location, Branch)
        .join(Product, Inventory.product_id == Product.id)
        .join(Location, Inventory.location_id == Location.id)
        .outerjoin(Branch, Location.branch_id == Branch.id)
    )
    if args.branch_id:
        stmt = stmt.where(Location.branch_id == args.branch_id)
    if args.category:
        stmt = stmt.where(Product.category == args.category)
    if args.status:
        stmt = stmt.where(Inventory.status == args.status)

    rows = db.execute(stmt.order_by(Inventory.on_hand.asc())).all()
    items = [
        {
            "product_id": prod.id,
            "sku": prod.sku,
            "product_name": prod.name,
            "category": prod.category,
            "location_id": loc.id,
            "location_name": loc.name,
            "location_type": loc.type,
            "branch_id": loc.branch_id,
            "branch_name": br.name if br else "Gudang Pusat",
            "on_hand": inv.on_hand,
            "on_order": inv.on_order,
            "rop": inv.rop,
            "safety_stock": inv.safety_stock,
            "status": inv.status,
        }
        for inv, prod, loc, br in rows
    ]
    return {"count": len(items), "items": items[:120]}


def tool_get_sales_history(db: Session, args: GetSalesHistoryArgs) -> dict[str, Any]:
    cutoff = now_wib().date() - timedelta(days=args.days - 1)
    rows = db.execute(
        select(SalesDaily)
        .where(
            SalesDaily.product_id == args.product_id,
            SalesDaily.branch_id == args.branch_id,
            SalesDaily.sales_date >= cutoff,
        )
        .order_by(SalesDaily.sales_date.asc())
    ).scalars().all()
    return {
        "product_id": args.product_id,
        "branch_id": args.branch_id,
        "days": len(rows),
        "series": [{"date": r.sales_date.isoformat(), "qty": r.qty_sold, "was_stockout": r.was_stockout} for r in rows],
    }


def tool_forecast_demand(db: Session, args: ForecastDemandArgs) -> dict[str, Any]:
    prod = db.get(Product, args.product_id)
    if not prod:
        raise AppError("NOT_FOUND", "Produk tidak ditemukan", status_code=404)

    cutoff = now_wib().date() - timedelta(days=28)
    rows = db.execute(
        select(SalesDaily.qty_sold, SalesDaily.was_stockout)
        .where(
            SalesDaily.product_id == args.product_id,
            SalesDaily.branch_id == args.branch_id,
            SalesDaily.sales_date >= cutoff,
        )
        .order_by(SalesDaily.sales_date.asc())
    ).all()

    shelf_inv = db.execute(
        select(Inventory)
        .join(Location, Inventory.location_id == Location.id)
        .where(
            Inventory.product_id == args.product_id,
            Location.branch_id == args.branch_id,
            Location.type == "shelf",
        )
    ).scalar_one_or_none()
    on_hand = shelf_inv.on_hand if shelf_inv else 0
    on_order = shelf_inv.on_order if shelf_inv else 0

    sp = db.execute(
        select(SupplierProduct)
        .where(SupplierProduct.product_id == args.product_id)
        .order_by(SupplierProduct.is_preferred.desc(), SupplierProduct.unit_price.asc())
    ).scalars().first()
    lead_time = sp.lead_time_days if sp else 3
    moq = sp.moq if sp else prod.pack_size * 2

    metrics = compute_forecast_metrics(
        [(r[0], r[1]) for r in rows],
        lead_time_days=lead_time,
        review_days=prod.review_days,
        horizon_days=args.horizon_days,
        on_hand=on_hand,
    )
    recommended_qty = compute_order_qty(
        metrics.target_max,
        on_hand=on_hand,
        on_order=on_order,
        pack_size=prod.pack_size,
        moq=moq,
    )

    return {
        "product_id": prod.id,
        "product_name": prod.name,
        "branch_id": args.branch_id,
        "avg_daily": metrics.avg_daily,
        "sigma": metrics.sigma_daily,
        "safety_stock": metrics.safety_stock,
        "rop": metrics.rop,
        "target_max": metrics.target_max,
        "forecast": metrics.forecast_qty,
        "days_to_stockout": metrics.days_to_stockout,
        "on_hand": on_hand,
        "recommended_order_qty": recommended_qty,
    }


def tool_get_warehouse_stock(db: Session, args: GetWarehouseStockArgs) -> dict[str, Any]:
    row = db.execute(
        select(Inventory, Location)
        .join(Location, Inventory.location_id == Location.id)
        .where(Inventory.product_id == args.product_id, Location.type == "warehouse")
    ).first()
    if not row:
        return {"product_id": args.product_id, "location_id": None, "available": 0, "reserved": 0}
    inv, loc = row
    return {
        "product_id": args.product_id,
        "location_id": loc.id,
        "location_name": loc.name,
        "on_hand": inv.on_hand,
        "reserved": inv.reserved,
        "available": max(0, inv.on_hand - inv.reserved),
    }


def tool_get_open_orders(db: Session, args: GetOpenOrdersArgs) -> dict[str, Any]:
    rows = db.execute(
        select(PurchaseOrder, PurchaseOrderItem)
        .join(PurchaseOrderItem, PurchaseOrder.id == PurchaseOrderItem.po_id)
        .where(
            PurchaseOrderItem.product_id == args.product_id,
            PurchaseOrder.status.in_(["approved", "sent", "confirmed", "shipped", "partially_received"]),
        )
    ).all()
    total_on_order = sum(max(0, it.qty_ordered - it.qty_received) for _, it in rows)
    earliest_eta = min((po.eta for po, _ in rows if po.eta), default=None)
    return {
        "product_id": args.product_id,
        "on_order": total_on_order,
        "eta": to_iso_wib(earliest_eta),
        "open_po_count": len(rows),
    }


def tool_get_supplier_options(db: Session, args: GetSupplierOptionsArgs) -> dict[str, Any]:
    rows = db.execute(
        select(SupplierProduct, Supplier)
        .join(Supplier, SupplierProduct.supplier_id == Supplier.id)
        .where(SupplierProduct.product_id == args.product_id)
    ).all()
    candidates = [
        {
            "supplier_id": sup.id,
            "supplier_name": sup.name,
            "unit_price": sp.unit_price,
            "lead_time_days": sp.lead_time_days,
            "moq": sp.moq,
            "reliability": sup.reliability_score,
            "is_preferred": sp.is_preferred,
        }
        for sp, sup in rows
    ]
    return {"product_id": args.product_id, "suppliers": score_suppliers(candidates, desired_qty=args.desired_qty)}


def tool_create_purchase_requisition(db: Session, args: CreatePurchaseRequisitionArgs) -> dict[str, Any]:
    count = db.execute(select(func.count(PurchaseRequisition.id))).scalar_one()
    pr_number = f"PR-2026-{count + 1:03d}"
    pr = PurchaseRequisition(
        pr_number=pr_number,
        status="open",
        reason=args.reason,
        run_id=args.run_id,
        created_by="Agen Prima",
    )
    db.add(pr)
    db.flush()
    for it in args.items:
        db.add(
            PurchaseRequisitionItem(
                pr_id=pr.id,
                product_id=it.product_id,
                location_id=it.location_id,
                qty_requested=it.qty,
            )
        )
    log_audit(
        db,
        actor="Agen Prima",
        actor_role="agent",
        action=f"Membuat draft PR {pr_number} ({len(args.items)} produk)",
        entity_type="purchase_requisition",
        entity_id=pr.id,
        details={"pr_number": pr_number, "reason": args.reason},
        is_agent=True,
    )
    db.flush()
    return {"pr_id": pr.id, "pr_number": pr_number, "status": pr.status}


def tool_draft_purchase_order(db: Session, args: DraftPurchaseOrderArgs) -> dict[str, Any]:
    sup = db.get(Supplier, args.supplier_id)
    if not sup:
        raise AppError("NOT_FOUND", "Supplier tidak ditemukan", status_code=404)

    delivery_loc_id = args.delivery_location_id
    if not delivery_loc_id:
        wh = db.execute(select(Location).where(Location.type == "warehouse")).scalars().first()
        if not wh:
            raise AppError("NOT_FOUND", "Gudang pusat tidak ditemukan", status_code=404)
        delivery_loc_id = wh.id

    payload_items: list[dict[str, Any]] = []
    total = 0
    for it in args.items:
        prod = db.get(Product, it.product_id)
        if not prod:
            raise AppError("NOT_FOUND", f"Produk {it.product_id} tidak ditemukan", status_code=404)
        sp = db.execute(
            select(SupplierProduct).where(
                SupplierProduct.supplier_id == sup.id,
                SupplierProduct.product_id == prod.id,
            )
        ).scalar_one_or_none()
        unit_price = sp.unit_price if sp else prod.unit_price
        total += it.qty * unit_price
        payload_items.append(
            {
                "product_id": prod.id,
                "product_name": prod.name,
                "qty": it.qty,
                "unit_price": unit_price,
            }
        )

    idem = args.idempotency_key or f"po-{args.run_id or new_uuid()}-{sup.id}"
    pa = create_pending_action(
        db,
        idempotency_key=idem,
        action_type="purchase_order",
        risk="high",
        title=f"PO ke {sup.name}, {len(payload_items)} SKU",
        payload={
            "pr_id": args.pr_id,
            "supplier_id": sup.id,
            "supplier_name": sup.name,
            "delivery_location_id": delivery_loc_id,
            "items": payload_items,
            "total": total,
        },
        reasoning=args.reasoning,
        evidence=args.evidence,
        run_id=args.run_id,
    )
    log_audit(
        db,
        actor="Agen Prima",
        actor_role="agent",
        action=f"Mengajukan draft PO ke {sup.name} menunggu persetujuan",
        entity_type="pending_action",
        entity_id=pa.id,
        details={"total": total, "sku_count": len(payload_items)},
        is_agent=True,
    )
    return {"approval_id": pa.id, "total": total, "status": pa.status}


def tool_propose_stock_transfer(db: Session, args: ProposeStockTransferArgs) -> dict[str, Any]:
    prod = db.get(Product, args.product_id)
    from_loc = db.get(Location, args.from_location_id)
    to_loc = db.get(Location, args.to_location_id)
    if not prod or not from_loc or not to_loc:
        raise AppError("NOT_FOUND", "Produk atau lokasi transfer tidak ditemukan", status_code=404)

    idem = args.idempotency_key or f"tr-{args.run_id or new_uuid()}-{prod.id}-{to_loc.id}"
    pa = create_pending_action(
        db,
        idempotency_key=idem,
        action_type="stock_transfer",
        risk="medium",
        title=f"Transfer {prod.name} ({args.qty} unit) ke {to_loc.name}",
        payload={
            "product_id": prod.id,
            "from_location_id": from_loc.id,
            "to_location_id": to_loc.id,
            "qty": args.qty,
        },
        reasoning=args.reasoning,
        evidence=args.evidence,
        run_id=args.run_id,
    )
    log_audit(
        db,
        actor="Agen Wiro",
        actor_role="agent",
        action=f"Mengusulkan transfer {prod.name} ({args.qty} unit) ke {to_loc.name}",
        entity_type="pending_action",
        entity_id=pa.id,
        details={"qty": args.qty},
        is_agent=True,
    )
    return {"approval_id": pa.id, "status": pa.status}


def tool_propose_stock_adjustment(db: Session, args: ProposeStockAdjustmentArgs) -> dict[str, Any]:
    prod = db.get(Product, args.product_id)
    loc = db.get(Location, args.location_id)
    if not prod or not loc:
        raise AppError("NOT_FOUND", "Produk atau lokasi tidak ditemukan", status_code=404)

    idem = args.idempotency_key or f"adj-{args.run_id or new_uuid()}-{prod.id}-{loc.id}"
    pa = create_pending_action(
        db,
        idempotency_key=idem,
        action_type="stock_adjustment",
        risk="medium",
        title=f"Penyesuaian stok {prod.name} ({args.delta:+d}) di {loc.name}",
        payload={
            "product_id": prod.id,
            "location_id": loc.id,
            "delta": args.delta,
            "reason": args.reason,
        },
        reasoning=args.reason,
        evidence=[{"tool": "stock_reconciliation", "summary": args.reason}],
        run_id=args.run_id,
    )
    return {"approval_id": pa.id, "status": pa.status}


def tool_propose_shelf_replenishment(db: Session, args: ProposeShelfReplenishmentArgs) -> dict[str, Any]:
    backroom = db.execute(
        select(Location).where(Location.branch_id == args.branch_id, Location.type == "backroom")
    ).scalar_one_or_none()
    shelf = db.execute(
        select(Location).where(Location.branch_id == args.branch_id, Location.type == "shelf")
    ).scalar_one_or_none()
    if not backroom or not shelf:
        raise AppError("NOT_FOUND", "Lokasi backroom atau shelf cabang tidak ditemukan", status_code=404)

    back_inv = db.execute(
        select(Inventory).where(Inventory.product_id == args.product_id, Inventory.location_id == backroom.id)
    ).scalar_one_or_none()
    if not back_inv or back_inv.on_hand <= 0:
        return {"moved": 0, "message": "Stok backroom kosong"}

    move_qty = min(args.qty, back_inv.on_hand)
    apply_stock_change(
        db,
        product_id=args.product_id,
        location_id=backroom.id,
        qty_delta=-move_qty,
        movement_type="shelf_replenishment",
        reference_type="shelf_replenishment",
        notes="Pindah dari backroom ke rak penjualan",
        created_by="Agen Tari",
    )
    _inv, mv_in = apply_stock_change(
        db,
        product_id=args.product_id,
        location_id=shelf.id,
        qty_delta=move_qty,
        movement_type="shelf_replenishment",
        reference_type="shelf_replenishment",
        notes="Pengisian rak otomatis dari backroom",
        created_by="Agen Tari",
    )
    log_audit(
        db,
        actor="Agen Tari",
        actor_role="agent",
        action=f"Memindahkan {move_qty} unit dari {backroom.name} ke {shelf.name}",
        entity_type="stock_movement",
        entity_id=mv_in.id,
        details={"qty": move_qty, "branch_id": args.branch_id},
        is_agent=True,
    )
    return {"movement_id": mv_in.id, "moved_qty": move_qty}


def tool_notify_user(db: Session, args: NotifyUserArgs) -> dict[str, Any]:
    log_audit(
        db,
        actor="Agen AI",
        actor_role="agent",
        action=f"Notifikasi ke {args.role}: {args.message}",
        entity_type="notification",
        entity_id=new_uuid(),
        details={"role": args.role, "message": args.message},
        is_agent=True,
    )
    return {"ok": True, "role": args.role, "message": args.message}


TOOL_REGISTRY: dict[str, dict[str, Any]] = {
    "get_inventory_snapshot": {"schema": GetInventorySnapshotArgs, "fn": tool_get_inventory_snapshot, "kind": "read"},
    "get_sales_history": {"schema": GetSalesHistoryArgs, "fn": tool_get_sales_history, "kind": "read"},
    "forecast_demand": {"schema": ForecastDemandArgs, "fn": tool_forecast_demand, "kind": "read"},
    "get_warehouse_stock": {"schema": GetWarehouseStockArgs, "fn": tool_get_warehouse_stock, "kind": "read"},
    "get_open_orders": {"schema": GetOpenOrdersArgs, "fn": tool_get_open_orders, "kind": "read"},
    "get_supplier_options": {"schema": GetSupplierOptionsArgs, "fn": tool_get_supplier_options, "kind": "read"},
    "create_purchase_requisition": {"schema": CreatePurchaseRequisitionArgs, "fn": tool_create_purchase_requisition, "kind": "write_auto"},
    "draft_purchase_order": {"schema": DraftPurchaseOrderArgs, "fn": tool_draft_purchase_order, "kind": "write_approval"},
    "propose_stock_transfer": {"schema": ProposeStockTransferArgs, "fn": tool_propose_stock_transfer, "kind": "write_approval"},
    "propose_stock_adjustment": {"schema": ProposeStockAdjustmentArgs, "fn": tool_propose_stock_adjustment, "kind": "write_approval"},
    "propose_shelf_replenishment": {"schema": ProposeShelfReplenishmentArgs, "fn": tool_propose_shelf_replenishment, "kind": "write_auto"},
    "notify_user": {"schema": NotifyUserArgs, "fn": tool_notify_user, "kind": "write_auto"},
}


def execute_tool(db: Session, name: str, raw_args: dict[str, Any]) -> dict[str, Any]:
    spec = TOOL_REGISTRY.get(name)
    if not spec:
        raise AppError("TOOL_NOT_FOUND", f"Tool '{name}' tidak terdaftar", status_code=400)
    validated = spec["schema"](**raw_args)
    return spec["fn"](db, validated)
