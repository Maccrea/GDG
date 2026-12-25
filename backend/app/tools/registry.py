from datetime import timedelta
from typing import Any
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.exceptions import AppError
from app.models.agent import SnapshotInventory
from app.models.inventory import Inventory, SalesDaily
from app.models.master import Branch, Category, Location, Product, Supplier, SupplierProduct
from app.models.procurement import PurchaseOrder, PurchaseOrderItem, PurchaseRequisition
from app.services.approval_svc import create_pending_action
from app.services.audit import log_audit
from app.services.forecast import compute_forecast_metrics, compute_order_qty, score_suppliers
from app.services.inventory_svc import apply_stock_change
from app.utils import new_uuid, now_utc, to_iso_wib


# --- Tool locking definitions per Specification v2 Section 5.1 ---
AGENT_DEFINITIONS: list[dict[str, Any]] = [
    {
        "id": "ino",
        "name": "Ino",
        "division": "inventory",
        "role_title": "Inventory Agent",
        "allowed_tools": ["get_inventory_snapshot", "forecast_demand", "propose_stock_adjustment"],
        "forbidden": "Tidak boleh menyetujui PO atau mengubah harga",
    },
    {
        "id": "wiro",
        "name": "Wiro",
        "division": "warehouse",
        "role_title": "Warehouse Agent",
        "allowed_tools": ["get_warehouse_stock", "propose_stock_transfer"],
        "forbidden": "Tidak boleh mengubah forecast atau menyetujui PO",
    },
    {
        "id": "prima",
        "name": "Prima",
        "division": "procurement",
        "role_title": "Procurement Agent",
        "allowed_tools": [
            "get_supplier_options",
            "get_open_orders",
            "create_purchase_requisition",
            "draft_purchase_order",
        ],
        "forbidden": "Tidak boleh mengubah stok atau mengirim PO langsung",
    },
    {
        "id": "tari",
        "name": "Tari",
        "division": "store",
        "role_title": "Store Ops Agent",
        "allowed_tools": ["get_sales_history", "propose_shelf_replenishment"],
        "forbidden": "Tidak boleh mengubah stok inti",
    },
    {
        "id": "manager",
        "name": "AI Manager",
        "division": "manager",
        "role_title": "Manager Orchestrator",
        "allowed_tools": ["notify_user"],
        "forbidden": "Tidak boleh auto-approve atau menulis stok",
    },
]

ALLOWED_TOOLS_BY_DIVISION: dict[str, set[str]] = {
    a["division"]: set(a["allowed_tools"]) for a in AGENT_DEFINITIONS
}


# --- Pydantic argument schemas ---

class GetInventorySnapshotArgs(BaseModel):
    snapshot_id: str | None = None
    branch_id: str | None = None
    status: str | None = None


class GetSalesHistoryArgs(BaseModel):
    product_id: str
    branch_id: str
    days: int = Field(default=28, ge=1, le=90)


class ForecastDemandArgs(BaseModel):
    product_id: str
    branch_id: str
    snapshot_id: str | None = None
    horizon_days: int = Field(default=14, ge=1, le=60)


class GetWarehouseStockArgs(BaseModel):
    product_id: str
    snapshot_id: str | None = None


class GetOpenOrdersArgs(BaseModel):
    product_id: str


class GetSupplierOptionsArgs(BaseModel):
    product_id: str
    desired_qty: int = Field(default=100, ge=1)


class CreatePurchaseRequisitionArgs(BaseModel):
    reason: str = Field(..., min_length=3)
    run_id: str | None = None


class POItemArg(BaseModel):
    product_id: str
    qty: int = Field(..., ge=1)


class DraftPurchaseOrderArgs(BaseModel):
    pr_id: str | None = None
    supplier_id: str
    delivery_location_id: str = "loc-wh"
    items: list[POItemArg] = Field(..., min_length=1)
    run_id: str | None = None
    brief_item_id: str | None = None
    idempotency_key: str | None = None


class ProposeStockTransferArgs(BaseModel):
    product_id: str
    from_location_id: str
    to_location_id: str
    qty: int = Field(..., ge=1)
    run_id: str | None = None
    brief_item_id: str | None = None
    idempotency_key: str | None = None


class ProposeStockAdjustmentArgs(BaseModel):
    product_id: str
    location_id: str
    delta: int
    reason: str = Field(..., min_length=3)
    run_id: str | None = None
    brief_item_id: str | None = None
    idempotency_key: str | None = None


class ProposeShelfReplenishmentArgs(BaseModel):
    product_id: str
    branch_id: str
    qty: int = Field(..., ge=1)


class NotifyUserArgs(BaseModel):
    role: str = "ops_manager"
    message: str = Field(..., min_length=1)


