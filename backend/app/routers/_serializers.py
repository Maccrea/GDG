from app.models.agent import FieldTask
from app.models.inventory import Inventory
from app.models.master import Branch, Category, Location, Product, Supplier
from app.models.procurement import Transfer
from app.utils import to_iso_wib


def serialize_inv(
    inv: Inventory,
    prod: Product,
    loc: Location,
    br: Branch | None,
    cat: Category | None,
) -> dict:
    return {
        "product_id": prod.id,
        "product_sku": prod.sku,
        "product_name": prod.name,
        "category_id": prod.category_id,
        "category_name": cat.name if cat else "",
        "location_id": loc.id,
        "location_name": loc.name,
        "location_type": loc.type,
        "branch_id": loc.branch_id,
        "branch_name": br.name if br else "Gudang Pusat",
        "on_hand": inv.on_hand,
        "on_order": inv.on_order,
        "min_level": inv.min_level,
        "max_level": inv.max_level,
        "safety_stock": inv.safety_stock,
        "rop": inv.rop,
        "status": inv.status,
    }


def serialize_transfer(tr: Transfer, locations: dict[str, Location], products: dict[str, Product]) -> dict:
    to_loc = locations.get(tr.to_location_id)
    from_loc = locations.get(tr.from_location_id)
    return {
        "id": tr.id,
        "from_location_id": tr.from_location_id,
        "from_location_name": from_loc.name if from_loc else "",
        "to_location_id": tr.to_location_id,
        "to_location_name": to_loc.name if to_loc else "",
        "to_branch_id": to_loc.branch_id if to_loc else None,
        "status": tr.status,
        "action_id": tr.action_id,
        "items": [
            {
                "product_id": it.product_id,
                "product_name": products[it.product_id].name if it.product_id in products else "",
                "qty": it.qty,
                "qty_received": it.qty_received,
            }
            for it in tr.items
        ],
        "created_at": to_iso_wib(tr.created_at),
    }


def serialize_task(t: FieldTask) -> dict:
    return {
        "id": t.id,
        "run_id": t.run_id,
        "action_id": t.action_id,
        "assignee_role": t.assignee_role,
        "branch_id": t.branch_id,
        "type": t.type,
        "ref_type": t.ref_type,
        "ref_id": t.ref_id,
        "status": t.status,
        "due_at": to_iso_wib(t.due_at),
        "done_by": t.done_by,
        "done_at": to_iso_wib(t.done_at),
    }


def serialize_category(c: Category) -> dict:
    return {
        "id": c.id,
        "sector_id": c.sector_id,
        "name": c.name,
        "stock_method": c.stock_method,
        "service_level": c.service_level,
        "default_lead_time_days": c.default_lead_time_days,
        "pack_size": c.pack_size,
        "moq": c.moq,
        "po_threshold": int(c.po_threshold),
    }


def serialize_product(p: Product, category_name: str | None = None) -> dict:
    return {
        "id": p.id,
        "sku": p.sku,
        "name": p.name,
        "category_id": p.category_id,
        "category_name": category_name or "",
        "unit": p.unit,
        "cost_price": int(p.cost_price),
        "sell_price": int(p.sell_price),
    }


def supplier_code(supplier_id: str) -> str:
    return supplier_id.upper() if supplier_id.lower().startswith("sup-") else f"SUP-{supplier_id[:6].upper()}"


def serialize_supplier(
    s: Supplier,
    default_lead_time_days: int = 3,
    minimum_order: int = 24,
) -> dict:
    return {
        "id": s.id,
        "code": supplier_code(s.id),
        "name": s.name,
        "reliability_score": float(s.reliability_score),
        "default_lead_time_days": default_lead_time_days,
        "minimum_order": minimum_order,
    }
