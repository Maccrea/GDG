import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type InventoryItemOut = {
  product_id: string
  product_sku: string
  product_name: string
  category?: string
  category_id?: string
  category_name?: string
  location_id: string
  location_name: string
  location_type?: string
  branch_id?: string | null
  branch_name?: string | null
  on_hand: number
  reserved?: number
  on_order: number
  min_level?: number
  max_level?: number
  /** alias lama (mock) */
  min?: number
  max?: number
  safety_stock?: number
  /** alias lama (mock) */
  safety?: number
  rop: number
  avg_daily?: number
  sigma_daily?: number
  days_to_stockout?: number
  status: string
  updated_at?: string
}

export type MovementOut = {
  id: string
  product_id: string
  product_name?: string | null
  location_id: string
  location_name?: string | null
  type?: string
  qty?: number
  ref_type?: string | null
  ref_id?: string | null
  actor_type?: string | null
  actor_id?: string | null
  created_at: string
  /** alias lama (mock) */
  movement_type?: string
  qty_delta?: number
  balance_after?: number
  reference_type?: string | null
  reference_id?: string | null
  notes?: string | null
  created_by?: string
}

export type ForecastDetailOut = {
  avg_daily: number
  sigma: number
  service_level?: number
  z_score?: number
  lead_time_days?: number
  safety_stock: number
  rop: number
  target_max: number
  forecast_14d: number
  days_to_stockout: number
  formula_note?: string
}

export type SupplierOptionOut = {
  supplier_id: string
  supplier_name: string
  unit_price: number
  lead_time_days: number
  moq: number
  reliability: number
  score: number
  score_breakdown?: Record<string, unknown>
}

export type InventoryDetailOut = {
  item: InventoryItemOut
  forecast?: ForecastDetailOut
  movements: MovementOut[]
  supplier_options?: SupplierOptionOut[]
}

export type SalesDailyPoint = { date: string; qty: number; was_stockout?: boolean }

export type StockCountOut = {
  id: string
  location_id: string
  status: string
  created_at?: string
}

export type StockCountItemOut = {
  count_id?: string
  product_id: string
  system_qty: number
  counted_qty: number
  variance: number
}

export type StockCountSubmitOut = {
  id: string
  status: string
  items_count?: number
  pending_action_ids?: string[]
  /** alias lama (mock) */
  pending_actions?: Array<Record<string, unknown>>
}

/** GET /inventory */
export function listInventory(filters: {
  branch_id?: string
  category_id?: string
  location_id?: string
  location_type?: string
  status?: string
  q?: string
  page?: number
  limit?: number
} = {}) {
  return http<ListResponse<InventoryItemOut>>(`/inventory?${qs({ limit: 100, ...filters })}`)
}

/** GET /inventory/:product_id/:location_id */
export function getInventoryDetail(productId: string, locationId: string) {
  return http<InventoryDetailOut>(
    `/inventory/${encodeURIComponent(productId)}/${encodeURIComponent(locationId)}`,
  )
}

/** GET /stock-movements */
export function listStockMovements(filters: {
  product_id?: string
  location_id?: string
  type?: string
  from?: string
  to?: string
  page?: number
  limit?: number
} = {}) {
  return http<ListResponse<MovementOut>>(`/stock-movements?${qs({ limit: 100, ...filters })}`)
}

/** GET /sales/daily */
export function getSalesDaily(filters: { product_id?: string; branch_id?: string; days?: number } = {}) {
  return http<{ data: SalesDailyPoint[] }>(`/sales/daily?${qs({ days: 28, ...filters })}`)
}

/** POST /stock-counts (M, I) — buat sesi hitung fisik */
export function createStockCount(locationId: string) {
  return http<StockCountOut>('/stock-counts', {
    method: 'POST',
    body: { location_id: locationId },
  })
}

/** POST /stock-counts/:id/items (M, I) */
export function addStockCountItem(countId: string, productId: string, countedQty: number) {
  return http<StockCountItemOut>(`/stock-counts/${encodeURIComponent(countId)}/items`, {
    method: 'POST',
    body: { product_id: productId, counted_qty: countedQty },
  })
}

/** POST /stock-counts/:id/submit (M, I) — selisih membuat pending approval stock_adjustment */
export function submitStockCount(countId: string) {
  return http<StockCountSubmitOut>(`/stock-counts/${encodeURIComponent(countId)}/submit`, { method: 'POST' })
}