# --- Tool Implementations (v2 33-table schema + snapshot isolation) ---

def tool_get_inventory_snapshot(db: Session, args: GetInventorySnapshotArgs) -> dict[str, Any]:
    if args.snapshot_id:
        stmt = (
            select(SnapshotInventory, Inventory, Product, Location, Branch)
            .join(Inventory, (SnapshotInventory.product_id == Inventory.product_id) & (SnapshotInventory.location_id == Inventory.location_id))
            .join(Product, SnapshotInventory.product_id == Product.id)
            .join(Location, SnapshotInventory.location_id == Location.id)
            .outerjoin(Branch, Location.branch_id == Branch.id)
            .where(SnapshotInventory.snapshot_id == args.snapshot_id)
        )
        if args.branch_id:
            stmt = stmt.where(Location.branch_id == args.branch_id)
        if args.status:
            stmt = stmt.where(Inventory.status == args.status)
        rows = db.execute(stmt).all()
        items = [
            {
                "product_id": prod.id,
                "sku": prod.sku,
                "product_name": prod.name,
                "category_id": prod.category_id,
                "location_id": loc.id,
                "location_name": loc.name,
                "location_type": loc.type,
                "branch_id": loc.branch_id,
                "branch_name": br.name if br else "Gudang Pusat",
                "on_hand": snap.on_hand,
                "on_order": snap.on_order,
                "rop": inv.rop,
                "safety_stock": inv.safety_stock,
                "status": inv.status,
            }
            for snap, inv, prod, loc, br in rows
        ]
    else:
        stmt = (
            select(Inventory, Product, Location, Branch)
            .join(Product, Inventory.product_id == Product.id)
            .join(Location, Inventory.location_id == Location.id)
            .outerjoin(Branch, Location.branch_id == Branch.id)
        )
        if args.branch_id:
            stmt = stmt.where(Location.branch_id == args.branch_id)
        if args.status:
            stmt = stmt.where(Inventory.status == args.status)
        rows = db.execute(stmt).all()
        items = [
            {
                "product_id": prod.id,
                "sku": prod.sku,
                "product_name": prod.name,
                "category_id": prod.category_id,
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
    return {"count": len(items), "items": items}


def tool_get_sales_history(db: Session, args: GetSalesHistoryArgs) -> dict[str, Any]:
    cutoff = now_utc().date() - timedelta(days=args.days - 1)
    rows = db.execute(
        select(SalesDaily)
        .where(
            SalesDaily.product_id == args.product_id,
            SalesDaily.branch_id == args.branch_id,
            SalesDaily.date >= cutoff,
        )
        .order_by(SalesDaily.date.asc())
    ).scalars().all()
    return {
        "product_id": args.product_id,
        "branch_id": args.branch_id,
        "days": len(rows),
        "series": [{"date": r.date.isoformat(), "qty": r.qty} for r in rows],
    }


def tool_forecast_demand(db: Session, args: ForecastDemandArgs) -> dict[str, Any]:
    prod = db.get(Product, args.product_id)
    if not prod:
        raise AppError("NOT_FOUND", "Produk tidak ditemukan", status_code=404)
    cat = db.get(Category, prod.category_id)
    lt = cat.default_lead_time_days if cat else 3
    sl = cat.service_level if cat else 95
    pack = cat.pack_size if cat else 12
    moq = cat.moq if cat else 24

    cutoff = now_utc().date() - timedelta(days=28)
    s_rows = db.execute(
        select(SalesDaily.qty)
        .where(SalesDaily.product_id == args.product_id, SalesDaily.branch_id == args.branch_id, SalesDaily.date >= cutoff)
        .order_by(SalesDaily.date.asc())
    ).all()

    shelf_loc = db.execute(
        select(Location).where(Location.branch_id == args.branch_id, Location.type == "shelf")
    ).scalar_one_or_none()
    on_hand = 0
    on_order = 0
    if shelf_loc:
        if args.snapshot_id:
            s_inv = db.get(SnapshotInventory, (args.snapshot_id, args.product_id, shelf_loc.id))
            if s_inv:
                on_hand, on_order = s_inv.on_hand, s_inv.on_order
        else:
            inv = db.get(Inventory, (args.product_id, shelf_loc.id))
            if inv:
                on_hand, on_order = inv.on_hand, inv.on_order

    metrics = compute_forecast_metrics(
        [(int(r[0]), False) for r in s_rows],
        lead_time_days=lt,
        service_level=sl,
        horizon_days=args.horizon_days,
        on_hand=on_hand,
    )
    order_qty = compute_order_qty(metrics.target_max, on_hand, on_order, pack_size=pack, moq=moq)
    return {
        "product_id": prod.id,
        "product_name": prod.name,
        "branch_id": args.branch_id,
        "category_id": prod.category_id,
        "avg_daily": metrics.avg_daily,
        "sigma": metrics.sigma_daily,
        "service_level": sl,
        "safety_stock": metrics.safety_stock,
        "rop": metrics.rop,
        "target_max": metrics.target_max,
        "forecast": metrics.forecast_qty,
        "days_to_stockout": metrics.days_to_stockout,
        "on_hand": on_hand,
        "recommended_order_qty": order_qty,
    }


def tool_get_warehouse_stock(db: Session, args: GetWarehouseStockArgs) -> dict[str, Any]:
    wh = db.execute(select(Location).where(Location.type == "warehouse")).scalars().first()
    if not wh:
        return {"product_id": args.product_id, "location_id": None, "available": 0}
    if args.snapshot_id:
        s_inv = db.get(SnapshotInventory, (args.snapshot_id, args.product_id, wh.id))
        avail = s_inv.on_hand if s_inv else 0
    else:
        inv = db.get(Inventory, (args.product_id, wh.id))
        avail = inv.on_hand if inv else 0
    return {"product_id": args.product_id, "location_id": wh.id, "available": avail}


def tool_get_open_orders(db: Session, args: GetOpenOrdersArgs) -> dict[str, Any]:
    rows = db.execute(
        select(PurchaseOrder, PurchaseOrderItem)
        .join(PurchaseOrderItem, PurchaseOrder.id == PurchaseOrderItem.po_id)
        .where(
            PurchaseOrderItem.product_id == args.product_id,
            PurchaseOrder.status.in_(["approved", "sent", "confirmed", "shipped", "partially_received"]),
        )
    ).all()
    total_qty = sum(it.qty for _, it in rows)
    earliest_eta = min((po.eta for po, _ in rows if po.eta), default=None)
    return {"product_id": args.product_id, "on_order": total_qty, "eta": to_iso_wib(earliest_eta), "open_po_count": len(rows)}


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
            "unit_price": int(sp.unit_price),
            "lead_time_days": sp.lead_time_days,
            "moq": sp.moq,
            "reliability": float(sp.reliability),
        }
        for sp, sup in rows
    ]
    return {"product_id": args.product_id, "suppliers": score_suppliers(candidates, desired_qty=args.desired_qty)}


