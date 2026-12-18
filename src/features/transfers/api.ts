import { apiRequest } from '../../lib/api-client'
import type { ListResponse } from '../../types/api'
import type { StockTransfer } from '../../types/models'

export async function getTransfers(filters: { status?: string; page?: number; limit?: number } = {}) {
  const query = new URLSearchParams({ limit: String(filters.limit ?? 100) })
  if (filters.status) query.set('status', filters.status)
  if (filters.page) query.set('page', String(filters.page))
  const response = await apiRequest<ListResponse<unknown>>(`/transfers?${query}`)
  return response.data.map((value): StockTransfer => {
    if (!value || typeof value !== 'object') throw new Error('Format data transfer dari backend tidak valid.')
    if ('fromBranch' in value) return value as StockTransfer

    const item = value as {
      id: string
      transfer_number: string
      product_sku?: string
      product_id: string
      product_name: string
      from_location_name: string
      to_location_name: string
      qty: number
      status: string
      eta?: string | null
    }
    return {
      id: item.transfer_number,
      backendId: item.id,
      fromBranch: item.from_location_name,
      toBranch: item.to_location_name,
      status:
        item.status === 'received' || item.status === 'cancelled' || item.status === 'pending'
          ? item.status
          : 'in_transit',
      expectedAt: item.eta ?? undefined,
      items: [{ sku: item.product_sku ?? item.product_id, product: item.product_name, quantity: item.qty }],
    }
  })
}

export async function receiveTransfer(id: string) {
  const transfers = await getTransfers()
  const transfer = transfers.find((item) => item.id === id)
  if (!transfer) throw new Error(`Transfer ${id} tidak ditemukan.`)
  return apiRequest<unknown>(`/transfers/${encodeURIComponent(transfer.backendId ?? transfer.id)}/receive`, {
    method: 'POST',
    body: {},
  })
}