import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type TransferOut = Record<string, unknown>

/** 4.6: GET /transfers (M, W, P, S; store_staff otomatis difilter) */
export function listTransfers(filters: { status?: string; page?: number; limit?: number } = {}) {
  return http<ListResponse<TransferOut>>(`/transfers?${qs({ limit: 100, ...filters })}`)
}

/** 4.6: POST /transfers/:id/dispatch (W) — status → in_transit */
export function dispatchTransfer(transferId: string) {
  return http<unknown>(`/transfers/${encodeURIComponent(transferId)}/dispatch`, { method: 'POST' })
}

/** 4.6: POST /transfers/:id/receive (S, cabang sendiri) */
export function receiveTransfer(
  transferId: string,
  items: Array<{ product_id?: string; qty_received: number }>,
) {
  return http<unknown>(`/transfers/${encodeURIComponent(transferId)}/receive`, {
    method: 'POST',
    body: { items },
  })
}
