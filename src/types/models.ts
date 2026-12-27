import type { ActionType, ApprovalStatus, MovementType, StockStatus, TransferStatus } from './enums'
import type { Role } from './roles'

export type UserProfile = {
  id: string
  name: string
  username: string
  role: Role
  /** Wajib terisi untuk store_staff; dipakai backend untuk memfilter /inventory, /transfers, /me/tasks. */
  branchId?: string | null
}

export type Branch = { id: string; code?: string; name: string; city: string }
export type Product = { id: string; sku: string; name: string; category: string; unit: string }
export type InventoryItem = {
  id: string
  productId?: string
  locationId?: string
  branchId?: string
  sku: string
  product: string
  branch: string
  /** Kategori retail produk (mis. Makanan Instan, Minuman, Bahan Pokok, Perawatan Rumah). */
  category?: string
  onHand: number
  onOrder: number
  safetyStock: number
  rop: number
  daysToStockout?: number
  status: StockStatus
}
export type Approval = {
  id: string
  title: string
  detail: string
  amount: number
  type: ActionType | 'stock_adjustment'
  status: ApprovalStatus
  quantity?: number
  unitPrice?: number
  itemName?: string
  riskLevel?: 'high' | 'medium' | 'low'
  payload?: Record<string, unknown>
  runId?: string
  evidence?: string[]
  requiredRole?: string
}
export type SalesPoint = { date: string; quantity: number }
export type StockMovement = {
  id: string
  date: string
  type: MovementType
  quantity: number
  reference: string
  note: string
}
export type ApprovalItem = {
  id: string
  title: string
  detail: string
  amount: number
  type: ActionType
  status: ApprovalStatus
  createdAt: string
  evidence: string[]
}
export type PurchaseRequisition = {
  id: string
  backendId?: string
  approvalId?: string
  supplier?: string
  reason?: string
  itemCount?: number
  status:
    | 'draft'
    | 'open'
    | 'pending'
    | 'pending_approval'
    | 'approved'
    | 'modified'
    | 'rejected'
    | 'converted'
  total?: number
  createdAt: string
}
export type PurchaseOrder = {
  id: string
  backendId?: string
  itemCount?: number
  supplierId?: string
  supplier: string
  deliveryLocation: string
  status:
    | 'draft'
    | 'pending_approval'
    | 'approved'
    | 'sent'
    | 'confirmed'
    | 'shipped'
    | 'partially_received'
    | 'received'
    | 'cancelled'
  total: number
  expectedAt?: string
  items: Array<{ productId?: string; sku: string; product: string; quantity: number; received: number }>
}
export type GoodsReceipt = {
  id: string
  purchaseOrderId: string
  receivedAt: string
  quantity: number
  condition: 'good' | 'damaged' | 'partial'
}
export type StockTransfer = {
  id: string
  backendId?: string
  fromBranch: string
  toBranch: string
  toBranchId?: string | null
  status: TransferStatus
  items: Array<{
    productId?: string
    sku: string
    product: string
    quantity: number
    received?: number
  }>
  expectedAt?: string
  createdAt?: string
}

export type DashboardSummary = {
  stockout: number
  low: number
  overstock: number
  pendingApprovals: number
  openPurchaseOrders: number
}
export type AuditLog = {
  id: string
  actor: string
  action: string
  entity: string
  entityId: string
  timestamp: string
  detail: string
}
export type Supplier = {
  id: string
  code?: string
  name: string
  reliability: number
  leadTimeDays: number
  minimumOrder?: number
}