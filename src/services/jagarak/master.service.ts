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

/** 4.2 Master Data: GET /branches */
export function listBranches(filters: PageFilters = {}) {
  return http<ListResponse<BranchOut>>(`/branches?${qs({ limit: 100, ...filters })}`)
}

/** 4.2: GET /locations */
export function listLocations(filters: PageFilters = {}) {
  return http<ListResponse<LocationOut>>(`/locations?${qs({ limit: 100, ...filters })}`)
}

/** 4.2: GET /products */
export function listProducts(filters: PageFilters & { category_id?: string; category?: string } = {}) {
  return http<ListResponse<ProductOut>>(`/products?${qs({ limit: 100, ...filters })}`)
}

/** 4.2: GET /suppliers */
export function listSuppliers(filters: PageFilters = {}) {
  return http<ListResponse<SupplierOut>>(`/suppliers?${qs({ limit: 100, ...filters })}`)
}

/** 4.2: GET /categories */
export function listCategories(filters: PageFilters = {}) {
  return http<ListResponse<CategoryOut>>(`/categories?${qs({ limit: 100, ...filters })}`)
}

/** 4.2: GET /sectors */
export function listSectors(filters: PageFilters = {}) {
  return http<ListResponse<SectorOut>>(`/sectors?${qs({ limit: 100, ...filters })}`)
}

/** 4.2: PATCH /categories/:id (M) — ubah parameter kategori */
export function updateCategory(
  id: string,
  body: Partial<Pick<CategoryOut, 'service_level' | 'default_lead_time_days' | 'pack_size' | 'moq' | 'po_threshold'>>,
) {
  return http<CategoryOut>(`/categories/${encodeURIComponent(id)}`, { method: 'PATCH', body })
}

/** 4.2: POST /categories/:id/preview (M) — simulasi dampak ROP tanpa menyimpan */
export function previewCategory(id: string, body: Record<string, unknown>) {
  return http<Record<string, unknown>>(`/categories/${encodeURIComponent(id)}/preview`, {
    method: 'POST',
    body,
  })
}

/** 4.2: POST /products (M) */
export function createProduct(body: Partial<ProductOut>) {
  return http<ProductOut>('/products', { method: 'POST', body })
}

/** 4.2: PATCH /products/:id (M) */
export function updateProduct(id: string, body: Partial<ProductOut>) {
  return http<ProductOut>(`/products/${encodeURIComponent(id)}`, { method: 'PATCH', body })
}

/** 4.2: POST /suppliers (M) */
export function createSupplier(body: Partial<SupplierOut>) {
  return http<SupplierOut>('/suppliers', { method: 'POST', body })
}

/** 4.2: PATCH /suppliers/:id (M) */
export function updateSupplier(id: string, body: Partial<SupplierOut>) {
  return http<SupplierOut>(`/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', body })
}
