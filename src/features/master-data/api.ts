import { masterService, type ProductOut } from '../../services/jagarak'
import type { Branch, Product, Supplier } from '../../types/models'

type ListFilters = { q?: string; page?: number; limit?: number }

export type Location = {
  id: string
  branch_id?: string
  branchId?: string
  type?: string
  name: string
}

export type Category = {
  id: string
  name: string
  sector_id?: string
  stock_method?: string
  service_level?: number
  default_lead_time_days?: number
  pack_size?: number
  moq?: number
  po_threshold?: number
}

export type Sector = { id: string; name: string }

export async function getBranches(filters: ListFilters = {}) {
  return (await masterService.listBranches(filters)).data as Array<Branch & { code?: string }>
}

export async function getProducts(filters: ListFilters & { category?: string } = {}) {
  const rows = (await masterService.listProducts(filters)).data as ProductOut[]
  return rows.map((product): Product => ({
    id: product.id,
    sku: product.sku,
    name: product.name,
    category: product.category ?? '',
    unit: product.unit ?? '',
  }))
}

export async function getSuppliers(filters: ListFilters = {}) {
  const rows = (await masterService.listSuppliers(filters)).data
  return rows.map((supplier): Supplier => ({
    id: supplier.id,
    code: supplier.code,
    name: supplier.name,
    reliability: supplier.reliability_score ?? 0,
    leadTimeDays: supplier.default_lead_time_days ?? 0,
    minimumOrder: supplier.minimum_order,
  }))
}

/** Dokumen 4.2: Daftar lokasi (warehouse / backroom / shelf). */
export async function getLocations(filters: ListFilters = {}) {
  return (await masterService.listLocations(filters)).data
}

/** Dokumen 4.2: Daftar kategori beserta parameter ROP. */
export async function getCategories(filters: ListFilters = {}) {
  return (await masterService.listCategories(filters)).data
}

/** Dokumen 4.2: Daftar sektor (opsional). */
export async function getSectors() {
  return (await masterService.listSectors()).data
}

/** Dokumen 4.2: Ubah parameter kategori (ops_manager). */
export function updateCategory(
  id: string,
  body: Partial<Pick<Category, 'service_level' | 'default_lead_time_days' | 'pack_size' | 'moq' | 'po_threshold'>>,
) {
  return masterService.updateCategory(id, body)
}

/** Dokumen 4.2: Simulasi dampak perubahan ROP tanpa menyimpan (ops_manager). */
export function previewCategory(id: string, body: Record<string, unknown>) {
  return masterService.previewCategory(id, body)
}

/** Dokumen 4.2: Tambah / ubah produk & supplier (ops_manager). */
export const createProduct = masterService.createProduct
export const updateProduct = masterService.updateProduct
export const createSupplier = masterService.createSupplier
export const updateSupplier = masterService.updateSupplier
