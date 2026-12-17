from enum import Enum


class UserRole(str, Enum):
    ops_manager = "ops_manager"
    owner = "owner"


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
    waiting_approval = "waiting_approval"
    completed = "completed"
    failed = "failed"
    cancelled = "cancelled"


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
    shelf_replenishment = "shelf_replenishment"
    adjustment = "adjustment"
