import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type TransferItemOut = {
  product_id: string
  product_name?: string
  product_sku?: string
  qty?: number
  qty_ordered?: number
  qty_received?: number
}

export type TransferOut = {
  id: string
  from_location_id?: string
  from_location_name?: string
  to_location_id?: string
  to_location_name?: string
  to_branch_id?: string | null
  status: string
  action_id?: string | null
  items?: TransferItemOut[]
  created_at?: string
  /** alias lama (mock) */
  transfer_number?: string
  eta?: string | null
  product_id?: string
  product_name?: string
  qty?: number
  qty_received?: number
  [key: string]: unknown
}

export type DispatchTransferOut = { id: string; status: string; items_count?: number }
export type ReceiveTransferOut = {
  id: string
  status: string
  items?: Array<{ product_id: string; qty_received: number; new_on_hand?: number }>
  [key: string]: unknown
}

/** GET /transfers (M, W, P, S; store_staff otomatis difilter) */
export function listTransfers(filters: { status?: string; page?: number; limit?: number } = {}) {
  return http<ListResponse<TransferOut>>(`/transfers?${qs({ limit: 100, ...filters })}`)
}

/** POST /transfers/:id/dispatch (W) — status → in_transit */
export function dispatchTransfer(transferId: string) {
  return http<DispatchTransferOut>(`/transfers/${encodeURIComponent(transferId)}/dispatch`, { method: 'POST' })
}

/** POST /transfers/:id/receive (S, cabang sendiri) */
export function receiveTransfer(
  transferId: string,
  items: Array<{ product_id?: string; qty_received: number }>,
) {
  return http<ReceiveTransferOut>(`/transfers/${encodeURIComponent(transferId)}/receive`, {
    method: 'POST',
    body: { items },
  })
}
