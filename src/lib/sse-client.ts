import { fetchEventSource } from '@microsoft/fetch-event-source'
import { DEFAULT_API_BASE_URL } from '../services/jagarak/http'
import { useAuthStore } from '../stores/auth-store'
import type {
  AgentEvent,
  ConflictItem,
  DivisionKey,
  DivisionReport,
  DivisionStatus,
  FieldTask,
  FieldTaskStatus,
  RunBrief,
  RunCompletionReason,
  RunStep,
  TelegramDelivery,
} from '../types/agent'

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL

const DIVISION_STATUSES: DivisionStatus[] = ['pending', 'running', 'done', 'failed']
const TASK_STATUSES: FieldTaskStatus[] = ['open', 'done', 'expired', 'cancelled', 'pending', 'in_progress']
/** task type/kind dari backend (field_tasks.type) */
const KNOWN_TASK_KINDS: readonly FieldTask['kind'][] = [
  'ship_transfer',
  'receive_transfer',
  'fill_shelf',
  'receive_po',
  'transfer_dispatch',
  'transfer_receive',
  'shelf_fill',
  'po_receive',
  'stock_count',
]

function toDivision(value: unknown): DivisionKey {
  const key = String(value ?? '').toLowerCase()
  if (key.includes('inventory') || key === 'ino') return 'inventory'
  if (key.includes('warehouse') || key.includes('gudang') || key === 'wiro') return 'warehouse'
  if (key.includes('procurement') || key.includes('pengadaan') || key === 'prima') return 'procurement'
  if (key.includes('store') || key.includes('toko') || key === 'tari') return 'store'
  return 'inventory'
}

function toDivisionStatus(value: unknown): DivisionStatus {
  const key = String(value ?? '').toLowerCase()
  if (DIVISION_STATUSES.includes(key as DivisionStatus)) return key as DivisionStatus
  if (key.includes('fail') || key.includes('gagal')) return 'failed'
  if (key.includes('done') || key.includes('complete') || key.includes('selesai')) return 'done'
  if (key.includes('run') || key.includes('process') || key.includes('kerja')) return 'running'
  return 'pending'
}

function toReport(value: unknown): DivisionReport | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const data = value as Record<string, unknown>
  const division = toDivision(data.division ?? data.key ?? data.name)
  return {
    division,
    label: String(data.label ?? data.name ?? division),
    agent: String(data.agent ?? ''),
    status: toDivisionStatus(data.status),
    summary: String(data.summary ?? data.detail ?? data.output ?? ''),
    startedAt:
      typeof data.started_at === 'string'
        ? data.started_at
        : typeof data.startedAt === 'string'
          ? data.startedAt
          : undefined,
    finishedAt:
      typeof data.finished_at === 'string'
        ? data.finished_at
        : typeof data.finishedAt === 'string'
          ? data.finishedAt
          : undefined,
    findings: Array.isArray(data.findings) ? data.findings.map(String) : undefined,
    reportCount: typeof data.report_count === 'number' ? data.report_count : typeof data.count === 'number' ? data.count : undefined,
  }
}

function toConflict(value: unknown, fallbackId: string): ConflictItem | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const data = value as Record<string, unknown>
  const divisions = Array.isArray(data.divisions)
    ? data.divisions.map(toDivision)
    : Array.isArray(data.parties)
      ? data.parties.map(toDivision)
      : []
  return {
    id: String(data.id ?? fallbackId),
    divisions,
    title: String(data.title ?? 'Konflik antar divisi'),
    detail: String(data.detail ?? data.note ?? data.summary ?? data.description ?? ''),
    productId: typeof data.product_id === 'string' ? data.product_id : typeof data.productId === 'string' ? data.productId : undefined,
    branchId: typeof data.branch_id === 'string' ? data.branch_id : typeof data.branchId === 'string' ? data.branchId : undefined,
    resolution: typeof data.resolution === 'string' ? data.resolution : undefined,
    severity:
      data.severity === 'low' || data.severity === 'medium' || data.severity === 'high'
        ? data.severity
        : undefined,
  }
}

