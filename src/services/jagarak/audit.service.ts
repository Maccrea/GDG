import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type AuditLogOut = {
  id: string
  run_id?: string | null
  snapshot_id?: string | null
  actor_type?: string
  actor_id?: string | null
  actor_role?: string
  action: string
  entity?: string
  entity_id?: string | null
  meta_json?: Record<string, unknown>
  created_at: string
  /** alias lama (mock) */
  actor?: string
  entity_type?: string
  details?: Record<string, unknown>
  [key: string]: unknown
}

/** GET /audit-logs (M, I, P) */
export function listAuditLogs(filters: {
  actor?: string
  entity?: string
  run_id?: string
  from?: string
  to?: string
  page?: number
  limit?: number
} = {}) {
  return http<ListResponse<AuditLogOut>>(`/audit-logs?${qs({ limit: 100, ...filters })}`)
}
