import { apiRequest } from '../../lib/api-client'
import type { ListResponse } from '../../types/api'
import type { PurchaseOrder, PurchaseRequisition } from '../../types/models'

type BackendPurchaseOrder = {
  id: string
  po_number: string
  supplier_name: string
  delivery_location_id: string
  delivery_location_name?: string | null
  branch_name?: string | null
  status: string
  total_amount: number
  items_count?: number
  eta?: string | null
}

const DELIVERY_LOCATION_NAMES: Record<string, string> = {
  '7478d753-4393-4c06-a8f1-30cf01870573': 'Gudang Pusat',
}

type BackendPurchaseOrderItem = {
  product_id: string
  product_sku: string
  product_name: string
  qty_ordered: number
  qty_received: number
}

function mapStatus(status: string): PurchaseOrder['status'] {
  if (status === 'cancelled' || status === 'canceled') return 'cancelled'
  if (status === 'partially_received') return 'partially_received'
  switch (status) {
    case 'draft':
    case 'approved':
    case 'sent':
    case 'confirmed':
    case 'shipped':
    case 'received':
      return status
    default:
      return 'draft'
  }
}

function mapOrder(order: BackendPurchaseOrder): PurchaseOrder {
  return {
    id: order.po_number,
    backendId: order.id,
    itemCount: order.items_count,
    supplier: order.supplier_name,
    branch:
      order.branch_name?.trim() ||
      order.delivery_location_name?.trim() ||
      DELIVERY_LOCATION_NAMES[order.delivery_location_id] ||
      'Nama lokasi belum tersedia',
    status: mapStatus(order.status),
    total: order.total_amount,
    expectedAt: order.eta ?? undefined,
    items: [],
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
    approvalId?: string
    total?: number
    createdAt?: string
  }>>(`/purchase-requisitions?${query}`)
  return response.data.map((item): PurchaseRequisition => {
    if (item.pr_number === undefined) return item as PurchaseRequisition
    const status: PurchaseRequisition['status'] =
      item.status === 'open' || item.status === 'draft'
        ? 'draft'
        : item.status === 'converted' ||
            item.status === 'approved' ||
            item.status === 'pending' ||
            item.status === 'modified' ||
            item.status === 'rejected'
          ? item.status
          : 'draft'
    return {
      id: item.pr_number,
      approvalId: item.id,
      supplier: 'Belum ditentukan',
      status,
      total: 0,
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
  quantity: number
  condition: 'good' | 'damaged' | 'partial'
}) {
  const order = await getPurchaseOrder(input.purchaseOrderId)
  let remaining = input.quantity
  const items = order.data.items.flatMap((item) => {
    const quantity = Math.min(remaining, Math.max(0, item.quantity - item.received))
    remaining -= quantity
    return quantity > 0 && item.productId
      ? [{ product_id: item.productId, qty_received: quantity, condition: input.condition }]
      : []
  })
  if (remaining > 0 || items.length === 0) {
    throw new Error('Jumlah penerimaan melebihi sisa pesanan atau detail produk tidak tersedia.')
  }
  return apiRequest<unknown>(
    `/purchase-orders/${encodeURIComponent(order.data.backendId ?? input.purchaseOrderId)}/goods-receipts`,
    {
      method: 'POST',
      body: { items, notes: `Kondisi barang: ${input.condition}` },
    },
  )
}

export async function downloadPurchaseOrder(id: string) {
  const { data: order, timeline } = await getPurchaseOrder(id)
  const lines = [
    `Purchase Order ${order.id}`,
    `Supplier: ${order.supplier}`,
    `Lokasi pengiriman: ${order.branch}`,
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