function toBrief(value: unknown, runId: string): RunBrief {
  const data =
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  const rawConflicts = Array.isArray(data.conflicts) ? data.conflicts : []
  const conflicts = rawConflicts
    .map((item, index) => toConflict(item, `${runId}-conflict-${index}`))
    .filter((item): item is ConflictItem => Boolean(item))
  const rawItems = Array.isArray(data.items) ? data.items : []
  return {
    id: typeof data.id === 'string' ? data.id : typeof data.brief_id === 'string' ? data.brief_id : undefined,
    runId: typeof data.run_id === 'string' ? data.run_id : runId,
    title: String(data.title ?? (typeof data.name === 'string' ? data.name : 'Brief analisis')),
    summary: String(data.summary ?? data.report ?? data.text ?? ''),
    conflicts,
    items: rawItems
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object' && !Array.isArray(item))
      .map((item, index) => {
        const pick = (snake: string, camel: string) => {
          const value = item[snake] ?? item[camel]
          return typeof value === 'string' ? value : undefined
        }
        const planRaw = item.plan_json ?? item.plan
        const evidenceRaw = item.evidence_json ?? item.evidence
        return {
          id: String(item.id ?? `${runId}-brief-${index}`),
          productId: pick('product_id', 'productId'),
          productName: pick('product_name', 'productName'),
          branchId: pick('branch_id', 'branchId'),
          branchName: pick('branch_name', 'branchName'),
          category: pick('category_name', 'category') ?? pick('category', 'categoryName'),
          conflict: Boolean(item.conflict),
          conflictNote: pick('conflict_note', 'conflictNote'),
          plan: planRaw && typeof planRaw === 'object' && !Array.isArray(planRaw)
            ? (planRaw as Record<string, unknown>)
            : undefined,
          evidence: Array.isArray(evidenceRaw) ? evidenceRaw.map(String) : undefined,
        }
      }),
    recommendations: Array.isArray(data.recommendations) ? data.recommendations.map(String) : undefined,
    createdAt:
      typeof data.created_at === 'string'
        ? data.created_at
        : typeof data.createdAt === 'string'
          ? data.createdAt
          : undefined,
  }
}

function toFieldTask(value: unknown, index: number): FieldTask | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const data = value as Record<string, unknown>
  const roleRaw = String(data.role ?? data.assignee_role ?? data.division ?? '').toLowerCase()
  const role = roleRaw.includes('gudang') || roleRaw.includes('warehouse') ? 'warehouse_staff' : 'store_staff'
  const kindRaw = String(data.kind ?? data.type ?? data.action ?? '')
  const kind = (KNOWN_TASK_KINDS as readonly string[]).includes(kindRaw)
    ? (kindRaw as FieldTask['kind'])
    : role === 'warehouse_staff'
      ? 'ship_transfer'
      : 'fill_shelf'
  const statusRaw = String(data.status ?? 'open').toLowerCase()
  return {
    id: String(data.id ?? `task-${index}`),
    runId: typeof data.run_id === 'string' ? data.run_id : undefined,
    actionId: typeof data.action_id === 'string' ? data.action_id : undefined,
    division: role === 'warehouse_staff' ? 'warehouse' : 'store',
    role,
    kind,
    label: String(data.label ?? data.title ?? data.name ?? 'Tugas lapangan'),
    detail: String(data.detail ?? data.description ?? data.note ?? ''),
    status: TASK_STATUSES.includes(statusRaw as FieldTaskStatus) ? (statusRaw as FieldTaskStatus) : 'open',
    branchId: typeof data.branch_id === 'string' ? data.branch_id : undefined,
    referenceId:
      typeof data.reference_id === 'string'
        ? data.reference_id
        : typeof data.ref_id === 'string'
          ? data.ref_id
          : typeof data.referenceId === 'string'
            ? data.referenceId
            : undefined,
    referenceType:
      typeof data.reference_type === 'string'
        ? data.reference_type
        : typeof data.ref_type === 'string'
          ? data.ref_type
          : typeof data.referenceType === 'string'
            ? data.referenceType
            : undefined,
    dueAt: typeof data.due_at === 'string' ? data.due_at : undefined,
    completedAt:
      typeof data.done_at === 'string'
        ? data.done_at
        : typeof data.completed_at === 'string'
          ? data.completed_at
          : typeof data.completedAt === 'string'
            ? data.completedAt
            : undefined,
    completedBy: typeof data.done_by === 'string' ? data.done_by : typeof data.completed_by === 'string' ? data.completed_by : undefined,
  }
}

