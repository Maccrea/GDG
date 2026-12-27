import { transfersService } from '../../services/jagarak'
import type { StockTransfer } from '../../types/models'

type BackendTransferItem = {
  product_id: string
  product_sku?: string
  product_name?: string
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
  const response = await transfersService.listTransfers({ limit: 100, ...filters })
  return response.data.map((value): StockTransfer => {
    const item = value as {
      id: string
      transfer_number?: string
      items?: BackendTransferItem[]
      product_sku?: string
      product_id?: string
      product_name?: string
      from_location_name?: string
      to_location_name?: string
      from_location_id?: string
      to_location_id?: string
      to_branch_id?: string | null
      qty?: number
      qty_received?: number
      status: string
      eta?: string | null
      created_at?: string | null
    }
    const items: BackendTransferItem[] = item.items ?? [
      {
        product_id: item.product_id ?? '',
        product_sku: item.product_sku,
        product_name: item.product_name,
        qty: item.qty,
        qty_received: item.qty_received,
      },
    ]
    return {
      id: item.transfer_number ?? item.id,
      backendId: item.id,
      fromBranch: item.from_location_name ?? item.from_location_id ?? 'Gudang Pusat',
      toBranch: item.to_location_name ?? item.to_location_id ?? 'Cabang tujuan',
      toBranchId: item.to_branch_id ?? undefined,
      status: mapTransferStatus(item.status),
      expectedAt: item.eta ?? undefined,
      createdAt: item.created_at ?? undefined,
      items: items.map((transferItem) => ({
        productId: transferItem.product_id,
        sku: transferItem.product_sku ?? transferItem.product_id,
        product: transferItem.product_name ?? transferItem.product_id,
        quantity: transferItem.qty_ordered ?? transferItem.qty ?? 0,
        received: transferItem.qty_received ?? 0,
      })),
    }
  })
}

export async function receiveTransfer(id: string) {
  const transfers = await getTransfers()
  const transfer = transfers.find((item) => item.id === id || item.backendId === id)
  if (!transfer) throw new Error(`Transfer ${id} tidak ditemukan.`)
  const items = transfer.items.map((item) => {
    if (!item.productId) throw new Error(`ID produk untuk ${item.product} tidak tersedia.`)
    const quantity = item.quantity - (item.received ?? 0)
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error(`Sisa kuantitas transfer untuk ${item.product} tidak valid.`)
    }
    return { product_id: item.productId, qty_received: quantity }
  })
  return transfersService.receiveTransfer(transfer.backendId ?? transfer.id, items)
}

/** Dokumen 4.6: Ekspedisi pengiriman transfer (warehouse_staff). Status -> in_transit. */
export async function dispatchTransfer(id: string) {
  const transfers = await getTransfers()
  const transfer = transfers.find((item) => item.id === id || item.backendId === id)
  if (!transfer) throw new Error(`Transfer ${id} tidak ditemukan.`)
  return transfersService.dispatchTransfer(transfer.backendId ?? transfer.id)
}