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
    // v2: safety_stock; fallback alias lama (safety)
    safetyStock: item.safety_stock ?? item.safety ?? 0,
    rop: item.rop,
    daysToStockout: item.days_to_stockout,
    status: mapStatus(item.status),
  }
}

function mapMovement(item: MovementOut): StockMovement {
  // v2: type + qty + ref_type/ref_id; fallback alias lama (movement_type, qty_delta, ...)
  const movement = String(item.type ?? item.movement_type ?? '').toLowerCase()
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
    quantity: item.qty ?? item.qty_delta ?? 0,
    reference: item.ref_id ?? item.ref_type ?? item.reference_id ?? item.reference_type ?? '—',
    note: item.notes ?? (item.actor_type ? `${item.actor_type}${item.actor_id ? ` · ${item.actor_id}` : ''}` : ''),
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
      const categoryByProduct = new Map(
        response.data.map((item) => [item.product_id, item.category_name ?? (item.category_id ? byId.get(item.category_id) : undefined)]),
      )
      data.forEach((item) => {
        if (!item.category && item.productId) item.category = categoryByProduct.get(item.productId)
      })
    } catch {
      // abaikan: kategori opsional
    }
  }
  return { ...response, data }
}

/**
 * Ambil SEMUA baris inventory (paging otomatis) — backend membatasi `limit` maks 200,
 * sedangkan data live punya 360 baris (4 cabang × 2 lokasi + gudang). Dipakai halaman
 * yang butuh agregasi lengkap (peta stok cabang, tabel inventory).
 */
export async function getAllInventory(filters: { branchId?: string; locationType?: string } = {}) {
  const pageSize = 200
  const first = await getInventory({ ...filters, page: 1, limit: pageSize })
  const total = first.meta?.total ?? first.data.length
  const data = [...first.data]
  let page = 2
  while (data.length < total && page <= 20) {
    const next = await getInventory({ ...filters, page, limit: pageSize })
    if (next.data.length === 0) break
    data.push(...next.data)
    page += 1
  }
  return { ...first, data }
}

export async function getInventoryDetail(productId: string, locationId: string) {
  const response = await inventoryService.getInventoryDetail(productId, locationId)
  return {
    item: mapInventory(response.item),
    forecast: response.forecast,
    supplierOptions: response.supplier_options ?? [],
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

/** Buat sesi hitung fisik stok (ops_manager / inventory_staff). */
export const createStockCount = inventoryService.createStockCount

/** Isi suara hitung per produk. */
export const addStockCountItem = inventoryService.addStockCountItem

/** Submit hitung fisik; selisih otomatis membuat pending approval stock_adjustment. */
export const submitStockCount = inventoryService.submitStockCount