def tool_create_purchase_requisition(db: Session, args: CreatePurchaseRequisitionArgs) -> dict[str, Any]:
    pr = PurchaseRequisition(id=new_uuid(), run_id=args.run_id, status="open", reason=args.reason, created_at=now_utc())
    db.add(pr)
    db.flush()
    log_audit(
        db,
        actor_type="agent",
        actor_id="prima",
        actor_role="procurement",
        action="create_pr",
        entity="purchase_requisition",
        entity_id=pr.id,
        meta_json={"reason": args.reason},
        run_id=args.run_id,
    )
    return {"pr_id": pr.id, "status": pr.status}


def tool_draft_purchase_order(db: Session, args: DraftPurchaseOrderArgs) -> dict[str, Any]:
    sup = db.get(Supplier, args.supplier_id)
    if not sup:
        raise AppError("NOT_FOUND", "Supplier tidak ditemukan", status_code=404)
    items_payload = []
    total = 0
    for it in args.items:
        prod = db.get(Product, it.product_id)
        if not prod:
            raise AppError("NOT_FOUND", f"Produk {it.product_id} tidak ditemukan", status_code=404)
        sp = db.get(SupplierProduct, (sup.id, prod.id))
        price = int(sp.unit_price) if sp else int(prod.cost_price)
        total += it.qty * price
        items_payload.append({"product_id": prod.id, "product_name": prod.name, "qty": it.qty, "unit_price": price})

    idem = args.idempotency_key or f"po-{args.run_id or new_uuid()}-{sup.id}-{items_payload[0]['product_id']}"
    pa = create_pending_action(
        db,
        idempotency_key=idem,
        action_type="purchase_order",
        risk="high" if total >= 5000000 else "medium",
        payload_json={
            "pr_id": args.pr_id,
            "supplier_id": sup.id,
            "supplier_name": sup.name,
            "delivery_location_id": args.delivery_location_id,
            "items": items_payload,
            "total": total,
        },
        run_id=args.run_id,
        brief_item_id=args.brief_item_id,
    )
    return {"approval_id": pa.id, "total": total, "required_role": pa.required_role}


