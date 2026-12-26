import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type AgentRunCreateIn = {
  goal: string
  trigger?: 'manual' | 'schedule' | 'chat' | 'event' | 'simulation'
  scope?: { branch_id?: string | null } | null
}

export type AgentRunOut = Record<string, unknown>
export type AgentOut = {
  name: string
  division?: string
  tools: string[]
  locked?: string[]
}

/** 4.4: POST /agent/runs (M) → 202 { run_id, snapshot_id?, status } */
export function createAgentRun(body: AgentRunCreateIn) {
  return http<{ run_id: string; snapshot_id?: string; status?: string; runId?: string }>('/agent/runs', {
    method: 'POST',
    body,
  })
}

/** 4.4: GET /agent/runs (M, I, P) */
export function listAgentRuns(filters: { page?: number; limit?: number } = {}) {
  return http<ListResponse<AgentRunOut>>(`/agent/runs?${qs({ limit: 100, ...filters })}`)
}

/** 4.4: GET /agent/runs/:id (Semua) */
export function getAgentRun(runId: string) {
  return http<AgentRunOut>(`/agent/runs/${encodeURIComponent(runId)}`)
}

/** 4.4: POST /agent/runs/:id/cancel (M) */
export function cancelAgentRun(runId: string) {
  return http<{ status: string }>(`/agent/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' })
}

/** 4.4: POST /agent/runs/:id/close (M) — tutup run executing; tugas terbuka jadi expired */
export function closeAgentRun(runId: string) {
  return http<{ status: string; completion_reason?: string }>(
    `/agent/runs/${encodeURIComponent(runId)}/close`,
    { method: 'POST' },
  )
}

/** 4.4: GET /agent/runs/:id/divisions (Semua) */
export function getRunDivisions(runId: string) {
  return http<{ data: Array<Record<string, unknown>> }>(
    `/agent/runs/${encodeURIComponent(runId)}/divisions`,
  )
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

/** 4.4: GET /agents (Semua) — status 4 agen & tool yang dikunci */
export function listAgents() {
  return http<{ data: AgentOut[] }>('/agents')
}

// ===== Field tasks & notifikasi (4.1) =====

export type FieldTaskOut = Record<string, unknown>

/** 4.1: GET /me/tasks (Semua; difilter role & branch_id) */
export function listMyTasks() {
  return http<{ data: FieldTaskOut[] }>('/me/tasks')
}

/** 4.1: POST /tasks/:id/complete (sesuai assignee_role) */
export function completeTask(taskId: string, body?: Record<string, unknown>) {
  return http<unknown>(`/tasks/${encodeURIComponent(taskId)}/complete`, { method: 'POST', body })
}

export type NotificationOut = {
  id: string
  message: string
  read_at?: string | null
  created_at: string
}

/** 4.1: GET /notifications (Semua) */
export function listNotifications() {
  return http<ListResponse<NotificationOut>>('/notifications?limit=50')
}

/** 4.1: POST /notifications/:id/read (Semua) */
export function markNotificationRead(id: string) {
  return http<unknown>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' })
}

// ===== Brief Manager (4.4) =====

/** 4.4: GET /briefs/:run_id (M, P) — Brief per kategori + konflik + evidence */
export function getBrief(runId: string) {
  return http<unknown>(`/briefs/${encodeURIComponent(runId)}`)
}

/** 4.4: GET /briefs/items/:id (M, P) — detail satu item Brief */
export function getBriefItem(itemId: string) {
  return http<unknown>(`/briefs/items/${encodeURIComponent(itemId)}`)
}

/** 4.4: POST /briefs/:run_id/telegram (M, P) — kirim ringkasan Brief manual ke Telegram */
export function sendBriefToTelegram(runId: string) {
  return http<{ status?: string; message?: string }>(
    `/briefs/${encodeURIComponent(runId)}/telegram`,
    { method: 'POST' },
  )
}

// ===== Demo tools (4.7) =====

/** 4.7: POST /dev/simulate (M) */
export function simulateScenario(scenario: string) {
  return http<{ ok?: boolean; scenario?: string; message?: string }>('/dev/simulate', {
    method: 'POST',
    body: { scenario },
  })
}

/** 4.7: POST /dev/simulate/reset (M) — kembalikan data seed */
export function resetSimulation() {
  return http<{ ok?: boolean; scenario?: string }>('/dev/simulate/reset', { method: 'POST' })
}

/** 4.7: POST /dev/fast-forward (M) — majukan status PO & transfer (DEMO_MODE=true) */
export function fastForwardDemo() {
  return http<{ ok?: boolean }>('/dev/fast-forward', { method: 'POST' })
}
