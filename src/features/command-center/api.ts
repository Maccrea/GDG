import { apiRequest } from '../../lib/api-client'
import type { DashboardSummary } from '../../types/models'
import type { AgentRun } from '../../types/agent'

type BackendDashboardSummary = {
  stockout_count: number
  critical_count: number
  low_count: number
  overstock_count: number
  pending_approvals: number
  open_pos: number
}

export function getDashboardSummary() {
  return apiRequest<DashboardSummary | BackendDashboardSummary>('/dashboard/summary').then((summary): DashboardSummary => {
    if ('stockout' in summary) return summary
    return {
      stockout: summary.stockout_count ?? 0,
      low: (summary.critical_count ?? 0) + (summary.low_count ?? 0),
      overstock: summary.overstock_count ?? 0,
      pendingApprovals: summary.pending_approvals ?? 0,
      openPurchaseOrders: summary.open_pos ?? 0,
    }
  })
}

export async function createAgentRun(goal: string, trigger: 'manual' | 'simulation' = 'manual') {
  const result = await apiRequest<{
    run_id?: string
    status?: AgentRun['status']
    data?: AgentRun
  }>('/agent/runs', {
    method: 'POST',
    body: { goal, trigger },
  })
  if (result.data) return result.data
  if (!result.run_id || !result.status) {
    throw new Error('Response pembuatan run dari backend tidak valid.')
  }
  return {
    id: result.run_id,
    goal,
    trigger,
    status: result.status,
    startedAt: new Date().toISOString(),
    steps: [],
  } satisfies AgentRun
}

export async function cancelAgentRun(runId: string) {
  return apiRequest<{ status: string }>(`/agent/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' })
}

export function simulateScenario(scenario: string) {
  return apiRequest<{ ok: boolean; scenario: string }>('/dev/simulate', { method: 'POST', body: { scenario } })
}