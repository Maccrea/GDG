import { apiRequest } from '../../lib/api-client'
import type { ListResponse } from '../../types/api'
import type { InventoryItem, SalesPoint, StockMovement } from '../../types/models'

type BackendInventoryItem = {
  product_id: string
  product_sku: string
  product_name: string
  location_id: string
  location_name: string
  branch_id?: string | null
  branch_name: string
  on_hand: number
  on_order: number
  safety: number
  rop: number
  status: string
  days_to_stockout?: number
}

type BackendMovement = {
  id: string
  movement_type: string
  qty_delta: number
  reference_type?: string | null
  reference_id?: string | null
  notes?: string | null
  created_at: string
}

function mapStatus(status: string): InventoryItem['status'] {
  if (['ok', 'low', 'critical', 'stockout', 'overstock'].includes(status)) {
    return status as InventoryItem['status']
  }
  throw new Error(`Status stok dari backend tidak dikenal: ${status}`)
}

function mapInventory(item: BackendInventoryItem): InventoryItem {
  return {
    id: `${item.product_id}:${item.location_id}`,
    productId: item.product_id,
    locationId: item.location_id,
    branchId: item.branch_id ?? undefined,
    sku: item.product_sku,
    product: item.product_name,
    branch: item.branch_name || item.location_name,
    onHand: item.on_hand,
    onOrder: item.on_order,
    safetyStock: item.safety,
    rop: item.rop,
    daysToStockout: item.days_to_stockout,
    status: mapStatus(item.status),
  }
}

function mapMovement(item: BackendMovement): StockMovement {
  const movement = item.movement_type.toLowerCase()
  const type: StockMovement['type'] =
    movement.includes('transfer') && movement.includes('in')
      ? 'transfer_in'
      : movement.includes('transfer')
        ? 'transfer_out'
        : /sale|outbound|issue/.test(movement)
          ? 'outbound'
          : /purchase|inbound|receipt/.test(movement)
            ? 'inbound'
            : 'adjustment'
  return {
    id: item.id,
    date: item.created_at,
    type,
    quantity: item.qty_delta,
    reference: item.reference_id ?? item.reference_type ?? '—',
    note: item.notes ?? '',
  }
}

export async function getInventory(filters: {
  branchId?: string
  locationId?: string
  locationType?: string
  status?: string
  q?: string
  page?: number
  limit?: number
} = {}) {
  const query = new URLSearchParams({ limit: String(filters.limit ?? 100) })
  const values = {
    branch_id: filters.branchId,
    location_id: filters.locationId,
    location_type: filters.locationType,
    status: filters.status,
    q: filters.q,
    page: filters.page,
  }
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== '') query.set(key, String(value))
  })
  const response = await apiRequest<ListResponse<BackendInventoryItem>>(`/inventory?${query}`)
  return { ...response, data: response.data.map(mapInventory) }
}

export async function getInventoryDetail(productId: string, locationId: string) {
  const path = `/inventory/${encodeURIComponent(productId)}/${encodeURIComponent(locationId)}`
  const response = await apiRequest<{
    item: BackendInventoryItem
    movements: BackendMovement[]
  }>(path)
  return { item: mapInventory(response.item), sales: [], movements: response.movements.map(mapMovement) }
}

export async function getDailySales(days = 28, productId?: string, branchId?: string) {
  const query = new URLSearchParams({ days: String(days) })
  if (productId) query.set('product_id', productId)
  if (branchId) query.set('branch_id', branchId)
  const response = await apiRequest<ListResponse<{ date: string; qty?: number; quantity?: number }>>(`/sales/daily?${query}`)
  return {
    ...response,
    data: response.data.map((point): SalesPoint => ({
      date: point.date,
      quantity: point.qty ?? point.quantity ?? 0,
    })),
  }
}

export async function getStockMovements(filters: {
  productId?: string
  locationId?: string
  type?: string
  from?: string
  to?: string
  page?: number
  limit?: number
} = {}) {
  const query = new URLSearchParams({ limit: String(filters.limit ?? 100) })
  if (filters.productId) query.set('product_id', filters.productId)
  if (filters.locationId) query.set('location_id', filters.locationId)
  if (filters.type) query.set('type', filters.type)
  if (filters.from) query.set('from', filters.from)
  if (filters.to) query.set('to', filters.to)
  if (filters.page) query.set('page', String(filters.page))
  const response = await apiRequest<ListResponse<BackendMovement>>(`/stock-movements?${query}`)
  return { ...response, data: response.data.map(mapMovement) }
}