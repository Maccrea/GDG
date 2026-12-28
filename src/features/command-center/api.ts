import { agentService, dashboardService } from '../../services/jagarak'
import type { DashboardSummary, UserProfile } from '../../types/models'
import type { AgentRun, DivisionKey, DivisionReport, RunBrief } from '../../types/agent'
import type { BackendNotification, BackendNotificationList } from '../notifications/api'

export type { BackendNotification, BackendNotificationList }

export type BranchHealthSummary = {
  branchId: string
  name: string
  total: number
  ok: number
  low: number
  critical: number
  stockout: number
  overstock: number
  health: number
}

export async function getDashboardSummary(): Promise<DashboardSummary & { branchHealth: BranchHealthSummary[] }> {
  const summary = await dashboardService.getDashboardSummary()
  return {
    stockout: summary.stockout_count ?? 0,
    low: (summary.critical_count ?? 0) + (summary.low_count ?? 0),
    overstock: summary.overstock_count ?? 0,
    pendingApprovals: summary.pending_approvals ?? 0,
    openPurchaseOrders: summary.open_pos ?? 0,
    branchHealth: (summary.branch_health ?? []).map((row) => ({
      branchId: row.branch_id,
      name: row.branch_name,
      total: row.total_skus,
      ok: row.ok_count,
      low: row.low_count,
      critical: row.critical_count,
      stockout: row.stockout_count,
      overstock: row.overstock_count,
      health: row.health_score,
    })),
  }
}

export type StartedRun = {
  run: AgentRun
  snapshotId?: string
}

export async function createAgentRun(
  goal: string,
  trigger: 'manual' | 'simulation' = 'manual',
  frozenSnapshotId?: string,
): Promise<StartedRun> {
  const apiTrigger: 'manual' | 'schedule' | 'chat' | 'event' = trigger === 'simulation' ? 'manual' : trigger
  const result = await agentService.createAgentRun({
    goal,
    trigger: apiTrigger,
    ...(frozenSnapshotId ? { scope: { branch_id: null } } : {}),
  })
  const runId = result.run_id ?? result.runId
  const snapshotId = result.snapshot_id
  if (!runId) {
    throw new Error('Response pembuatan run dari backend tidak valid.')
  }
  const run: AgentRun = {
    id: runId,
    goal,
    trigger: trigger === 'simulation' ? 'simulation' : 'manual',
    status: (result.status as AgentRun['status']) ?? 'queued',
    startedAt: new Date().toISOString(),
    steps: [],
    snapshotId,
  }
  return { run, snapshotId }
}

export function cancelAgentRun(runId: string) {
  return agentService.cancelAgentRun(runId)
}

export function closeAgentRun(runId: string) {
  return agentService.closeAgentRun(runId)
}

export function getRunDivisions(runId: string) {
  return agentService.getRunDivisions(runId)
}

export function getMyTasks(filters: { status?: string; page?: number; limit?: number } = {}) {
  return agentService.listMyTasks(filters)
}

export function completeTask(taskId: string, body?: Record<string, unknown>) {
  return agentService.completeTask(taskId, body)
}

export function getBrief(runId: string) {
  return agentService.getBrief(runId)
}

export function getBriefItem(itemId: string) {
  return agentService.getBriefItem(itemId)
}

export function sendBriefToTelegram(runId: string) {
  return agentService.sendBriefToTelegram(runId)
}



export function simulateScenario(scenario: string) {
  return agentService.simulateScenario(scenario)
}

export function resetSimulation() {
  return agentService.resetSimulation()
}

export type DelegatedDivision = {
  division: DivisionKey
  label?: string
  agent?: string
  owner?: UserProfile | { id?: string; name?: string; role?: string }
  status?: DivisionReport['status']
  summary?: string
  findings?: string[]
}

export type SynthesisResult = {
  brief?: RunBrief
  conflicts?: RunBrief['conflicts']
}


