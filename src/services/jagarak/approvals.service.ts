import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type ApprovalStatus = 'pending' | 'approved' | 'modified' | 'rejected' | 'expired'

export type ApprovalOut = {
  id: string
  run_id?: string | null
  brief_item_id?: string | null
  action_type: string
  payload_json?: Record<string, unknown>
  risk?: string
  required_role?: string
  status: ApprovalStatus | string
  decided_by?: string | null
  decision_note?: string | null
  decided_at?: string | null
  expires_at?: string | null
  idempotency_key?: string | null
  /** alias lama (mock) */
  payload?: Record<string, unknown>
  modified_payload?: Record<string, unknown> | null
  title?: string
  reasoning?: string
  evidence?: unknown[]
}

export type ApprovalDecisionOut = {
  status: string
  result?: Record<string, unknown> | null
  approval?: ApprovalOut
  approval_id?: string
}

/** GET /approvals (M, P; P hanya item sesuai can_decide) */
export function listApprovals(filters: { status?: string; run_id?: string; page?: number; limit?: number } = {}) {
  return http<ListResponse<ApprovalOut>>(`/approvals?${qs({ status: 'pending', limit: 100, ...filters })}`)
}

/** GET /approvals/:id (M, P) */
export function getApproval(id: string) {
  return http<ApprovalOut>(`/approvals/${encodeURIComponent(id)}`)
}

/** POST /approvals/:id/approve (M, P) — eksekusi, audit, field_tasks */
export function approveApproval(id: string, note?: string) {
  return http<ApprovalDecisionOut>(`/approvals/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    body: note ? { note } : undefined,
  })
}

/** POST /approvals/:id/modify (M, P) — ubah payload lalu eksekusi */
export function modifyApproval(id: string, payload: Record<string, unknown>, note?: string) {
  return http<ApprovalDecisionOut>(`/approvals/${encodeURIComponent(id)}/modify`, {
    method: 'POST',
    body: { payload, note },
  })
}

/** POST /approvals/:id/reject (M, P) — reason wajib, tolak tanpa replan */
export function rejectApproval(id: string, reason: string) {
  return http<ApprovalDecisionOut>(`/approvals/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    body: { reason },
  })
}
