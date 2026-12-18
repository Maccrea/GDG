import { apiRequest } from '../../lib/api-client'
import type { ListResponse } from '../../types/api'
import type { StockTransfer } from '../../types/models'

type BackendTransferItem = {
  product_id: string
  product_sku?: string
  product_name: string
  qty?: number
  qty_ordered?: number
  qty_received?: number
}

function mapTransferStatus(status: string): StockTransfer['status'] {
  switch (status) {
    case 'pending':
    case 'proposed':
      return 'proposed'
    case 'approved':
    case 'picking':
    case 'packed':
    case 'in_transit':
    case 'received':
    case 'cancelled':
      return status
    default:
      throw new Error(`Status transfer dari backend tidak dikenal: ${status}`)
  }
}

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
      items?: BackendTransferItem[]
      product_sku?: string
      product_id: string
      product_name: string
      from_location_name: string
      to_location_name: string
      from_location_id?: string
      to_location_id?: string
      qty?: number
      status: string
      eta?: string | null
    }
    const items = item.items ?? [
      {
        product_id: item.product_id,
        product_sku: item.product_sku,
        product_name: item.product_name,
        qty: item.qty,
      },
    ]
    return {
      id: item.transfer_number,
      backendId: item.id,
      fromBranch: item.from_location_name,
      toBranch: item.to_location_name,
      status: mapTransferStatus(item.status),
      expectedAt: item.eta ?? undefined,
      items: items.map((transferItem) => ({
        productId: transferItem.product_id,
        sku: transferItem.product_sku ?? transferItem.product_id,
        product: transferItem.product_name,
        quantity: transferItem.qty_ordered ?? transferItem.qty ?? 0,
        received: transferItem.qty_received ?? 0,
      })),
    }
  })
}

export async function receiveTransfer(id: string) {
  const transfers = await getTransfers()
  const transfer = transfers.find((item) => item.id === id)
  if (!transfer) throw new Error(`Transfer ${id} tidak ditemukan.`)
  const items = transfer.items.map((item) => {
    if (!item.productId) throw new Error(`ID produk untuk ${item.product} tidak tersedia.`)
    const quantity = item.quantity - (item.received ?? 0)
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error(`Sisa kuantitas transfer untuk ${item.product} tidak valid.`)
    }
    return { product_id: item.productId, qty_received: quantity }
  })
  return apiRequest<unknown>(`/transfers/${encodeURIComponent(transfer.backendId ?? transfer.id)}/receive`, {
    method: 'POST',
    body: { items },
  })
}