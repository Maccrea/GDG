import { http } from './http'

export type BranchHealth = {
  branch_id: string
  branch_name: string
  total_skus: number
  ok_count: number
  low_count: number
  critical_count: number
  stockout_count: number
  overstock_count: number
  health_score: number
}

export type DashboardSummaryOut = {
  stockout_count: number
  critical_count: number
  low_count: number
  overstock_count: number
  ok_count: number
  pending_approvals: number
  open_pos: number
  branch_filter?: string | null
  branch_health: BranchHealth[]
}

/** GET /dashboard/summary (Semua; store_staff difilter cabang di backend) */
export function getDashboardSummary() {
  return http<DashboardSummaryOut>('/dashboard/summary')
}
