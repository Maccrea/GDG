import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type PurchaseRequisitionOut = {
  id: string
  run_id?: string | null
  status: string
  reason?: string
  created_at?: string
  [key: string]: unknown
}

export type PurchaseOrderOut = {
  id: string
  pr_id?: string | null
  supplier_id?: string | null
  supplier_name?: string
  delivery_location_id?: string
  status: string
  total?: number
  items_count?: number
  eta?: string | null
  sent_at?: string | null
  [key: string]: unknown
}

export type PurchaseOrderItemOut = {
  product_id: string
  product_sku?: string
  product_name?: string
  qty?: number
  qty_ordered?: number
  qty_received?: number
  unit_price?: number
  subtotal?: number
}

export type PurchaseOrderEventOut = {
  id?: string
  status: string
  actor_type?: string
  note?: string
  created_at?: string
  /** alias lama (mock) */
  at?: string
}

export type PurchaseOrderDetailOut = {
  po: PurchaseOrderOut
  items: PurchaseOrderItemOut[]
  events?: PurchaseOrderEventOut[]
  /** alias lama (mock) */
  timeline?: PurchaseOrderEventOut[]
}

export type GoodsReceiptIn = {
  items: Array<{ product_id: string; qty_received: number; condition?: string }>
  notes?: string
}

export type GoodsReceiptOut = {
  receipt: {
    id: string
    po_id?: string
    po_status?: string
    discrepancy?: boolean
    has_discrepancy?: boolean
    receipt_number?: string
    created_at?: string
  }
  discrepancy?: {
    items: Array<Record<string, unknown>>
    approval_id?: string
    approval_ids?: string[]
  } | null
}

export type SupplierWebhookIn = { po_id: string; status: string }
export type SupplierWebhookOut = { status: string; po_id?: string; po_status?: string; eta?: string | null }

/** GET /purchase-requisitions (M, W, P) */
export function listPurchaseRequisitions(filters: { status?: string; supplier_id?: string; page?: number; limit?: number } = {}) {
  return http<ListResponse<PurchaseRequisitionOut>>(`/purchase-requisitions?${qs({ limit: 100, ...filters })}`)
}

/** GET /purchase-orders (M, W, P) */
export function listPurchaseOrders(filters: { status?: string; supplier_id?: string; page?: number; limit?: number } = {}) {
  return http<ListResponse<PurchaseOrderOut>>(`/purchase-orders?${qs({ limit: 100, ...filters })}`)
}

/** GET /purchase-orders/:id (M, W, P) — detail dan timeline */
export function getPurchaseOrder(poId: string) {
  return http<PurchaseOrderDetailOut>(`/purchase-orders/${encodeURIComponent(poId)}`)
}

/** POST /purchase-orders/:id/goods-receipts (W) */
export function createGoodsReceipt(poId: string, body: GoodsReceiptIn) {
  return http<GoodsReceiptOut>(`/purchase-orders/${encodeURIComponent(poId)}/goods-receipts`, {
    method: 'POST',
    body,
  })
}

/** POST /webhooks/supplier (simulator; header X-Signature) */
export function supplierWebhook(body: SupplierWebhookIn, signature?: string) {
  return http<SupplierWebhookOut>('/webhooks/supplier', {
    method: 'POST',
    body,
    headers: signature ? { 'X-Signature': signature } : undefined,
  })
}
