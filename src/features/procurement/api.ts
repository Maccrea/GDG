import { apiRequest } from '../../lib/api-client'
import type { ListResponse } from '../../types/api'
import type { PurchaseOrder, PurchaseRequisition } from '../../types/models'

type BackendPurchaseOrder = {
  id: string
  po_number: string
  supplier_id?: string
  supplier_name: string
  delivery_location_id: string
  delivery_location_name?: string | null
  status: string
  total_amount: number
  items_count?: number
  eta?: string | null
}

type BackendPurchaseOrderItem = {
  product_id: string
  product_sku: string
  product_name: string
  qty_ordered: number
  qty_received: number
}

export type GoodsReceiptResponse = {
  receipt: {
    id: string
    receipt_number: string
    po_id: string
    po_status: string
    has_discrepancy: boolean
    created_at: string
  }
  discrepancy?: {
    approval_id?: string
    approval_ids?: string[]
    items: Array<Record<string, unknown>>
  } | null
}

function mapStatus(status: string): PurchaseOrder['status'] {
  if (status === 'cancelled' || status === 'canceled') return 'cancelled'
  if (status === 'partially_received') return 'partially_received'
  switch (status) {
    case 'draft':
    case 'pending_approval':
    case 'approved':
    case 'sent':
    case 'confirmed':
    case 'shipped':
    case 'received':
      return status
    default:
      throw new Error(`Status purchase order dari backend tidak dikenal: ${status}`)
  }
}

function mapOrder(order: BackendPurchaseOrder): PurchaseOrder {
  return {
    id: order.po_number,
    backendId: order.id,
    itemCount: order.items_count,
    supplierId: order.supplier_id,
    supplier: order.supplier_name,
    deliveryLocation: order.delivery_location_name?.trim() || 'Lokasi tujuan belum tersedia',
    status: mapStatus(order.status),
    total: order.total_amount,
    expectedAt: order.eta ?? undefined,
    items: [],
  }
}

function mapPurchaseRequisitionStatus(status: string): PurchaseRequisition['status'] {
  switch (status) {
    case 'open':
    case 'draft':
    case 'pending':
    case 'pending_approval':
    case 'approved':
    case 'modified':
    case 'rejected':
    case 'converted':
      return status
    default:
      throw new Error(`Status purchase requisition tidak dikenal: ${status}`)
  }
}

export async function getPurchaseRequisitions(filters: { status?: string; page?: number; limit?: number } = {}) {
  const query = new URLSearchParams({ limit: String(filters.limit ?? 100) })
  if (filters.status) query.set('status', filters.status)
  if (filters.page) query.set('page', String(filters.page))
  const response = await apiRequest<ListResponse<{
    id: string
    pr_number?: string
    status: string
    reason?: string
    created_at?: string
    supplier?: string
    supplier_name?: string
    total?: number
    total_amount?: number
    items_count?: number
  }>>(`/purchase-requisitions?${query}`)
  return response.data.map((item): PurchaseRequisition => {
    if (item.pr_number === undefined) return item as PurchaseRequisition
    return {
      id: item.pr_number,
      backendId: item.id,
      supplier: item.supplier_name ?? item.supplier,
      reason: item.reason,
      itemCount: item.items_count,
      status: mapPurchaseRequisitionStatus(item.status),
      total: item.total_amount ?? item.total,
      createdAt: item.created_at ?? '',
    }
  })
}

export async function getPurchaseOrders(filters: { status?: string; supplierId?: string; page?: number; limit?: number } = {}) {
  const query = new URLSearchParams({ limit: String(filters.limit ?? 100) })
  if (filters.status) query.set('status', filters.status)
  if (filters.supplierId) query.set('supplier_id', filters.supplierId)
  if (filters.page) query.set('page', String(filters.page))
  const response = await apiRequest<ListResponse<BackendPurchaseOrder & Partial<PurchaseOrder>>>(`/purchase-orders?${query}`)
  return response.data.map((item) =>
    'supplier' in item && Array.isArray(item.items) ? item as PurchaseOrder : mapOrder(item),
  )
}

