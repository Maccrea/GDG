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
  min?: number
  max?: number
  safety: number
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
  movement_type: string
  qty_delta: number
  balance_after?: number
  reference_type?: string | null
  reference_id?: string | null
  notes?: string | null
  created_by?: string
  created_at: string
}

export type ForecastDetailOut = {
  avg_daily: number
  sigma: number
  safety_stock: number
  rop: number
  target_max: number
  forecast_14d: number
  days_to_stockout: number
  formula_note: string
}

export type InventoryDetailOut = {
  item: InventoryItemOut
  forecast?: ForecastDetailOut
  movements: MovementOut[]
  supplier_options?: Array<Record<string, unknown>>
}

export type SalesDailyPoint = { date: string; qty: number; was_stockout?: boolean }

/** 4.3: GET /inventory */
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

/** 4.3: GET /inventory/:product_id/:location_id */
export function getInventoryDetail(productId: string, locationId: string) {
  return http<InventoryDetailOut>(
    `/inventory/${encodeURIComponent(productId)}/${encodeURIComponent(locationId)}`,
  )
}

/** 4.3: GET /stock-movements */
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

/** 4.3: GET /sales/daily */
export function getSalesDaily(filters: { product_id?: string; branch_id?: string; days?: number } = {}) {
  return http<{ data: SalesDailyPoint[] }>(`/sales/daily?${qs({ days: 28, ...filters })}`)
}

/** 4.3: POST /stock-counts (M, I) — buat sesi hitung fisik */
export function createStockCount(locationId: string) {
  return http<{ id: string; status?: string; location_id?: string; created_at?: string }>('/stock-counts', {
    method: 'POST',
    body: { location_id: locationId },
  })
}

/** 4.3: POST /stock-counts/:id/items (M, I) */
export function addStockCountItem(countId: string, productId: string, countedQty: number) {
  return http<unknown>(`/stock-counts/${encodeURIComponent(countId)}/items`, {
    method: 'POST',
    body: { product_id: productId, counted_qty: countedQty },
  })
}

/** 4.3: POST /stock-counts/:id/submit (M, I) — selisih membuat pending_actions stock_adjustment */
export function submitStockCount(countId: string) {
  return http<unknown>(`/stock-counts/${encodeURIComponent(countId)}/submit`, { method: 'POST' })
}
