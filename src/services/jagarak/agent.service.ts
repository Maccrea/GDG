import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type AgentRunCreateIn = {
  goal: string
  /** v2: manual | schedule | chat | event */
  trigger?: 'manual' | 'schedule' | 'chat' | 'event'
  scope?: { branch_id?: string | null } | null
}

export type AgentRunCreateOut = { run_id: string; snapshot_id?: string; status?: string; runId?: string }

export type AgentRunOut = Record<string, unknown>
export type AgentOut = {
  id?: string
  name: string
  division?: string
  role_title?: string
  allowed_tools?: string[]
  tools?: string[]
  forbidden?: string
  locked?: string[]
}

export type DivisionReportOut = Record<string, unknown>
export type RunDivisionsOut = {
  run_id?: string
  divisions: Partial<Record<'inventory' | 'warehouse' | 'procurement' | 'store' | string, DivisionReportOut[]>>
  /** alias lama (mock) */
  data?: DivisionReportOut[]
}

export type FieldTaskOut = Record<string, unknown>

export type CompleteTaskOut = {
  task?: { id: string; type?: string; status: string }
  moved_qty?: number
  run_completed?: boolean
}

export type NotificationOut = {
  id: string
  message: string
  read_at?: string | null
  created_at: string
}

export type NotificationListOut = { data: NotificationOut[]; meta?: { page: number; limit: number; total: number } }

export type BriefOut = Record<string, unknown>

export type BriefTelegramOut = {
  telegram_log_id?: string
  status?: string
  error?: string | null
  message?: string
  log?: Record<string, unknown>
}

export type SimulateScenarioOut = {
  scenario?: string
  message?: string
  affected?: Array<Record<string, unknown>>
  approval_id?: string | null
  po_id?: string | null
  new_eta?: string | null
  ok?: boolean
}

export type ResetSeedOut = {
  reset?: boolean
  seeded?: boolean
  ok?: boolean
  users?: number
  branches?: number
  locations?: number
  sectors?: number
  categories?: number
  products?: number
  suppliers?: number
  sales_daily_rows?: number
  inventory_rows?: number
}

export type FastForwardOut = { po_shipped?: number; transfers_in_transit?: number; ok?: boolean }

/** POST /agent/runs (M) → 202 { run_id, snapshot_id, status } */
export function createAgentRun(body: AgentRunCreateIn) {
  return http<AgentRunCreateOut>('/agent/runs', { method: 'POST', body })
}

/** GET /agent/runs (M, I, P) */
export function listAgentRuns(filters: { page?: number; limit?: number } = {}) {
  return http<ListResponse<AgentRunOut>>(`/agent/runs?${qs({ limit: 100, ...filters })}`)
}

/** GET /agent/runs/:id (Semua) */
export function getAgentRun(runId: string) {
  return http<AgentRunOut>(`/agent/runs/${encodeURIComponent(runId)}`)
}

/** POST /agent/runs/:id/cancel (M) */
export function cancelAgentRun(runId: string) {
  return http<{ status: string }>(`/agent/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' })
}

/** POST /agent/runs/:id/close (M) — tutup run; tugas terbuka jadi expired */
export function closeAgentRun(runId: string) {
  return http<{
    id?: string
    status: string
    completion_reason?: string
    expired_tasks?: number
    telegram_status?: string
  }>(`/agent/runs/${encodeURIComponent(runId)}/close`, { method: 'POST' })
}

/** GET /agent/runs/:id/divisions (Semua) — laporan 4 divisi */
export function getRunDivisions(runId: string) {
  return http<RunDivisionsOut>(`/agent/runs/${encodeURIComponent(runId)}/divisions`)
}

/** Snapshot stok beku (dipakai UI untuk bukti kerja paralel). */
export function getInventorySnapshot(snapshotId: string) {
  return http<{
    snapshot_id: string
    frozen_at: string
    position_count: number
    data: Array<Record<string, unknown>>
  }>(`/inventory/snapshots/${encodeURIComponent(snapshotId)}`)
}

/** GET /agents (Semua) — daftar agen & tool yang diizinkan/dikunci */
export function listAgents() {
  return http<{ data: AgentOut[] }>('/agents')
}

// ===== Tasks & notifikasi =====

/** GET /me/tasks (Semua; difilter role & branch_id) */
export function listMyTasks(filters: { status?: string; page?: number; limit?: number } = {}) {
  return http<ListResponse<FieldTaskOut>>(`/me/tasks?${qs({ limit: 100, ...filters })}`)
}

/** POST /tasks/:id/complete (sesuai assignee_role) */
export function completeTask(taskId: string, body?: Record<string, unknown>) {
  return http<CompleteTaskOut>(`/tasks/${encodeURIComponent(taskId)}/complete`, { method: 'POST', body })
}

/** GET /notifications (Semua) */
export function listNotifications(unreadOnly?: boolean) {
  return http<NotificationListOut>(`/notifications?${qs({ limit: 50, unread_only: unreadOnly ? 'true' : undefined })}`)
}

/** POST /notifications/:id/read (Semua) */
export function markNotificationRead(id: string) {
  return http<{ id: string; read_at: string }>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' })
}

// ===== Brief Manager =====

/** GET /briefs/:run_id (M, P) — Brief per kategori + konflik + evidence */
export function getBrief(runId: string) {
  return http<BriefOut>(`/briefs/${encodeURIComponent(runId)}`)
}

/** GET /briefs/items/:id (M, P) — detail satu item Brief */
export function getBriefItem(itemId: string) {
  return http<BriefOut>(`/briefs/items/${encodeURIComponent(itemId)}`)
}

/** POST /briefs/:run_id/telegram (M, P) — kirim ringkasan Brief manual ke Telegram */
export function sendBriefToTelegram(runId: string) {
  return http<BriefTelegramOut>(`/briefs/${encodeURIComponent(runId)}/telegram`, { method: 'POST' })
}

// ===== Demo tools =====

/** POST /dev/simulate (M) */
export function simulateScenario(scenario: 'demand_spike' | 'supplier_delay' | 'short_delivery' | string) {
  return http<SimulateScenarioOut>('/dev/simulate', {
    method: 'POST',
    body: { scenario },
  })
}

/** POST /dev/simulate/reset (M) — kembalikan data seed */
export function resetSimulation() {
  return http<ResetSeedOut>('/dev/simulate/reset', { method: 'POST' })
}

/** POST /dev/fast-forward (M) — majukan status PO & transfer (DEMO_MODE=true) */
export function fastForwardDemo() {
  return http<FastForwardOut>('/dev/fast-forward', { method: 'POST' })
}
