import { apiRequest } from '../../lib/api-client'
import type { ListResponse } from '../../types/api'
import type { Branch, Product, Supplier } from '../../types/models'

type ListFilters = { q?: string; page?: number; limit?: number }

function queryString(filters: ListFilters) {
  const query = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== '') query.set(key, String(value))
  })
  return query.toString()
}

export async function getBranches(filters: ListFilters = {}) {
  const query = queryString({ limit: 100, ...filters })
  const response = await apiRequest<ListResponse<Branch & { code?: string }>>(`/branches?${query}`)
  return response.data.map((branch) => ({ ...branch, id: branch.code ?? branch.id }))
}

export async function getProducts(filters: ListFilters & { category?: string } = {}) {
  const query = queryString({ limit: 100, ...filters })
  return (await apiRequest<ListResponse<Product>>(`/products?${query}`)).data
}

export async function getSuppliers(filters: ListFilters = {}) {
  const query = queryString({ limit: 100, ...filters })
  const response = await apiRequest<ListResponse<{
    id: string
    code?: string
    name: string
    reliability_score?: number
    default_lead_time_days?: number
    reliability?: number
    leadTimeDays?: number
    minimumOrder?: number
  }>>(`/suppliers?${query}`)
  return response.data.map((supplier): Supplier => {
    if (supplier.reliability !== undefined && supplier.leadTimeDays !== undefined) {
      return supplier as Supplier
    }
    return {
      id: supplier.code ?? supplier.id,
      name: supplier.name,
      reliability: supplier.reliability_score ?? 0,
      leadTimeDays: supplier.default_lead_time_days ?? 0,
    }
  })
}