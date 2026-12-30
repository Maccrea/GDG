import { http, qs } from './http'
import type { ListResponse } from '../../types/api'

export type AgentRunCreateIn = {
  goal: string
  trigger?: 'manual' | 'schedule' | 'chat' | 'event'
  scope?: { branch_id?: string | null } | null
}

export type AgentRunCreateOut = { run_id: string; snapshot_id?: string; status?: string; runId?: string }

export type AgentRunOut = Record<string, unknown>

export type DivisionReportOut = Record<string, unknown>
export type RunDivisionsOut = {
  run_id?: string
  divisions: Partial<Record<'inventory' | 'warehouse' | 'procurement' | 'store' | string, DivisionReportOut[]>>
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

export type AgentId = 'ino' | 'wiro' | 'prima' | 'tari'

export type AgentChatIn = {
  agent_id: AgentId
  message: string
}

export type AgentChatOut = {
  text: string
  agent_id?: AgentId
  [key: string]: unknown
}

export function createAgentRun(body: AgentRunCreateIn) {
  return http<AgentRunCreateOut>('/agent/runs', { method: 'POST', body, timeoutMs: 45_000 })
}

export function listAgentRuns(filters: { page?: number; limit?: number } = {}) {
  return http<ListResponse<AgentRunOut>>(`/agent/runs?${qs({ limit: 100, ...filters })}`)
}

export function getAgentRun(runId: string) {
  return http<AgentRunOut>(`/agent/runs/${encodeURIComponent(runId)}`)
}

export function cancelAgentRun(runId: string) {
  return http<{ status: string }>(`/agent/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST' })
}

export function closeAgentRun(runId: string) {
  return http<{
    id?: string
    status: string
    completion_reason?: string
    expired_tasks?: number
    telegram_status?: string
  }>(`/agent/runs/${encodeURIComponent(runId)}/close`, { method: 'POST' })
}

export function getRunDivisions(runId: string) {
  return http<RunDivisionsOut>(`/agent/runs/${encodeURIComponent(runId)}/divisions`)
}

export function listMyTasks(filters: { status?: string; page?: number; limit?: number } = {}) {
  return http<ListResponse<FieldTaskOut>>(`/me/tasks?${qs({ limit: 100, ...filters })}`)
}

export function completeTask(taskId: string, body?: Record<string, unknown>) {
  return http<CompleteTaskOut>(`/tasks/${encodeURIComponent(taskId)}/complete`, { method: 'POST', body })
}

export function listNotifications(unreadOnly?: boolean) {
  return http<NotificationListOut>(`/notifications?${qs({ limit: 50, unread_only: unreadOnly ? 'true' : undefined })}`)
}

export function markNotificationRead(id: string) {
  return http<{ id: string; read_at: string }>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' })
}

export function getBrief(runId: string) {
  return http<BriefOut>(`/briefs/${encodeURIComponent(runId)}`)
}

export function getBriefItem(itemId: string) {
  return http<BriefOut>(`/briefs/items/${encodeURIComponent(itemId)}`)
}

export function sendBriefToTelegram(runId: string) {
  return http<BriefTelegramOut>(`/briefs/${encodeURIComponent(runId)}/telegram`, { method: 'POST' })
}

export function simulateScenario(scenario: 'demand_spike' | 'supplier_delay' | 'short_delivery' | string) {
  return http<SimulateScenarioOut>('/dev/simulate', {
    method: 'POST',
    body: { scenario },
  })
}

export function resetSimulation() {
  return http<ResetSeedOut>('/dev/simulate/reset', { method: 'POST' })
}

const aiBaseUrl = import.meta.env.VITE_AI_BASE_URL?.replace(/\/$/, '')

export async function chatWithAgent(body: AgentChatIn): Promise<AgentChatOut> {
  if (aiBaseUrl) {
    const { useAuthStore } = await import('../../stores/auth-store')
    const token = useAuthStore.getState().session?.token
    const response = await fetch(`${aiBaseUrl}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    })
    if (!response.ok) {
      throw new Error(`AI chat gagal (${response.status})`)
    }
    return response.json() as Promise<AgentChatOut>
  }

  return http<AgentChatOut>('/agent/chat', {
    method: 'POST',
    body,
  })
}