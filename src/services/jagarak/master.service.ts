import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type PageFilters = { q?: string; page?: number; limit?: number }

export type BranchOut = { id: string; code?: string; name: string; city?: string; address?: string }
export type LocationOut = { id: string; branch_id?: string; type?: string; name: string }
export type SectorOut = { id: string; name: string }
export type CategoryOut = {
  id: string
  sector_id?: string
  name: string
  stock_method?: string
  service_level?: number
  default_lead_time_days?: number
  pack_size?: number
  moq?: number
  po_threshold?: number
}
export type ProductOut = {
  id: string
  sku: string
  name: string
  category_id?: string
  category?: string
  unit?: string
  cost_price?: number
  sell_price?: number
  pack_size?: number
  unit_price?: number
}
export type SupplierOut = {
  id: string
  code?: string
  name: string
  contact_email?: string
  phone?: string
  reliability_score?: number
  default_lead_time_days?: number
  minimum_order?: number
}

export type CategoryUpdateIn = Partial<
  Pick<CategoryOut, 'name' | 'stock_method' | 'service_level' | 'default_lead_time_days' | 'pack_size' | 'moq' | 'po_threshold'>
>

export type CategoryPreviewOut = {
  category_id: string
  simulated_params: Record<string, unknown>
  affected_shelf_items: number
  avg_rop_before: number
  avg_rop_after: number
  status_changes_count: number
  status_changes: Array<{
    product_id: string
    product_name: string
    location_id: string
    old_rop: number
    new_rop: number
    old_status: string
    new_status: string
  }>
}

export type CategoryUpdateOut = CategoryOut & { recalculated_inventory?: number }

export type ProductIn = {
  sku: string
  name: string
  category_id: string
  unit?: string
  cost_price: number
  sell_price: number
}

export type SupplierIn = { name: string; reliability_score?: number }

/** GET /branches */
export function listBranches(filters: PageFilters = {}) {
  return http<ListResponse<BranchOut>>(`/branches?${qs({ limit: 100, ...filters })}`)
}

/** GET /locations */
export function listLocations(filters: PageFilters & { branch_id?: string; type?: string } = {}) {
  return http<ListResponse<LocationOut>>(`/locations?${qs({ limit: 100, ...filters })}`)
}

/** GET /products */
export function listProducts(filters: PageFilters & { category_id?: string; category?: string } = {}) {
  return http<ListResponse<ProductOut>>(`/products?${qs({ limit: 100, ...filters })}`)
}

/** GET /suppliers */
export function listSuppliers(filters: PageFilters = {}) {
  return http<ListResponse<SupplierOut>>(`/suppliers?${qs({ limit: 100, ...filters })}`)
}

/** GET /categories */
export function listCategories(filters: PageFilters & { sector_id?: string } = {}) {
  return http<ListResponse<CategoryOut>>(`/categories?${qs({ limit: 100, ...filters })}`)
}

/** GET /sectors */
export function listSectors(filters: PageFilters = {}) {
  return http<ListResponse<SectorOut>>(`/sectors?${qs({ limit: 100, ...filters })}`)
}

/** POST /categories/:id/preview (M) — simulasi dampak ROP tanpa menyimpan */
export function previewCategory(id: string, body: CategoryUpdateIn) {
  return http<CategoryPreviewOut>(`/categories/${encodeURIComponent(id)}/preview`, {
    method: 'POST',
    body,
  })
}

/** PATCH /categories/:id (M) — ubah parameter kategori */
export function updateCategory(id: string, body: CategoryUpdateIn) {
  return http<CategoryUpdateOut>(`/categories/${encodeURIComponent(id)}`, { method: 'PATCH', body })
}

/** POST /products (M) */
export function createProduct(body: ProductIn) {
  return http<ProductOut>('/products', { method: 'POST', body })
}

/** PATCH /products/:id (M) */
export function updateProduct(id: string, body: Partial<ProductIn>) {
  return http<ProductOut>(`/products/${encodeURIComponent(id)}`, { method: 'PATCH', body })
}

/** POST /suppliers (M) */
export function createSupplier(body: SupplierIn) {
  return http<SupplierOut>('/suppliers', { method: 'POST', body })
}

/** PATCH /suppliers/:id (M) */
export function updateSupplier(id: string, body: Partial<SupplierIn>) {
  return http<SupplierOut>(`/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', body })
}
