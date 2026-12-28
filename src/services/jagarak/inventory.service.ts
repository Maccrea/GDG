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
  min?: number
  max?: number
  safety_stock?: number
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

export function getInventoryDetail(productId: string, locationId: string) {
  return http<InventoryDetailOut>(
    `/inventory/${encodeURIComponent(productId)}/${encodeURIComponent(locationId)}`,
  )
}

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

export function getSalesDaily(filters: { product_id?: string; branch_id?: string; days?: number } = {}) {
  return http<{ data: SalesDailyPoint[] }>(`/sales/daily?${qs({ days: 28, ...filters })}`)
}