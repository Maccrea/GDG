import { inventoryService, masterService, type InventoryItemOut, type MovementOut } from '../../services/jagarak'
import type { InventoryItem, SalesPoint, StockMovement } from '../../types/models'

function mapStatus(status: string): InventoryItem['status'] {
  if (['ok', 'low', 'critical', 'stockout', 'overstock'].includes(status)) {
    return status as InventoryItem['status']
  }
  throw new Error(`Status stok dari backend tidak dikenal: ${status}`)
}

function mapInventory(item: InventoryItemOut): InventoryItem {
  return {
    id: `${item.product_id}:${item.location_id}`,
    productId: item.product_id,
    locationId: item.location_id,
    branchId: item.branch_id ?? undefined,
    sku: item.product_sku,
    product: item.product_name,
    branch: item.branch_name || item.location_name,
    category: item.category_name ?? item.category ?? undefined,
    onHand: item.on_hand,
    onOrder: item.on_order,
    safetyStock: item.safety,
    rop: item.rop,
    daysToStockout: item.days_to_stockout,
    status: mapStatus(item.status),
  }
}

function mapMovement(item: MovementOut): StockMovement {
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
  categoryId?: string
  locationId?: string
  locationType?: string
  status?: string
  q?: string
  page?: number
  limit?: number
} = {}) {
  const response = await inventoryService.listInventory({
    branch_id: filters.branchId,
    category_id: filters.categoryId,
    location_id: filters.locationId,
    location_type: filters.locationType,
    status: filters.status,
    q: filters.q,
    page: filters.page,
    limit: filters.limit ?? 100,
  })
  const data = response.data.map(mapInventory)
  // Fallback: sebagian backend hanya mengirim category_id, bukan category_name.
  if (data.some((item) => !item.category)) {
    try {
      const categories = await masterService.listCategories()
      const byId = new Map(categories.data.map((category) => [category.id, category.name]))
      const categoryByProduct = new Map(response.data.map((item) => [item.product_id, item.category_name ?? (item.category_id ? byId.get(item.category_id) : undefined)]))
      data.forEach((item) => {
        if (!item.category && item.productId) item.category = categoryByProduct.get(item.productId)
      })
    } catch {
      // abaikan: kategori opsional
    }
  }
  return { ...response, data }
}

export async function getInventoryDetail(productId: string, locationId: string) {
  const response = await inventoryService.getInventoryDetail(productId, locationId)
  return {
    item: mapInventory(response.item),
    sales: [],
    movements: response.movements.map(mapMovement),
  }
}

export async function getDailySales(days = 28, productId?: string, branchId?: string) {
  const response = await inventoryService.getSalesDaily({ days, product_id: productId, branch_id: branchId })
  return {
    data: response.data.map((point): SalesPoint => ({
      date: point.date,
      quantity: point.qty ?? 0,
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
  const response = await inventoryService.listStockMovements({
    product_id: filters.productId,
    location_id: filters.locationId,
    type: filters.type,
    from: filters.from,
    to: filters.to,
    page: filters.page,
    limit: filters.limit ?? 100,
  })
  return { ...response, data: response.data.map(mapMovement) }
}

/** Dokumen 4.3: Buat sesi hitung fisik stok (ops_manager / inventory_staff). */
export const createStockCount = inventoryService.createStockCount

/** Dokumen 4.3: Isi suara hitung per produk. */
export const addStockCountItem = inventoryService.addStockCountItem

/** Dokumen 4.3: Submit hitung fisik; selisih otomatis membuat pending_actions stock_adjustment. */
export const submitStockCount = inventoryService.submitStockCount
