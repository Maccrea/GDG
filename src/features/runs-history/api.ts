import { agentService, auditService, type AgentRunOut } from '../../services/jagarak'
import type {
  AgentEvent,
  AgentRun,
  AgentRunStatus,
  ConflictItem,
  DivisionKey,
  DivisionReport,
  FieldTask,
  RunBrief,
  RunStep,
  TelegramDelivery,
} from '../../types/agent'
import type { AuditLog } from '../../types/models'
import { parseAgentEvent } from '../../lib/sse-client'

type RecordValue = Record<string, unknown>

function isRecord(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function mapStatus(status: string): AgentRunStatus {
  if (status === 'waiting_approval') return 'awaiting_approval'
  if (
    status === 'queued' ||
    status === 'planning' ||
    status === 'running' ||
    status === 'synthesizing' ||
    status === 'awaiting_approval' ||
    status === 'executing' ||
    status === 'completed' ||
    status === 'failed' ||
    status === 'cancelled'
  ) {
    return status
  }
  throw new Error(`Status run dari backend tidak dikenal: ${status}`)
}

function mapRun(value: AgentRunOut): AgentRun {
  const raw = value as RecordValue
  if (typeof raw.startedAt === 'string' && Array.isArray(raw.steps)) {
    const fast = raw as unknown as AgentRun & RecordValue
    return {
      ...fast,
      snapshotId: fast.snapshotId ?? (typeof fast.snapshot_id === 'string' ? fast.snapshot_id : undefined),
      divisions: Array.isArray(fast.divisions) ? fast.divisions : undefined,
      brief: isRecord(fast.brief) ? (fast.brief as unknown as RunBrief) : undefined,
      fieldTasks: Array.isArray(fast.fieldTasks) ? fast.fieldTasks : undefined,
      auditClosedAt: fast.auditClosedAt ?? (typeof fast.audit_closed_at === 'string' ? fast.audit_closed_at : undefined),
      telegram: isRecord(fast.telegram) ? (fast.telegram as unknown as TelegramDelivery) : undefined,
    }
  }

  const rawSteps = Array.isArray(raw.steps) ? raw.steps : []
  const steps: RunStep[] = []
  let snapshotId = typeof raw.snapshot_id === 'string' ? raw.snapshot_id : undefined
  const divisions = new Map<DivisionKey, DivisionReport>()
  let brief: RunBrief | undefined
  let fieldTasks: FieldTask[] | undefined
  let auditClosedAt: string | undefined
  let telegram: TelegramDelivery | undefined

  rawSteps.filter(isRecord).forEach((step) => {
    // v2: { division, tool, args_json, result_summary, ok, duration_ms, created_at };
    // fallback lama: { event_type, payload }
    const args = isRecord(step.args_json) ? step.args_json : undefined
    const payload = args
      ? { ...(isRecord(step.payload) ? step.payload : {}), ...args }
      : isRecord(step.payload)
        ? step.payload
        : {}
    const argsEvent = args && typeof args.event === 'string' ? args.event : undefined
    const eventType = String(step.event_type ?? argsEvent ?? '')

    if (typeof step.result_summary === 'string' && step.result_summary) {
      steps.push({
        tool: String(argsEvent ?? step.tool ?? 'Langkah agen'),
        detail: step.result_summary,
        duration: typeof step.duration_ms === 'number' ? `${step.duration_ms} ms` : '—',
        done: step.ok !== false,
      })
      return
    }

    if (eventType === 'snapshot.frozen' && typeof payload.snapshot_id === 'string') {
      snapshotId = payload.snapshot_id
    }
    if (eventType === 'division.reported' || eventType === 'division.started') {
      try {
        const parsed = parseAgentEvent(eventType, payload)
        if (parsed && parsed.type === 'division.reported') {
          const existing = divisions.get(parsed.division)
          divisions.set(parsed.division, {
            division: parsed.division,
            label: existing?.label ?? parsed.division,
            agent: existing?.agent ?? '',
            status: parsed.status ?? 'done',
            summary: parsed.summary ?? existing?.summary ?? '',
            finishedAt: parsed.finishedAt,
          })
        } else if (parsed && parsed.type === 'division.started') {
          const existing = divisions.get(parsed.division)
          divisions.set(parsed.division, {
            division: parsed.division,
            label: parsed.label ?? existing?.label ?? parsed.division,
            agent: parsed.agent ?? existing?.agent ?? '',
            status: existing?.status ?? 'running',
            summary: existing?.summary ?? '',
          })
        }
      } catch {
        // abaikan event yang tidak bisa diparse
      }
    }
    if (eventType === 'brief.created') {
      try {
        const parsed = parseAgentEvent(eventType, payload)
        if (parsed && parsed.type === 'brief.created') brief = parsed.brief
      } catch {
        // abaikan
      }
    }
    if (eventType === 'field_tasks.created') {
      try {
        const parsed = parseAgentEvent(eventType, payload)
        if (parsed && parsed.type === 'field_tasks.created') fieldTasks = parsed.tasks
      } catch {
        // abaikan
      }
    }
    if (eventType === 'audit.closed' && typeof payload.closed_at === 'string') {
      auditClosedAt = payload.closed_at
    }
    if (eventType === 'telegram.sent') {
      try {
        const parsed = parseAgentEvent(eventType, payload)
        if (parsed && parsed.type === 'telegram.sent') telegram = parsed.delivery
      } catch {
        // abaikan
      }
    }

    if (eventType === 'step.started') {
      steps.push({ tool: String(payload.title ?? `Langkah ${steps.length + 1}`), detail: '', duration: '—', done: false })
      return
    }
    if (eventType === 'tool.result') {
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
    if (eventType === 'approval.required') {
      const current = steps[steps.length - 1]
      const title = typeof payload.title === 'string' ? payload.title : ''
      if (current && title) {
        current.detail = [current.detail, `Menunggu persetujuan: ${title}`].filter(Boolean).join(' ')
      }
    }
  })

  const conflicts: ConflictItem[] = Array.isArray(raw.conflicts) ? (raw.conflicts as ConflictItem[]) : brief?.conflicts ?? []

  return {
    id: String(raw.id ?? ''),
    goal: String(raw.goal ?? ''),
    trigger: raw.trigger === 'schedule' || raw.trigger === 'scheduled' ? 'scheduled' : raw.trigger === 'simulation' ? 'simulation' : 'manual',
    status: mapStatus(String(raw.status ?? '')),
    startedAt: String(raw.created_at ?? raw.startedAt ?? ''),
    finishedAt:
      typeof raw.completed_at === 'string'
        ? raw.completed_at
        : typeof raw.finished_at === 'string'
          ? raw.finished_at
          : undefined,
    steps,
    snapshotId,
    divisions: divisions.size ? Array.from(divisions.values()) : undefined,
    brief: brief ? { ...brief, conflicts: brief.conflicts?.length ? brief.conflicts : conflicts } : undefined,
    fieldTasks,
    auditClosedAt: auditClosedAt ?? (typeof raw.audit_closed_at === 'string' ? raw.audit_closed_at : undefined),
    telegram,
    summary: typeof raw.summary === 'string' ? raw.summary : undefined,
    completionReason:
      raw.completion_reason === 'all_done' || raw.completion_reason === 'expired' || raw.completion_reason === 'closed_by_manager'
        ? raw.completion_reason
        : undefined,
    startedBy: typeof raw.started_by === 'string' ? raw.started_by : undefined,
  }
}

export async function getRuns(filters: { page?: number; limit?: number } = {}) {
  const response = await agentService.listAgentRuns(filters)
  return response.data.map(mapRun)
}

export async function getRun(id: string) {
  const response = await agentService.getAgentRun(id)
  return { data: mapRun(response) }
}

export async function getAuditLogs(filters: {
  actor?: string
  entity?: string
  runId?: string
  from?: string
  to?: string
  page?: number
  limit?: number
} = {}) {
  const response = await auditService.listAuditLogs({
    actor: filters.actor,
    entity: filters.entity,
    run_id: filters.runId,
    from: filters.from,
    to: filters.to,
    page: filters.page,
    limit: filters.limit ?? 100,
  })
  return response.data.map((value): AuditLog => {
    if (!isRecord(value)) throw new Error('Format audit log dari backend tidak valid.')
    if ('timestamp' in value) return value as unknown as AuditLog
    return {
      id: String(value.id ?? ''),
      actor: String(value.actor_name ?? value.actor ?? value.actor_id ?? value.actor_role ?? '—'),
      action: String(value.action ?? ''),
      entity: String(value.entity ?? value.entity_type ?? ''),
      entityId: String(value.entity_id ?? ''),
      timestamp: String(value.created_at ?? ''),
      detail: isRecord(value.details)
        ? JSON.stringify(value.details)
        : isRecord(value.meta_json)
          ? JSON.stringify(value.meta_json)
          : String(value.details ?? ''),
    }
  })
}

export type { AgentEvent }