function toTelegram(value: unknown): TelegramDelivery {
  const data = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  const statusRaw = String(data.status ?? 'sent').toLowerCase()
  const status: TelegramDelivery['status'] =
    statusRaw === 'failed' ? 'failed' : statusRaw === 'pending' ? 'pending' : statusRaw === 'skipped' ? 'skipped' : 'sent'
  return {
    id: typeof data.id === 'string' ? data.id : undefined,
    kind: typeof data.kind === 'string' ? data.kind : undefined,
    status,
    chat: typeof data.chat === 'string' ? data.chat : typeof data.chat_id === 'string' ? data.chat_id : undefined,
    messageId:
      typeof data.message_id === 'string'
        ? data.message_id
        : typeof data.messageId === 'string'
          ? data.messageId
          : undefined,
    sentAt:
      typeof data.sent_at === 'string'
        ? data.sent_at
        : typeof data.sentAt === 'string'
          ? data.sentAt
          : undefined,
    preview: typeof data.preview === 'string' ? data.preview : typeof data.text === 'string' ? data.text : undefined,
    error: typeof data.error === 'string' ? data.error : undefined,
  }
}

function toCompletionReason(value: unknown): RunCompletionReason | undefined {
  if (value === 'all_done' || value === 'expired' || value === 'closed_by_manager') return value
  return undefined
}

