import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type ApprovalOut = Record<string, unknown>

/** 4.5: GET /approvals (M, P; P hanya item sesuai can_decide) */
export function listApprovals(filters: { status?: string; run_id?: string; page?: number; limit?: number } = {}) {
  return http<ListResponse<ApprovalOut>>(`/approvals?${qs({ status: 'pending', limit: 100, ...filters })}`)
}

/** 4.5: GET /approvals/:id (M, P) */
export function getApproval(id: string) {
  return http<ApprovalOut>(`/approvals/${encodeURIComponent(id)}`)
}

/** 4.5: POST /approvals/:id/approve (M, P) — eksekusi, audit, field_tasks */
export function approveApproval(id: string, note?: string) {
  return http<unknown>(`/approvals/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    body: note ? { note } : undefined,
  })
}

/** 4.5: POST /approvals/:id/modify (M, P) — ubah payload lalu eksekusi */
export function modifyApproval(id: string, payload: Record<string, unknown>, note?: string) {
  return http<unknown>(`/approvals/${encodeURIComponent(id)}/modify`, {
    method: 'POST',
    body: { payload, note },
  })
}

/** 4.5: POST /approvals/:id/reject (M, P) — reason wajib, tolak tanpa replan */
export function rejectApproval(id: string, reason: string) {
  return http<unknown>(`/approvals/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    body: { reason },
  })
}