def tool_propose_stock_transfer(db: Session, args: ProposeStockTransferArgs) -> dict[str, Any]:
    idem = args.idempotency_key or f"tr-{args.run_id or new_uuid()}-{args.product_id}-{args.to_location_id}"
    pa = create_pending_action(
        db,
        idempotency_key=idem,
        action_type="stock_transfer",
        risk="medium",
        payload_json={
            "from_location_id": args.from_location_id,
            "to_location_id": args.to_location_id,
            "items": [{"product_id": args.product_id, "qty": args.qty}],
        },
        run_id=args.run_id,
        brief_item_id=args.brief_item_id,
    )
    return {"approval_id": pa.id, "required_role": pa.required_role}


def tool_propose_stock_adjustment(db: Session, args: ProposeStockAdjustmentArgs) -> dict[str, Any]:
    idem = args.idempotency_key or f"adj-{args.run_id or new_uuid()}-{args.product_id}-{args.location_id}"
    pa = create_pending_action(
        db,
        idempotency_key=idem,
        action_type="stock_adjustment",
        risk="medium",
        payload_json={
            "product_id": args.product_id,
            "location_id": args.location_id,
            "delta": args.delta,
            "reason": args.reason,
        },
        run_id=args.run_id,
        brief_item_id=args.brief_item_id,
    )
    return {"approval_id": pa.id, "required_role": pa.required_role}


def tool_propose_shelf_replenishment(db: Session, args: ProposeShelfReplenishmentArgs) -> dict[str, Any]:
    back = db.execute(select(Location).where(Location.branch_id == args.branch_id, Location.type == "backroom")).scalar_one_or_none()
    shelf = db.execute(select(Location).where(Location.branch_id == args.branch_id, Location.type == "shelf")).scalar_one_or_none()
    if not back or not shelf:
        return {"moved_qty": 0}
    inv_b = db.get(Inventory, (args.product_id, back.id))
    if not inv_b or inv_b.on_hand <= 0:
        return {"moved_qty": 0}
    move_qty = min(args.qty, inv_b.on_hand)
    apply_stock_change(db, args.product_id, back.id, -move_qty, "replenish", actor_type="agent", actor_id="tari")
    apply_stock_change(db, args.product_id, shelf.id, move_qty, "replenish", actor_type="agent", actor_id="tari")
    return {"moved_qty": move_qty}


def tool_notify_user(db: Session, args: NotifyUserArgs) -> dict[str, Any]:
    from app.services.task_svc import notify_role
    notes = notify_role(db, args.role, args.message)
    return {"ok": True, "notified_count": len(notes)}


TOOL_REGISTRY: dict[str, dict[str, Any]] = {
    "get_inventory_snapshot": {"schema": GetInventorySnapshotArgs, "fn": tool_get_inventory_snapshot},
    "get_sales_history": {"schema": GetSalesHistoryArgs, "fn": tool_get_sales_history},
    "forecast_demand": {"schema": ForecastDemandArgs, "fn": tool_forecast_demand},
    "get_warehouse_stock": {"schema": GetWarehouseStockArgs, "fn": tool_get_warehouse_stock},
    "get_open_orders": {"schema": GetOpenOrdersArgs, "fn": tool_get_open_orders},
    "get_supplier_options": {"schema": GetSupplierOptionsArgs, "fn": tool_get_supplier_options},
    "create_purchase_requisition": {"schema": CreatePurchaseRequisitionArgs, "fn": tool_create_purchase_requisition},
    "draft_purchase_order": {"schema": DraftPurchaseOrderArgs, "fn": tool_draft_purchase_order},
    "propose_stock_transfer": {"schema": ProposeStockTransferArgs, "fn": tool_propose_stock_transfer},
    "propose_stock_adjustment": {"schema": ProposeStockAdjustmentArgs, "fn": tool_propose_stock_adjustment},
    "propose_shelf_replenishment": {"schema": ProposeShelfReplenishmentArgs, "fn": tool_propose_shelf_replenishment},
    "notify_user": {"schema": NotifyUserArgs, "fn": tool_notify_user},
}


def execute_tool(
    db: Session,
    name: str,
    raw_args: dict[str, Any],
    *,
    division: str | None = None,
) -> dict[str, Any]:
    if division and division in ALLOWED_TOOLS_BY_DIVISION:
        if name not in ALLOWED_TOOLS_BY_DIVISION[division]:
            raise AppError(
                "TOOL_FORBIDDEN",
                f"Divisi '{division}' tidak diizinkan memakai tool '{name}'",
                status_code=403,
            )
    spec = TOOL_REGISTRY.get(name)
    if not spec:
        raise AppError("TOOL_NOT_FOUND", f"Tool '{name}' tidak terdaftar", status_code=400)
    validated = spec["schema"](**raw_args)
    return spec["fn"](db, validated)
