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
  const base = action.replaceAll('_', ' ').trim()
  if (entityId && !base.toLowerCase().includes(entityId.toLowerCase())) {
    return entity ? `${base} · ${entity} ${entityId}` : `${base} · ${entityId}`
  }
  return base
}

export type RunFlowSummary = {
  snapshotId?: string
  divisionCount: number
  auditClosed: boolean
  telegramStatus?: string
}

/** Ringkasan 10 langkah flow untuk baris tabel Riwayat run. */
export function summarizeRunFlow(run: AgentRun): RunFlowSummary {
  return {
    snapshotId: run.snapshotId,
    divisionCount: run.divisions?.length ?? 0,
    auditClosed: Boolean(run.auditClosedAt),
    telegramStatus: run.telegram?.status,
  }
}