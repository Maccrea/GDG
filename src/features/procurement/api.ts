import { procurementService } from '../../services/jagarak'
import type { PurchaseOrder, PurchaseRequisition } from '../../types/models'

type BackendPurchaseOrder = {
  id: string
  po_number?: string
  supplier_id?: string | null
  supplier_name?: string
  delivery_location_id?: string | null
  delivery_location_name?: string | null
  status: string
  /** v2: total; fallback lama: total_amount */
  total?: number
  total_amount?: number
  items_count?: number
  eta?: string | null
}

type BackendPurchaseOrderItem = {
  product_id: string
  product_sku?: string
  product_name?: string
  /** v2: qty; fallback lama: qty_ordered */
  qty?: number
  qty_ordered?: number
  qty_received?: number
  unit_price?: number
}

export type { BackendPurchaseOrderItem }

export type GoodsReceiptResponse = {
  receipt: {
    id: string
    receipt_number?: string
    po_id: string
    po_status: string
    /** v2: discrepancy; fallback lama: has_discrepancy */
    discrepancy?: boolean
    has_discrepancy?: boolean
    created_at?: string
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
    id: order.po_number ?? order.id,
    backendId: order.id,
    itemCount: order.items_count,
    supplierId: order.supplier_id ?? undefined,
    supplier: order.supplier_name ?? 'Supplier',
    deliveryLocation: order.delivery_location_name?.trim() || order.delivery_location_id || 'Lokasi tujuan belum tersedia',
    status: mapStatus(order.status),
    total: order.total ?? order.total_amount ?? 0,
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
  const response = await procurementService.listPurchaseRequisitions({ limit: 100, ...filters })
  return response.data.map((value): PurchaseRequisition => {
    const item = value as {
      id: string
      pr_number?: string
      status: string
      reason?: string
      supplier?: string
      supplier_name?: string
      items_count?: number
      total?: number
      total_amount?: number
      created_at?: string
    }
    return {
      id: item.pr_number ?? item.id,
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
  const response = await procurementService.listPurchaseOrders({
    status: filters.status,
    supplier_id: filters.supplierId,
    page: filters.page,
    limit: filters.limit ?? 100,
  })
  return response.data.map((value) => mapOrder(value))
}

export async function getPurchaseOrder(id: string) {
  let backendId = id
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) {
    const orders = await procurementService.listPurchaseOrders({ limit: 100 })
    const match = orders.data.find((order) => order.po_number === id || order.id === id)
    backendId = String(match?.id ?? id)
  }
  const response = await procurementService.getPurchaseOrder(backendId)
  const order = mapOrder(response.po)
  order.items = (response.items ?? []).map((item: BackendPurchaseOrderItem) => ({
    productId: item.product_id,
    sku: item.product_sku ?? item.product_id,
    product: item.product_name ?? item.product_id,
    quantity: item.qty ?? item.qty_ordered ?? 0,
    received: item.qty_received ?? 0,
  }))
  // v2: events [{status, actor_type, note, created_at}]; fallback lama: timeline [{status, at, note}]
  const events = response.events ?? response.timeline ?? []
  return {
    data: order,
    timeline: events.map((event) => ({
      status: event.status,
      date: event.created_at ?? event.at ?? '',
      note: event.note ?? (event.actor_type ? `oleh ${event.actor_type}` : ''),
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
    return { product_id: item.productId, qty_received: item.quantity, condition: item.condition }
  })
  return procurementService.createGoodsReceipt(order.data.backendId ?? input.purchaseOrderId, {
    items,
    notes: input.notes?.trim() || undefined,
  })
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
    ...order.items.map((item) => `${item.sku} | ${item.product} | ${item.received}/${item.quantity}`),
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
  return procurementService.supplierWebhook({ po_id: order.backendId ?? id, status })
}