export function parseAgentEvent(eventName: string, value: unknown): AgentEvent | null {
  if (!value || typeof value !== 'object') {
    throw new Error('Data event stream agen tidak valid.')
  }
  const data = value as Record<string, unknown>
  const runId = String(data.run_id ?? data.runId ?? '')

  switch (eventName) {
    case 'run.started':
      return {
        type: 'run.started',
        runId,
        goal: String(data.goal ?? ''),
        snapshotId:
          typeof data.snapshot_id === 'string'
            ? data.snapshot_id
            : typeof data.snapshotId === 'string'
              ? data.snapshotId
              : undefined,
      }
    // Event SSE backend (dokumen 5.2): snapshot.created
    case 'snapshot.created':
    case 'snapshot.frozen':
      return {
        type: eventName === 'snapshot.created' ? 'snapshot.created' : 'snapshot.frozen',
        runId,
        snapshotId: String(data.snapshot_id ?? data.snapshotId ?? ''),
        takenAt:
          typeof data.taken_at === 'string'
            ? data.taken_at
            : typeof data.frozen_at === 'string'
              ? data.frozen_at
              : typeof data.frozenAt === 'string'
                ? data.frozenAt
                : undefined,
        positions:
          typeof data.positions === 'number'
            ? data.positions
            : typeof data.position_count === 'number'
              ? data.position_count
              : undefined,
      }
    case 'plan.created': {
      const subtasks = Array.isArray(data.subtasks) ? data.subtasks : Array.isArray(data.steps) ? data.steps : []
      const steps: RunStep[] = subtasks.map((item) => {
        const step = item as Record<string, unknown>
        return {
          tool: String(step.id ?? step.tool ?? ''),
          detail: String(step.title ?? step.detail ?? ''),
          duration: '—',
          done: false,
        }
      })
      const rawDivisions = Array.isArray(data.divisions) ? data.divisions : []
      const divisions = rawDivisions.map(toReport).filter((item): item is DivisionReport => Boolean(item))
      return { type: 'plan.created', runId, steps, divisions: divisions.length ? divisions : undefined }
    }
    case 'division.started':
      return {
        type: 'division.started',
        runId,
        division: toDivision(data.division ?? data.key ?? data.name),
        label: typeof data.label === 'string' ? data.label : undefined,
        agent: typeof data.agent === 'string' ? data.agent : undefined,
        snapshotId: typeof data.snapshot_id === 'string' ? data.snapshot_id : undefined,
      }
    // Event SSE backend (dokumen 5.2): division.report (division, jumlah temuan)
    case 'division.report':
    case 'division.reported':
      return {
        type: eventName === 'division.report' ? 'division.report' : 'division.reported',
        runId,
        division: toDivision(data.division ?? data.key ?? data.name),
        status: data.status !== undefined ? toDivisionStatus(data.status) : 'done',
        summary:
          typeof data.summary === 'string'
            ? data.summary
            : typeof data.detail === 'string'
              ? data.detail
              : typeof data.message === 'string'
                ? data.message
                : undefined,
        findings: Array.isArray(data.findings) ? data.findings.map(String) : undefined,
        reportCount:
          typeof data.count === 'number'
            ? data.count
            : typeof data.report_count === 'number'
              ? data.report_count
              : typeof data.finding_count === 'number'
                ? data.finding_count
                : undefined,
        finishedAt:
          typeof data.finished_at === 'string'
            ? data.finished_at
            : typeof data.ts === 'string'
              ? data.ts
              : undefined,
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
        detail: typeof data.detail === 'string' ? data.detail : '',
      }
    case 'tool.result':
      return {
        type: 'tool.result',
        runId,
        tool: String(data.tool ?? ''),
        detail: String(data.summary ?? data.detail ?? ''),
        duration: typeof data.duration_ms === 'number' ? `${data.duration_ms} ms` : '—',
      }
    // Event SSE backend (dokumen 5.2): synthesis.conflict (product_id, branch_id, note)
    case 'synthesis.conflict':
    case 'conflict.detected': {
      const conflict = toConflict(data.conflict ?? data, `${runId}-conflict-${String(data.product_id ?? data.note ?? '').slice(0, 24)}`)
      if (!conflict) return null
      return { type: eventName === 'synthesis.conflict' ? 'synthesis.conflict' : 'conflict.detected', runId, conflict }
    }
    // Event SSE backend (dokumen 5.2): brief.ready (brief_id)
    case 'brief.ready': {
      const brief = toBrief(data.brief ?? data, runId)
      const briefId = String(data.brief_id ?? data.id ?? brief.id ?? '')
      return {
        type: 'brief.ready',
        runId,
        briefId,
        brief: { ...brief, id: brief.id ?? briefId },
        conflicts: brief.conflicts,
      }
    }
    case 'brief.created':
      return {
        type: 'brief.created',
        runId,
        brief: toBrief(data.brief ?? data, runId),
        conflicts: Array.isArray(data.conflicts)
          ? data.conflicts
              .map((item: unknown, index: number) => toConflict(item, `${runId}-conflict-${index}`))
              .filter((item: ConflictItem | null): item is ConflictItem => Boolean(item))
          : undefined,
      }
    // waiting_approval (status run menunggu keputusan)
    // v2 lifecycle events
    case 'run.planning':
    case 'run.synthesizing':
      return {
        type: 'run.started',
        runId,
        goal: String(data.goal ?? ''),
        snapshotId: typeof data.snapshot_id === 'string' ? data.snapshot_id : undefined,
      }
    case 'run.waiting_approval':
      return {
        type: 'waiting_approval',
        runId,
        approvalId: typeof data.approval_id === 'string' ? data.approval_id : undefined,
        title: typeof data.title === 'string' ? data.title : typeof data.message === 'string' ? data.message : undefined,
        count:
          typeof data.count === 'number'
            ? data.count
            : typeof data.pending_approvals === 'number'
              ? data.pending_approvals
              : undefined,
      }
    // v2: approval.created (satu usulan baru menunggu keputusan)
    case 'approval.created':
      return {
        type: 'approval.created',
        runId,
        approvalId: String(data.approval_id ?? data.id ?? ''),
        detail: String(data.title ?? data.action_type ?? data.message ?? 'Usulan menunggu persetujuan'),
      }
    // v2: run.resuming (keputusan diproses → run kembali executing)
    case 'run.resuming':
    case 'run.resumed':
      return {
        type: 'run.resumed',
        runId,
        approvalId: String(data.approval_id ?? data.approvalId ?? ''),
        decision: String(data.decision ?? 'approved'),
      }
    // step.created adalah timeline internal (args_json) — tidak mengubah status divisi.
    case 'step.created':
      return null
    case 'waiting_approval':
      return {
        type: 'waiting_approval',
        runId,
        approvalId: typeof data.approval_id === 'string' ? data.approval_id : undefined,
        title: typeof data.title === 'string' ? data.title : typeof data.message === 'string' ? data.message : undefined,
        count: typeof data.count === 'number' ? data.count : undefined,
      }
    case 'approval.required':
      return {
        type: 'approval.required',
        runId,
        approvalId: String(data.approval_id ?? data.approvalId ?? ''),
        detail: String(data.title ?? data.detail ?? ''),
      }
    case 'run.resumed':
      return {
        type: 'run.resumed',
        runId,
        approvalId: String(data.approval_id ?? data.approvalId ?? ''),
        decision: String(data.decision ?? ''),
      }
    // v2: run.executing (jumlah tugas lapangan yang dibuat)
    case 'run.executing': {
      const raw = Array.isArray(data.tasks) ? data.tasks : Array.isArray(data.field_tasks) ? data.field_tasks : []
      return {
        type: 'run.executing',
        runId,
        taskCount:
          typeof data.task_count === 'number'
            ? data.task_count
            : typeof data.count === 'number'
              ? data.count
              : raw.length || undefined,
        tasks: raw
          .map((item: unknown, index: number) => toFieldTask(item, index))
          .filter((item: FieldTask | null): item is FieldTask => Boolean(item)),
      }
    }
    case 'field_tasks.created': {
      const raw = Array.isArray(data.tasks) ? data.tasks : Array.isArray(data.field_tasks) ? data.field_tasks : []
      return {
        type: 'field_tasks.created',
        runId,
        tasks: raw
          .map((item: unknown, index: number) => toFieldTask(item, index))
          .filter((item: FieldTask | null): item is FieldTask => Boolean(item)),
      }
    }
    // v2: field_task.created (satu tugas lapangan dibuat)
    case 'field_task.created': {
      const task = toFieldTask(data.task ?? data, 0)
      if (!task) return null
      return { type: 'field_task.updated', runId, task }
    }
    case 'field_task.updated': {
      const task = toFieldTask(data.task ?? data, 0)
      if (!task) return null
      return { type: 'field_task.updated', runId, task }
    }
    // Event SSE backend (dokumen 5.2): task.completed (task_id, type)
    case 'task.completed': {
      const task = toFieldTask(data.task ?? { ...data, status: 'done' }, 0)
      return {
        type: 'task.completed',
        runId,
        taskId: String(data.task_id ?? data.id ?? task?.id ?? ''),
        taskKind: typeof data.type === 'string' ? data.type : typeof data.task_type === 'string' ? data.task_type : task?.kind,
        task: task ? { ...task, status: 'done' as const } : undefined,
      }
    }
    case 'audit.closed':
      return {
        type: 'audit.closed',
        runId,
        closedAt: String(data.closed_at ?? data.closedAt ?? new Date().toISOString()),
        completionReason: toCompletionReason(data.completion_reason ?? data.completionReason),
      }
    // Event SSE backend (dokumen 5.2): telegram.sent (status)
    case 'telegram.sent':
      return {
        type: 'telegram.sent',
        runId,
        status: typeof data.status === 'string' ? (data.status.toLowerCase() as TelegramDelivery['status']) : undefined,
        delivery: toTelegram(data.delivery ?? data),
      }
    case 'notification':
      return { type: 'notification', title: String(data.title ?? ''), message: String(data.message ?? '') }
    // v2: run.completed bisa berarti run selesai normal ATAU ditutup manual oleh manajer
    // (completion_reason=closed_by_manager, ringkasan "Run ditutup manual oleh …").
    case 'run.completed': {
      const completionReason = toCompletionReason(data.completion_reason ?? data.completionReason)
      const summary = typeof data.summary === 'string' ? data.summary : undefined
      if (completionReason === 'closed_by_manager') {
        return { type: 'run.closed', runId, completionReason, summary }
      }
      return { type: 'run.completed', runId, summary, completionReason }
    }
    case 'run.failed':
      return { type: 'run.failed', runId, message: String(data.message ?? data.error ?? 'Run agen gagal.') }
    case 'run.cancelled':
      return { type: 'run.cancelled', runId }
    default:
      return null
  }
}

