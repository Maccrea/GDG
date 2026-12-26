import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type AuditLogOut = Record<string, unknown>

/** 4.7: GET /audit-logs (M, I, P) */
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
