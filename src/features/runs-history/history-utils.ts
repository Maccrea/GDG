import type { AgentRun } from '../../types/agent'

export type ActorKind = 'agent' | 'manager' | 'supplier'
export type RunStatusKey = 'completed' | 'running' | 'failed' | 'pending'

export const ACTOR_ORDER: ActorKind[] = ['agent', 'manager', 'supplier']

export const ACTOR_META: Record<
  ActorKind,
  { label: string; tone: 'green' | 'blue' | 'amber' }
> = {
  agent: { label: 'Agen', tone: 'green' },
  manager: { label: 'Manajer', tone: 'blue' },
  supplier: { label: 'Supplier', tone: 'amber' },
}

export const RUN_STATUS_ORDER: RunStatusKey[] = [
  'running',
  'completed',
  'pending',
  'failed',
]

export const RUN_STATUS_META: Record<
  RunStatusKey,
  { label: string; tone: 'blue' | 'green' | 'amber' | 'red' }
> = {
  running: { label: 'Berjalan', tone: 'blue' },
  completed: { label: 'Selesai', tone: 'green' },
  pending: { label: 'Menunggu', tone: 'amber' },
  failed: { label: 'Gagal', tone: 'red' },
}

const ACTOR_LABELS: Record<string, string> = {
  'u-01': 'Manajer Ops',
  ino: 'Agen Ino',
  wiro: 'Agen Wiro',
  prima: 'Agen Prima',
  tari: 'Agen Tari',
  system: 'Sistem',
}

const ACTION_LABELS: Record<string, string> = {
  create_pr: 'Buat PR',
  start_agent_run: 'Mulai run agen',
  approve: 'Setujui usulan',
  reject: 'Tolak usulan',
  dispatch_transfer: 'Kirim transfer',
  receive_transfer: 'Terima transfer',
  close_audit: 'Tutup audit',
}

const ENTITY_LABELS: Record<string, string> = {
  purchase_requisition: 'PR',
  purchase_order: 'PO',
  agent_run: 'Run',
  stock_transfer: 'Transfer',
  approval: 'Persetujuan',
}

export function shortId(id?: string): string {
  if (!id) return ''
  return id.length > 8 ? id.slice(0, 8) : id
}

export function formatActorLabel(actor?: string): string {
  const raw = (actor ?? '').trim()
  if (!raw || raw === '—') return 'Sistem'
  const lower = raw.toLowerCase()
  return ACTOR_LABELS[lower] ?? raw
}

export function classifyActor(actor: string): ActorKind {
  const lower = actor.trim().toLowerCase()
  if (
    lower.includes('agen') ||
    lower.includes('agent') ||
    lower.includes('ino') ||
    lower.includes('wiro') ||
    lower.includes('prima') ||
    lower.includes('tari') ||
    lower.includes('system') ||
    lower.includes('ai')
  ) {
    return 'agent'
  }
  if (
    lower.includes('supplier') ||
    lower.includes('vendor') ||
    lower.includes('pt ') ||
    lower.includes('cv ') ||
    lower.includes('ud ')
  ) {
    return 'supplier'
  }
  return 'manager'
}

export function normalizeRunStatus(raw: string): RunStatusKey {
  const key = raw.trim().toLowerCase()
  if (key.includes('cancel') || key.includes('batal')) return 'failed'
  if (
    key.includes('queue') ||
    key.includes('plan') ||
    key.includes('run') ||
    key.includes('synth') ||
    key.includes('jalan') ||
    key.includes('progress') ||
    key.includes('execut')
  ) {
    return 'running'
  }
  if (key.includes('fail') || key.includes('error') || key.includes('gagal')) return 'failed'
  if (key.includes('pend') || key.includes('wait') || key.includes('tunggu')) return 'pending'
  return 'completed'
}

export function formatWibTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function formatActionText(action: string, entity?: string, entityId?: string): string {
  const key = action.trim().toLowerCase()
  const label = ACTION_LABELS[key] ?? action.replaceAll('_', ' ').trim()
  const entityKey = (entity ?? '').trim().toLowerCase()
  const entityLabel = entityKey ? (ENTITY_LABELS[entityKey] ?? entityKey.replaceAll('_', ' ')) : ''
  const ref = shortId(entityId)

  if (entityLabel && ref) return `${label} · ${entityLabel} #${ref}`
  if (ref) return `${label} · #${ref}`
  return label
}

export function formatAuditDetail(detail?: string): string {
  if (!detail) return ''
  try {
    const parsed = JSON.parse(detail) as Record<string, unknown>
    if (typeof parsed.reason === 'string' && parsed.reason) return parsed.reason
    if (typeof parsed.goal === 'string' && parsed.goal) {
      const snap =
        typeof parsed.snapshot_id === 'string' && parsed.snapshot_id
          ? ` · snapshot ${shortId(parsed.snapshot_id)}`
          : ''
      return `${parsed.goal}${snap}`
    }
    const entries = Object.entries(parsed).filter(([, v]) => v !== null && v !== undefined && v !== '')
    if (entries.length === 0) return ''
    return entries
      .map(([k, v]) => `${k.replaceAll('_', ' ')}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join(' · ')
  } catch {
    return detail
  }
}

export type RunFlowSummary = {
  snapshotId?: string
  divisionCount: number
  auditClosed: boolean
  telegramStatus?: string
}

export function summarizeRunFlow(run: AgentRun): RunFlowSummary {
  return {
    snapshotId: run.snapshotId,
    divisionCount: run.divisions?.length ?? 0,
    auditClosed: Boolean(run.auditClosedAt),
    telegramStatus: run.telegram?.status,
  }
}