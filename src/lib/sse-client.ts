import { fetchEventSource } from '@microsoft/fetch-event-source'
import { useAuthStore } from '../stores/auth-store'
import type { AgentEvent } from '../types/agent'

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export function parseAgentEvent(eventName: string, value: unknown): AgentEvent | null {
  if (!value || typeof value !== 'object') {
    throw new Error('Data event stream agen tidak valid.')
  }
  const data = value as Record<string, unknown>
  const runId = String(data.run_id ?? '')

  switch (eventName) {
    case 'run.started':
      return { type: 'run.started', runId, goal: String(data.goal ?? '') }
    case 'plan.created':
      return {
        type: 'plan.created',
        runId,
        steps: Array.isArray(data.subtasks)
          ? data.subtasks.map((value) => {
              const step = value as Record<string, unknown>
              return {
                tool: String(step.id ?? ''),
                detail: String(step.title ?? ''),
                duration: '—',
                done: false,
              }
            })
          : [],
      }
    case 'step.started':
      return {
        type: 'step.started',
        runId,
        stepId: String(data.subtask_id ?? data.step_id ?? ''),
        title: String(data.title ?? ''),
      }
    case 'tool.called':
      return {
        type: 'tool.called',
        runId,
        tool: String(data.tool ?? ''),
        detail: '',
      }
    case 'tool.result':
      return {
        type: 'tool.result',
        runId,
        tool: String(data.tool ?? ''),
        detail: String(data.summary ?? ''),
        duration: typeof data.duration_ms === 'number' ? `${data.duration_ms} ms` : '—',
      }
    case 'approval.required':
      return {
        type: 'approval.required',
        runId,
        approvalId: String(data.approval_id ?? ''),
        detail: String(data.title ?? ''),
      }
    case 'run.resumed':
      return {
        type: 'run.resumed',
        runId,
        approvalId: String(data.approval_id ?? ''),
        decision: String(data.decision ?? ''),
      }
    case 'run.completed':
      return {
        type: 'run.completed',
        runId,
        summary: typeof data.summary === 'string' ? data.summary : undefined,
      }
    case 'run.failed':
      return { type: 'run.failed', runId, message: String(data.message ?? data.error ?? 'Run agen gagal.') }
    case 'run.cancelled':
      return { type: 'run.cancelled', runId }
    default:
      return null
  }
}

export async function connectAgentStream(
  runId: string,
  onEvent: (event: AgentEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' }
  const token = useAuthStore.getState().session?.token
  if (token) headers.Authorization = `Bearer ${token}`

  await fetchEventSource(`${apiBaseUrl.replace(/\/$/, '')}/agent/runs/${encodeURIComponent(runId)}/stream`, {
    method: 'GET',
    headers,
    signal,
    openWhenHidden: true,
    onmessage(message) {
      if (message.data) {
        const event = parseAgentEvent(message.event, JSON.parse(message.data) as unknown)
        if (event) onEvent(event)
      }
    },
    onerror(error) {
      throw error
    },
  })
}