export async function getPurchaseOrder(id: string) {
  let backendId = id
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) {
    const orders = await apiRequest<ListResponse<BackendPurchaseOrder>>('/purchase-orders?limit=100')
    backendId = orders.data.find((order) => order.po_number === id)?.id ?? id
  }
  const response = await apiRequest<{
    po: BackendPurchaseOrder
    items: BackendPurchaseOrderItem[]
    timeline: Array<{ status: string; at: string; note: string }>
  }>(`/purchase-orders/${encodeURIComponent(backendId)}`)
  const order = mapOrder(response.po)
  order.items = response.items.map((item) => ({
    productId: item.product_id,
    sku: item.product_sku,
    product: item.product_name,
    quantity: item.qty_ordered,
    received: item.qty_received,
  }))
  return {
    data: order,
    timeline: response.timeline.map((event) => ({
      status: event.status,
      date: event.at,
      note: event.note,
    })),
  }
}

export async function receiveGoods(input: {
  purchaseOrderId: string
  items: Array<{
    productId: string
    quantity: number
    condition: 'good' | 'damaged' | 'partial'
  }>
  notes?: string
}) {
  const order = await getPurchaseOrder(input.purchaseOrderId)
  if (!input.items.length) {
    throw new Error('Masukkan jumlah barang diterima untuk sedikitnya satu produk.')
  }
  const orderItems = new Map(order.data.items.map((item) => [item.productId, item]))
  const receivedProductIds = new Set<string>()
  const items = input.items.map((item) => {
    const orderedItem = orderItems.get(item.productId)
    if (!orderedItem) throw new Error(`Produk ${item.productId} tidak ada di PO ini.`)
    if (receivedProductIds.has(item.productId)) {
      throw new Error(`Produk ${item.productId} dikirim lebih dari sekali dalam penerimaan.`)
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new Error('Jumlah penerimaan harus berupa bilangan bulat lebih dari nol.')
    }
    if (item.quantity > orderedItem.quantity - orderedItem.received) {
      throw new Error(`Jumlah diterima melebihi sisa pesanan untuk ${orderedItem.product}.`)
    }
    receivedProductIds.add(item.productId)
    return {
      product_id: item.productId,
      qty_received: item.quantity,
      condition: item.condition,
    }
  })
  return apiRequest<GoodsReceiptResponse>(
    `/purchase-orders/${encodeURIComponent(order.data.backendId ?? input.purchaseOrderId)}/goods-receipts`,
    {
      method: 'POST',
      body: { items, notes: input.notes?.trim() || undefined },
    },
  )
}

export async function downloadPurchaseOrder(id: string) {
  const { data: order, timeline } = await getPurchaseOrder(id)
  const lines = [
    `Purchase Order ${order.id}`,
    `Supplier: ${order.supplier}`,
    `Lokasi pengiriman: ${order.deliveryLocation}`,
    `Status: ${order.status}`,
    `Total: ${order.total}`,
    '',
    ...order.items.map(
      (item) => `${item.sku} | ${item.product} | ${item.received}/${item.quantity}`,
    ),
    '',
    'Timeline:',
    ...timeline.map((event) => `${event.date} | ${event.status} | ${event.note}`),
  ]
  return { filename: `${order.id}.txt`, content: lines.join('\n') }
}

export async function simulateSupplierUpdate(id: string, status: 'confirmed' | 'shipped') {
  if (import.meta.env.VITE_USE_MOCK !== 'true') {
    throw new Error('Simulasi supplier hanya tersedia saat mode mock aktif.')
  }
  const { data: order } = await getPurchaseOrder(id)
  return apiRequest<unknown>('/webhooks/supplier', {
    method: 'POST',
    body: { po_id: order.backendId, status },
  })
}