const TERMINAL_EVENTS = new Set(['run.completed', 'run.failed', 'run.cancelled'])

/**
 * Stream SSE /agent/runs/:id/stream.
 * - Menyertakan Bearer JWT.
 * - onConnected dipanggil saat koneksi stream pertama kali terbuka (200 + text/event-stream).
 * - Reconnect otomatis (backoff) jika koneksi putus sebelum event terminal; setelah 3x gagal
 *   menyerah dan memanggil onDisconnect dengan pesan "periksa koneksi backend".
 */
export async function connectAgentStream(
  runId: string,
  onEvent: (event: AgentEvent) => void,
  signal: AbortSignal,
  onDisconnect?: (message: string) => void,
  onConnected?: () => void,
): Promise<void> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' }
  const token = useAuthStore.getState().session?.token
  if (token) headers.Authorization = `Bearer ${token}`

  let terminal = false
  let connected = false
  // Jika server tidak bisa dihubungi (mis. belum deploy), jangan terus reconnect tanpa kabar.
  let failures = 0
  const streamUrl = `${apiBaseUrl.replace(/\/$/, '')}/agent/runs/${encodeURIComponent(runId)}/stream`

  await fetchEventSource(streamUrl, {
    method: 'GET',
    headers,
    signal,
    openWhenHidden: true,
    async onopen(response) {
      if (response.ok) {
        connected = true
        failures = 0
        onConnected?.()
        return
      }
      if (response.status === 401) {
        useAuthStore.getState().clearSession()
        onDisconnect?.('Sesi berakhir. Silakan masuk kembali.')
        throw new Error('unauthorized')
      }
      let detail = response.statusText
      try {
        const body = (await response.clone().json()) as Record<string, unknown>
        const nested = body?.error as Record<string, unknown> | undefined
        if (typeof nested?.message === 'string') detail = nested.message
        else if (typeof body?.detail === 'string') detail = body.detail
      } catch {
        // abaikan
      }
      onDisconnect?.(`Gagal membuka stream (${response.status}): ${detail || 'cek koneksi backend'}`)
      throw new Error('stream_rejected')
    },
    onmessage(message) {
      if (!message.data) return
      const eventType = message.event || 'message'
      let parsed: unknown
      try {
        parsed = JSON.parse(message.data)
      } catch {
        return
      }
      const event = parseAgentEvent(eventType, parsed)
      if (!event) return
      onEvent(event)
      if (TERMINAL_EVENTS.has(eventType)) terminal = true
    },
    onerror(error) {
      if (signal.aborted) return
      // Error dari onopen (status ditolak / unauthorized) jangan diretry.
      if (error instanceof Error && (error.message === 'stream_rejected' || error.message === 'unauthorized')) {
        throw error
      }
      failures += 1
      if (failures >= 3) {
        onDisconnect?.(
          connected
            ? 'Koneksi stream ke backend terputus. Periksa koneksi lalu muat ulang data.'
            : 'Tidak dapat terhubung ke backend JagaRak untuk stream agen. Periksa koneksi & pastikan backend berjalan.',
        )
        throw new Error('stream_unreachable')
      }
      // reconnect dengan backoff (jarak 1,5 dtk) sebelum menyerah
      return 1500
    },
    async onclose() {
      if (!terminal && !signal.aborted) {
        // koneksi ditutup server tanpa event terminal -> biarkan fetchEventSource reconnect
        throw new Error('stream_closed')
      }
    },
  })
}
