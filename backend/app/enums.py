from enum import Enum


class UserRole(str, Enum):
    ops_manager = "ops_manager"
    inventory_staff = "inventory_staff"
    warehouse_staff = "warehouse_staff"
    procurement_staff = "procurement_staff"
    store_staff = "store_staff"


class LocationType(str, Enum):
    warehouse = "warehouse"
    backroom = "backroom"
    shelf = "shelf"


class StockStatus(str, Enum):
    ok = "ok"
    low = "low"
    critical = "critical"
    stockout = "stockout"
    overstock = "overstock"


class RunStatus(str, Enum):
    queued = "queued"
    planning = "planning"
    running = "running"
    synthesizing = "synthesizing"
    waiting_approval = "waiting_approval"
    executing = "executing"
    completed = "completed"
    failed = "failed"
    cancelled = "cancelled"


class CompletionReason(str, Enum):
    all_done = "all_done"
    expired = "expired"
    closed_by_manager = "closed_by_manager"


class ApprovalStatus(str, Enum):
    pending = "pending"
    approved = "approved"
    modified = "modified"
    rejected = "rejected"
    expired = "expired"


class ActionType(str, Enum):
    stock_transfer = "stock_transfer"
    purchase_order = "purchase_order"
    stock_adjustment = "stock_adjustment"
    invoice_release = "invoice_release"


class POStatus(str, Enum):
    draft = "draft"
    pending_approval = "pending_approval"
    approved = "approved"
    sent = "sent"
    confirmed = "confirmed"
    shipped = "shipped"
    partially_received = "partially_received"
    received = "received"
    cancelled = "cancelled"


class TransferStatus(str, Enum):
    proposed = "proposed"
    approved = "approved"
    picking = "picking"
    packed = "packed"
    in_transit = "in_transit"
    received = "received"
    cancelled = "cancelled"


class MovementType(str, Enum):
    receipt = "receipt"
    sale = "sale"
    transfer_out = "transfer_out"
    transfer_in = "transfer_in"
    adjustment = "adjustment"
    replenish = "replenish"


class ActorType(str, Enum):
    user = "user"
    agent = "agent"
    system = "system"
    supplier = "supplier"


class DivisionName(str, Enum):
    manager = "manager"
    inventory = "inventory"
    warehouse = "warehouse"
    procurement = "procurement"
    store = "store"


class FieldTaskType(str, Enum):
    ship_transfer = "ship_transfer"
    receive_transfer = "receive_transfer"
    fill_shelf = "fill_shelf"
    receive_po = "receive_po"


class FieldTaskStatus(str, Enum):
    open = "open"
    done = "done"
    expired = "expired"
    cancelled = "cancelled"


class StockCountStatus(str, Enum):
    draft = "draft"
    submitted = "submitted"


class TelegramKind(str, Enum):
    final_report = "final_report"
    brief_summary = "brief_summary"
    task_notice = "task_notice"


class TelegramStatus(str, Enum):
    sent = "sent"
    failed = "failed"
    skipped = "skipped"
