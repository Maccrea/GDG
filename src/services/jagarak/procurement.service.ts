import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type PurchaseRequisitionOut = Record<string, unknown>
export type PurchaseOrderOut = Record<string, unknown>

export type GoodsReceiptIn = {
  items: Array<{ product_id: string; qty_received: number; condition?: string }>
  notes?: string
}

export type SupplierWebhookIn = { po_id: string; status: string }

/** 4.6: GET /purchase-requisitions (M, W, P) */
export function listPurchaseRequisitions(filters: { status?: string; supplier_id?: string; page?: number; limit?: number } = {}) {
  return http<ListResponse<PurchaseRequisitionOut>>(`/purchase-requisitions?${qs({ limit: 100, ...filters })}`)
}

/** 4.6: GET /purchase-orders (M, W, P) */
export function listPurchaseOrders(filters: { status?: string; supplier_id?: string; page?: number; limit?: number } = {}) {
  return http<ListResponse<PurchaseOrderOut>>(`/purchase-orders?${qs({ limit: 100, ...filters })}`)
}

/** 4.6: GET /purchase-orders/:id (M, W, P) — detail dan timeline */
export function getPurchaseOrder(poId: string) {
  return http<Record<string, unknown>>(`/purchase-orders/${encodeURIComponent(poId)}`)
}

/** 4.6: POST /purchase-orders/:id/goods-receipts (W) */
export function createGoodsReceipt(poId: string, body: GoodsReceiptIn) {
  return http<Record<string, unknown>>(
    `/purchase-orders/${encodeURIComponent(poId)}/goods-receipts`,
    { method: 'POST', body },
  )
}

/** 4.6: POST /webhooks/supplier (simulator; header X-Signature) */
export function supplierWebhook(body: SupplierWebhookIn, signature?: string) {
  return http<Record<string, unknown>>('/webhooks/supplier', {
    method: 'POST',
    body,
    headers: signature ? { 'X-Signature': signature } : undefined,
  })
}
