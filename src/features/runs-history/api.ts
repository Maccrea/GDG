import { apiRequest } from '../../lib/api-client'
import type { ListResponse } from '../../types/api'
import type { AgentRun, AgentRunStatus, RunStep } from '../../types/agent'
import type { AuditLog } from '../../types/models'

type RecordValue = Record<string, unknown>

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function mapStatus(status: string): AgentRunStatus {
  if (status === 'waiting_approval') return 'awaiting_approval'
  if (status === 'queued' || status === 'running' || status === 'awaiting_approval' ||
      status === 'completed' || status === 'failed' || status === 'cancelled') {
    return status
  }
  throw new Error(`Status run dari backend tidak dikenal: ${status}`)
}

function mapRun(value: unknown): AgentRun {
  if (!isRecord(value)) throw new Error('Format data riwayat run dari backend tidak valid.')
  if (typeof value.startedAt === 'string' && Array.isArray(value.steps)) return value as AgentRun

  const rawSteps = Array.isArray(value.steps) ? value.steps : []
  const steps: RunStep[] = []
  rawSteps.filter(isRecord).forEach((step) => {
    const payload = isRecord(step.payload) ? step.payload : {}

    if (step.event_type === 'step.started') {
      steps.push({
        tool: String(payload.title ?? `Langkah ${steps.length + 1}`),
        detail: '',
        duration: '—',
        done: false,
      })
      return
    }

    if (step.event_type === 'tool.result') {
      const summary = typeof payload.summary === 'string' ? payload.summary : ''
      const current = steps[steps.length - 1]
      if (current) {
        current.detail = [current.detail, summary].filter(Boolean).join(' ')
      } else if (summary) {
        steps.push({
          tool: String(payload.tool ?? 'Langkah agen'),
          detail: summary,
          duration: typeof payload.duration_ms === 'number' ? `${payload.duration_ms} ms` : '—',
          done: true,
        })
      }
      return
    }

    if (step.event_type === 'approval.required') {
      const current = steps[steps.length - 1]
      const title = typeof payload.title === 'string' ? payload.title : ''
      if (current && title) {
        current.detail = [current.detail, `Menunggu persetujuan: ${title}`].filter(Boolean).join(' ')
      }
    }
  })
  return {
    id: String(value.id ?? ''),
    goal: String(value.goal ?? ''),
    trigger: value.trigger === 'scheduled' || value.trigger === 'simulation' ? value.trigger : 'manual',
    status: mapStatus(String(value.status ?? '')),
    startedAt: String(value.created_at ?? ''),
    finishedAt: typeof value.completed_at === 'string' ? value.completed_at : undefined,
    steps,
  }
}

export async function getRuns(filters: { page?: number; limit?: number } = {}) {
  const query = new URLSearchParams({ limit: String(filters.limit ?? 100) })
  if (filters.page) query.set('page', String(filters.page))
  const response = await apiRequest<ListResponse<unknown>>(`/agent/runs?${query}`)
  return response.data.map(mapRun)
}

export async function getRun(id: string) {
  const response = await apiRequest<unknown>(`/agent/runs/${encodeURIComponent(id)}`)
  const value = isRecord(response) && 'data' in response ? response.data : response
  return { data: mapRun(value) }
}

export async function getAuditLogs(filters: {
  actor?: string
  entity?: string
  from?: string
  to?: string
  page?: number
  limit?: number
} = {}) {
  const query = new URLSearchParams({ limit: String(filters.limit ?? 100) })
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== '') query.set(key, String(value))
  })
  const response = await apiRequest<ListResponse<unknown>>(`/audit-logs?${query}`)
  return response.data.map((value): AuditLog => {
    if (!isRecord(value)) throw new Error('Format audit log dari backend tidak valid.')
    if ('timestamp' in value) return value as AuditLog
    return {
      id: String(value.id ?? ''),
      actor: String(value.actor ?? '—'),
      action: String(value.action ?? ''),
      entity: String(value.entity_type ?? ''),
      entityId: String(value.entity_id ?? ''),
      timestamp: String(value.created_at ?? ''),
      detail: isRecord(value.details) ? JSON.stringify(value.details) : String(value.details ?? ''),
    }
  })
}
