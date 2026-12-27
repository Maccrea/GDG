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
    // Skor kesehatan per cabang dari backend (GET /dashboard/summary → branch_health).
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

/**
 * Langkah 1 flow: Manajer menekan "Mulai analisis" -> backend membuat run
 * dan membekukan snapshot_id (inventory snapshot). snapshot_id dikembalikan
 * ke UI agar semua divisi (langkah 2-3) bisa dibuktikan bekerja pada snapshot yang sama.
 */
export async function createAgentRun(
  goal: string,
  trigger: 'manual' | 'simulation' = 'manual',
  frozenSnapshotId?: string,
): Promise<StartedRun> {
  // Spesifikasi v2: trigger hanya 'manual' | 'schedule' | 'chat' | 'event' (bukan 'simulation').
  // Simulasi lonjakan tetap memakai trigger 'manual' — skenario demand spike sudah dijalankan terpisah.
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

/** Dokumen 4.4: Menutup run berstatus executing; tugas terbuka menjadi expired. */
export function closeAgentRun(runId: string) {
  return agentService.closeAgentRun(runId)
}

/** Dokumen 4.4: Laporan 4 divisi untuk sebuah run. */
export function getRunDivisions(runId: string) {
  return agentService.getRunDivisions(runId)
}

/** Dokumen 4.1: Daftar "Tugasmu" (field_tasks) sesuai role & cabang. */
export function getMyTasks(filters: { status?: string; page?: number; limit?: number } = {}) {
  return agentService.listMyTasks(filters)
}

/** Dokumen 4.1: Selesaikan tugas lapangan (mis. fill_shelf). */
export function completeTask(taskId: string, body?: Record<string, unknown>) {
  return agentService.completeTask(taskId, body)
}

/** Dokumen 4.4: Brief per kategori + konflik + evidence. */
export function getBrief(runId: string) {
  return agentService.getBrief(runId)
}

/** Dokumen 4.4: Detail satu item Brief. */
export function getBriefItem(itemId: string) {
  return agentService.getBriefItem(itemId)
}

/** Dokumen 4.4: Kirim ringkasan Brief manual ke Telegram. */
export function sendBriefToTelegram(runId: string) {
  return agentService.sendBriefToTelegram(runId)
}

/** Dokumen 4.4: Status 4 agen & daftar tool yang dikunci. */
export function getAgents() {
  return agentService.listAgents()
}

export function simulateScenario(scenario: string) {
  return agentService.simulateScenario(scenario)
}

/** Dokumen 4.7: POST /dev/simulate/reset — kembalikan data seed. */
export function resetSimulation() {
  return agentService.resetSimulation()
}

/** Penugasan 4 divisi paralel (langkah 2-3) — dipakai bila backend menyediakan payload delegated_divisions. */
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

export type InventorySnapshot = {
  snapshot_id: string
  frozen_at: string
  position_count: number
  data: Array<{
    product_id: string
    product_sku: string
    product_name: string
    location_id: string
    location_name: string
    location_type?: string
    branch_name?: string
    on_hand: number
    rop: number
    status: string
  }>
}

/** Langkah 1: membaca snapshot stok yang dibekukan (semua divisi membaca snapshot ini). */
export function getInventorySnapshot(snapshotId: string) {
  return agentService.getInventorySnapshot(snapshotId)
}
