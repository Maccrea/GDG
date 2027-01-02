import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useOutletContext } from 'react-router'
import { Check, CircleCheck, Clock, Loader2 } from 'lucide-react'

import { getDashboardSummary } from './api'
import { getAllInventory } from '../inventory/api'
import { useAuthStore } from '../../stores/auth-store'
import { useUiStore } from '../../stores/ui-store'
import { canDo, DIVISION_OWNER, ROLE_LABEL } from '../../lib/permission'
import { alertRoleRequired } from '../../lib/role-alert'
import { RoleLockButton } from '../../components/shared/RoleLockButton'
import type { AgentController } from './hooks/useAgentStream'
import type { DivisionKey, FieldTask } from '../../types/agent'
import { EmptyState } from '../../components/shared/EmptyState'
import { TeamAvatars } from './components/TeamAvatars'
import { BranchHeatmap } from './components/BranchHeatmap'

type StockStatus = 'stockout' | 'critical' | 'low' | 'ok' | 'overstock'
type ActivityTone = 'done' | 'waiting' | 'active' | 'pending'
type Rec = Record<string, unknown>
type StockCell = {
  key: string
  branch: string
  branchIndex: number
  skuShort: string
  skuFull: string
  skuIndex: number
  qty: number
  rop: number
  daysLeft: number
  status: StockStatus
}
type ActivityEntry = {
  id: string
  title: string
  detail: string
  durationMs?: number
  tone: ActivityTone
}

const STAGES = [
  'Snapshot dibekukan',
  'Bagi tugas 4 divisi',
  '4 divisi paralel',
  'Sintesis & Brief',
  'Persetujuan',
  'Eksekusi & tugas lapangan',
  'Tugas lapangan selesai',
  'Audit ditutup',
  'Laporan Telegram',
]

const STAGE_KEY_INDEX: Record<string, number> = {
  freeze_snapshot: 0,
  delegate_divisions: 1,
  'divisions.parallel': 2,
  get_inventory_snapshot: 2,
  forecast_demand: 2,
  get_warehouse_stock: 2,
  get_supplier_options: 2,
  create_purchase_requisition: 2,
  draft_purchase_order: 2,
  synthesize_brief: 3,
  approval: 4,
  'approval.required': 4,
  execute_field_tasks: 5,
  'field_tasks.complete': 6,
  'audit.closed': 7,
  'telegram.report': 8,
}

const ACTIVITY_LABELS: Record<string, string> = {
  freeze_snapshot: 'Membekukan snapshot stok',
  delegate_divisions: 'Membagi tugas ke 4 divisi',
  'divisions.parallel': '4 divisi bekerja paralel',
  synthesize_brief: 'Menyintesis laporan & brief',
  get_inventory_snapshot: 'Memindai stok cabang',
  forecast_demand: 'Menghitung kebutuhan',
  get_warehouse_stock: 'Mengecek stok gudang',
  get_supplier_options: 'Memilih supplier',
  create_purchase_requisition: 'Membuat requisition',
  draft_purchase_order: 'Membuat draft PO',
  approval: 'Menunggu persetujuan',
  'approval.required': 'Menunggu persetujuan',
  execute_field_tasks: 'Eksekusi & membuat tugas lapangan',
  'field_tasks.complete': 'Tugas lapangan selesai',
  'audit.closed': 'Audit ditutup',
  'telegram.report': 'Laporan akhir ke Telegram',
}

const BRANCH_LIST = ['Cabang A', 'Cabang B', 'Cabang C', 'Cabang D']
const SKUS = [
  ['Mie', 'Mie Goreng', 9, 4.9, 3, 'Makanan Instan'],
  ['Kopi', 'Kopi Sachet', 14, 5, 2, 'Minuman'],
  ['Susu', 'Susu UHT', 11, 4, 3, 'Minuman'],
  ['Teh', 'Teh Botol', 10, 3, 2, 'Minuman'],
  ['Gula', 'Gula 1 kg', 8, 3, 4, 'Bahan Pokok'],
  ['Sabun', 'Sabun Cair', 6, 2, 3, 'Perawatan Rumah'],
  ['Minyak', 'Minyak Goreng', 7, 3, 3, 'Bahan Pokok'],
] as const

const FALLBACK_OH = [
  [18, 120, 40, 200, 0, 55, 70],
  [0, 30, 15, 90, 100, 10, 25],
  [45, 70, 60, 30, 150, 40, 200],
  [30, 0, 6, 40, 60, 100, 35],
]

const FALLBACK_ACTIVITY: ActivityEntry[] = [
  {
    id: 'wait-approval',
    title: 'Menunggu persetujuan',
    detail: 'Manajer Operasional / Staf Procurement memutuskan Setuju, Ubah, atau Tolak.',
    tone: 'waiting',
  },
  {
    id: 'synthesis',
    title: 'Menyintesis laporan & brief',
    detail: 'AI Manager mendeteksi konflik antar divisi dan menyusun Brief.',
    tone: 'done',
  },
  {
    id: 'parallel',
    title: '4 divisi bekerja paralel',
    detail: 'Ino, Wiro, Prima, Tari membaca snapshot yang sama.',
    tone: 'done',
  },
  {
    id: 'snapshot',
    title: 'Snapshot dibekukan',
    detail: 'Manajer menekan Mulai analisis; snapshot_id dibekukan.',
    tone: 'done',
  },
]

const DIVISION_BADGE: Record<DivisionKey, string> = {
  inventory: 'Inventory',
  warehouse: 'Gudang',
  procurement: 'Procurement',
  store: 'Toko',
}

const STATUS_LABEL: Record<StockStatus, string> = {
  stockout: 'Habis',
  critical: 'Hampir habis',
  low: 'Mulai menipis',
  ok: 'Aman',
  overstock: 'Berlebih',
}
const SEVERITY_RANK: Record<StockStatus, number> = {
  stockout: 0,
  critical: 1,
  low: 2,
  ok: 3,
  overstock: 4,
}
const DEFAULT_GOAL = 'Cek stok kritis semua cabang dan usulkan PO terbaik'

const calcRop = (i: number) =>
  Math.round(SKUS[i][2] * SKUS[i][4] + Math.round(1.65 * SKUS[i][3] * Math.sqrt(SKUS[i][4])))
const classifyStock = (qty: number, rop: number): StockStatus =>
  qty <= 0 ? 'stockout' : qty < rop / 2 ? 'critical' : qty < rop ? 'low' : qty > rop * 3.5 ? 'overstock' : 'ok'
const asRec = (v: unknown): Rec | null => (v && typeof v === 'object' ? (v as Rec) : null)
const pickStr = (r: Rec, keys: string[]) =>
  keys.map((k) => r[k]).find((v): v is string => typeof v === 'string' && v.trim() !== '')?.trim()
const pickNum = (r: Rec, keys: string[]) => {
  for (const k of keys) {
    const v = r[k]
    if ((typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v))) {
      return Number(v)
    }
  }
}
const matchesCell = (c: StockCell, branch: string, q: string) =>
  (!branch || branch === 'Semua cabang' || c.branch === branch) &&
  (!q || [c.skuFull, c.skuShort, c.branch].some((s) => s.toLowerCase().includes(q)))

function normalizeStatus(raw: string | undefined, qty: number, rop: number): StockStatus {
  const v = raw?.toLowerCase() ?? ''
  if (/out|habis/.test(v)) return 'stockout'
  if (/crit|hampir/.test(v)) return 'critical'
  if (/low|menipis/.test(v)) return 'low'
  if (/over|lebih/.test(v)) return 'overstock'
  if (/ok|aman|normal/.test(v)) return 'ok'
  return classifyStock(qty, rop)
}

const buildFallbackCells = (): StockCell[] =>
  FALLBACK_OH.flatMap((row, bIdx) =>
    row.map((qty, sIdx) => {
      const rop = calcRop(sIdx)
      return {
        key: `${bIdx}-${sIdx}`,
        branch: BRANCH_LIST[bIdx],
        branchIndex: bIdx,
        skuShort: SKUS[sIdx][0],
        skuFull: SKUS[sIdx][1],
        skuIndex: sIdx,
        qty,
        rop,
        daysLeft: Math.round(qty / SKUS[sIdx][2]),
        status: classifyStock(qty, rop),
      }
    }),
  )

function normalizeInventory(rawItems: unknown): StockCell[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return buildFallbackCells()
  const parsed = rawItems.reduce<StockCell[]>((acc, item, idx) => {
    const rec = asRec(item)
    if (!rec) return acc
    const skuRaw =
      pickStr(rec, ['productName', 'skuName', 'name', 'product', 'itemName']) ??
      pickStr(asRec(rec.product) ?? {}, ['name'])
    const branchRaw =
      pickStr(rec, ['branchName', 'branch', 'storeName', 'location']) ??
      pickStr(asRec(rec.branch) ?? {}, ['name'])
    const qty = pickNum(rec, ['onHand', 'stock', 'qty', 'quantity', 'currentStock', 'available'])
    if (!skuRaw || !branchRaw || qty === undefined) return acc
    const sLow = skuRaw.toLowerCase()
    const mSku = SKUS.findIndex(
      ([short, full]) => sLow.includes(full.toLowerCase()) || sLow.includes(short.toLowerCase()),
    )
    const skuIndex = mSku >= 0 ? mSku : idx % SKUS.length
    const mBranch = BRANCH_LIST.findIndex((b) => branchRaw.toLowerCase().includes(b.toLowerCase()))
    const rop = pickNum(rec, ['rop', 'reorderPoint', 'reorder_point']) ?? calcRop(skuIndex)
    const avg = pickNum(rec, ['avgDaily', 'dailyDemand', 'avg_daily_demand']) ?? SKUS[skuIndex][2]
    acc.push({
      key: `${branchRaw}-${skuRaw}-${idx}`,
      branch: branchRaw,
      branchIndex: mBranch >= 0 ? mBranch : 0,
      skuShort: mSku >= 0 ? SKUS[mSku][0] : skuRaw.split(' ')[0],
      skuFull: skuRaw,
      skuIndex,
      qty,
      rop,
      daysLeft:
        pickNum(rec, ['daysLeft', 'daysOfCover', 'days_of_cover', 'doc']) ??
        Math.round(qty / Math.max(1, avg)),
      status: normalizeStatus(pickStr(rec, ['status', 'stockStatus']), qty, rop),
    })
    return acc
  }, [])
  return parsed.length > 0 ? parsed : buildFallbackCells()
}

function normalizeActivities(rawSteps: unknown): ActivityEntry[] {
  if (!Array.isArray(rawSteps) || rawSteps.length === 0) return FALLBACK_ACTIVITY
  const parsed = rawSteps.reduce<ActivityEntry[]>((acc, step, idx) => {
    const rec = asRec(step)
    const rawTitle = rec && pickStr(rec, ['label', 'title', 'name', 'tool', 'step'])
    const detail = rec && pickStr(rec, ['detail', 'description', 'message', 'summary', 'output'])
    const isPlannedStage = Boolean(rawTitle && /^st-\d+$/i.test(rawTitle))
    const title =
      rawTitle && isPlannedStage
        ? detail ?? `Tahap ${idx + 1}`
        : rawTitle
          ? ACTIVITY_LABELS[rawTitle] ?? rawTitle
          : undefined
    if (!rec || !title) return acc
    const st = (pickStr(rec, ['status', 'state']) ?? '').toLowerCase()
    const tone: ActivityTone = /wait|approv|pause/.test(st)
      ? 'waiting'
      : /run|active|progress/.test(st)
        ? 'active'
        : /pend|queue/.test(st)
          ? 'pending'
          : 'done'
    acc.push({
      id: pickStr(rec, ['id']) ?? `step-${idx}`,
      title,
      detail: isPlannedStage ? '' : detail ?? '',
      durationMs: pickNum(rec, ['durationMs', 'duration_ms', 'latencyMs', 'duration']),
      tone,
    })
    return acc
  }, [])
  return parsed.length > 0 ? parsed : FALLBACK_ACTIVITY
}

function resolveStage(activeStep: unknown, running: boolean) {
  if (typeof activeStep === 'number' && Number.isFinite(activeStep) && activeStep >= 0) {
    return Math.min(STAGES.length - 1, activeStep)
  }
  if (typeof activeStep === 'string') {
    const raw = activeStep.trim().toLowerCase()
    if (raw in STAGE_KEY_INDEX) return STAGE_KEY_INDEX[raw]
    const idx = STAGES.findIndex((s) => raw.includes(s.toLowerCase()))
    if (idx >= 0) return idx
  }
  return running ? 0 : STAGES.length - 1
}

const STAGE_STEP_MS = 4800

function usePacedStage(target: number, active: boolean) {
  const [shown, setShown] = useState(target)
  const stageStartRef = useRef(0)

  if ((!active || target < shown) && shown !== target) setShown(target)

  useEffect(() => {
    stageStartRef.current = performance.now()
  }, [shown])

  useEffect(() => {
    if (!active || shown >= target) return
    const wait = Math.max(0, STAGE_STEP_MS - (performance.now() - stageStartRef.current))
    const id = window.setTimeout(() => setShown((s) => Math.min(target, s + 1)), wait)
    return () => window.clearTimeout(id)
  }, [target, shown, active])

  return shown
}

const TASK_KIND_LABEL: Record<FieldTask['kind'], string> = {
  ship_transfer: 'Kirim transfer',
  receive_transfer: 'Terima transfer',
  fill_shelf: 'Isi rak',
  receive_po: 'Terima barang PO',
  transfer_dispatch: 'Kirim transfer',
  transfer_receive: 'Terima transfer',
  shelf_fill: 'Isi rak',
  po_receive: 'Terima barang PO',
  stock_count: 'Hitung stok',
}

export function CommandCenterPage() {
  const navigate = useNavigate()
  const branch = useUiStore((s) => s.branch)
  const search = useUiStore((s) => s.search)
  const user = useAuthStore((s) => s.user)
  const agent = useOutletContext<AgentController>()
  const [goal, setGoal] = useState(DEFAULT_GOAL)
  const [isStarting, setIsStarting] = useState(false)
  const stepperRef = useRef<HTMLOListElement | null>(null)
  const stepRefs = useRef<(HTMLLIElement | null)[]>([])
  const pendingScrollRef = useRef(false)
  const setSearch = useUiStore((s) => s.setSearch)
  const summaryQuery = useQuery({ queryKey: ['dashboard'], queryFn: getDashboardSummary })
  const inventoryQuery = useQuery({ queryKey: ['inventory', branch], queryFn: () => getAllInventory() })
  const inventoryItems = useMemo(() => inventoryQuery.data?.data ?? [], [inventoryQuery.data?.data])

  const handleHeatmapJump = (status?: StockStatus | 'all', product?: string) => {
    if (product) setSearch(product)
    else if (status && status !== 'all') setSearch(STATUS_LABEL[status])
    navigate('/inventory')
  }

  const pendingCount = summaryQuery.data?.pendingApprovals ?? 0
  const searchLower = search.trim().toLowerCase()
  const stockCells = useMemo(() => normalizeInventory(inventoryQuery.data?.data), [inventoryQuery.data?.data])
  const branchNames = useMemo(() => Array.from(new Set(stockCells.map((c) => c.branch))), [stockCells])
  const statusCounts = useMemo(
    () =>
      stockCells.reduce(
        (acc, c) => {
          if (!matchesCell(c, branch, '')) return acc
          if (c.status === 'stockout' || c.status === 'critical' || c.status === 'low') acc[c.status] += 1
          return acc
        },
        { stockout: 0, critical: 0, low: 0 },
      ),
    [stockCells, branch],
  )
  const urgentItems = useMemo(
    () =>
      stockCells
        .filter((c) => c.status !== 'ok' && c.status !== 'overstock' && matchesCell(c, branch, searchLower))
        .sort(
          (a, b) =>
            SEVERITY_RANK[a.status] - SEVERITY_RANK[b.status] ||
            a.daysLeft - b.daysLeft ||
            a.branchIndex - b.branchIndex,
        )
        .slice(0, 4),
    [stockCells, branch, searchLower],
  )

  const activities = useMemo(() => normalizeActivities(agent.steps), [agent.steps])
  const lastStage = STAGES.length - 1
  const rawWaiting = agent.awaitingApproval

  const stageTarget = useMemo(() => {
    if (rawWaiting) return 4
    if (agent.executing) {
      const tasks = agent.fieldTasks
      if (agent.auditClosedAt) return agent.telegram ? lastStage : 8
      if (tasks.length === 0) return 5
      return tasks.every((task) => task.status === 'done') ? 7 : 5
    }
    if (agent.auditClosedAt) return agent.telegram ? lastStage : 8
    if (agent.brief) return 3
    if (agent.running || isStarting) return Math.min(resolveStage(agent.activeStep, true), 3)
    return lastStage
  }, [
    rawWaiting,
    agent.executing,
    agent.fieldTasks,
    agent.auditClosedAt,
    agent.telegram,
    agent.brief,
    agent.running,
    isStarting,
    agent.activeStep,
    lastStage,
  ])

  const currentStage = usePacedStage(stageTarget, agent.running || isStarting)
  const busy = (agent.running || isStarting) && !rawWaiting && !agent.executing
  const waiting = rawWaiting
  const executing = agent.executing
  const hasProposal = pendingCount > 0 || waiting
  const canStartRun = canDo(user?.role, 'run:start')
  const canCloseRun = canDo(user?.role, 'run:close')
  const canDecide = canDo(user?.role, 'approval:decide')
  const canReceive = canDo(user?.role, 'transfer:receive')
  const canCompleteTask = canDo(user?.role, 'field_task:complete')
  const roleLabel = user?.role ? ROLE_LABEL[user.role] : ''
  const attentionCount = statusCounts.stockout + statusCounts.critical + statusCounts.low
  const runActive =
    agent.running || isStarting || executing || waiting || Boolean(agent.brief) || Boolean(agent.auditClosedAt)

  const greetingText = busy && pendingCount > 0
    ? `${roleLabel || 'Ringkasan operasional'} · ${pendingCount} usulan sebelumnya masih menunggu`
    : waiting && canStartRun
      ? `${roleLabel || 'Ringkasan operasional'} · Selesaikan persetujuan untuk analisis baru`
      : roleLabel || 'Ringkasan operasional'

  useEffect(() => {
    if (!pendingScrollRef.current || !runActive) return
    pendingScrollRef.current = false
    stepperRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [runActive, isStarting])

  useEffect(() => {
    if (!runActive) return
    const list = stepperRef.current
    const item = stepRefs.current[currentStage]
    if (!list || !item || list.scrollWidth <= list.clientWidth) return
    const listRect = list.getBoundingClientRect()
    const itemRect = item.getBoundingClientRect()
    const maxScroll = list.scrollWidth - list.clientWidth
    const targetLeft = list.scrollLeft + (itemRect.left - listRect.left) - (list.clientWidth - itemRect.width) / 2
    list.scrollTo({ left: Math.max(0, Math.min(maxScroll, targetLeft)), behavior: 'smooth' })
  }, [currentStage, runActive])

  const handleAnalyze = async () => {
    if (isStarting || agent.running || waiting) return
    pendingScrollRef.current = true
    setIsStarting(true)
    try {
      await agent.startRun(goal.trim() || DEFAULT_GOAL, 'simulation')
    } finally {
      setIsStarting(false)
    }
  }

  const handleStartClick = () => {
    if (!canStartRun) {
      alertRoleRequired(['ops_manager'], { action: 'run:start' })
      return
    }
    void handleAnalyze()
  }

  return (
    <div className="cc-page">
      <section className="cc-hero">
        <div className="cc-hero-top">
          <div className="cc-hero-copy">
            <span className="cc-greeting">{greetingText}</span>
            <h1>
              {executing
                ? 'Tugas lapangan sedang dikerjakan'
                : busy
                  ? 'Menganalisis stok semua cabang…'
                  : hasProposal
                    ? `${Math.max(pendingCount, waiting ? 1 : 0)} usulan menunggu keputusan`
                    : inventoryQuery.isLoading
                      ? 'Memuat stok…'
                      : inventoryQuery.isError
                        ? 'Stok belum bisa dimuat'
                        : attentionCount > 0
                          ? `${attentionCount} stok perlu ditindak`
                          : 'Semua stok aman'}
            </h1>
            <div className="cc-hero-controls" data-tour="cc-hero-controls">
              {canStartRun && (
                <input
                  type="text"
                  className="cc-goal-input"
                  value={goal}
                  aria-label="Instruksi analisis AI"
                  placeholder={DEFAULT_GOAL}
                  disabled={busy || waiting}
                  onChange={(e) => setGoal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !busy && !waiting) handleStartClick()
                  }}
                />
              )}
              <div className="cc-hero-actions" data-tour="cc-analysis">
                {busy ? (
                  <>
                    <button type="button" className="cc-btn cc-btn-primary" disabled>
                      <span className="cc-spinner" aria-hidden="true" />
                      Menganalisis…
                    </button>
                    {canStartRun && (
                      <button type="button" className="cc-btn cc-btn-ghost" onClick={() => void agent.cancelRun()}>
                        Batal
                      </button>
                    )}
                  </>
                ) : executing ? (
                  <>
                    <button type="button" className="cc-btn cc-btn-primary" disabled>
                      <span className="cc-spinner" aria-hidden="true" />
                      Mengeksekusi tugas lapangan…
                    </button>
                    {canCloseRun && (
                      <button type="button" className="cc-btn cc-btn-ghost" onClick={() => void agent.closeRun()}>
                        Tutup run
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {!canStartRun && !(hasProposal && canDecide) && (
                      <button
                        type="button"
                        className="cc-btn cc-btn-primary"
                        onClick={() => navigate(canReceive ? '/transfers' : '/inventory')}
                      >
                        {canReceive ? 'Terima barang' : 'Lihat stok'}
                      </button>
                    )}
                    {hasProposal && canDecide && (
                      <button type="button" className="cc-btn cc-btn-primary" onClick={() => navigate('/approvals')}>
                        Tinjau usulan
                      </button>
                    )}
                    {canStartRun ? (
                      waiting ? (
                        !canDecide && (
                          <button
                            type="button"
                            data-tour="cc-start"
                            className="cc-btn cc-btn-ghost"
                            disabled
                            title="Selesaikan persetujuan dulu"
                          >
                            <Clock size={14} strokeWidth={2.4} aria-hidden="true" />
                            Menunggu persetujuan
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          data-tour="cc-start"
                          className={`cc-btn ${hasProposal ? 'cc-btn-ghost' : 'cc-btn-primary'}`}
                          onClick={handleStartClick}
                        >
                          Mulai analisis
                        </button>
                      )
                    ) : (
                      <RoleLockButton action="run:start" className="cc-btn cc-btn-ghost">
                        Mulai analisis
                      </RoleLockButton>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
          <TeamAvatars
         running={busy}
         waitingApproval={waiting}
         completed={waiting || Boolean(agent.brief) || Boolean(agent.auditClosedAt)}
         stage={Math.min(currentStage, 4)}
         pendingCount={pendingCount}
         stockoutCount={statusCounts.stockout}
         criticalCount={statusCounts.critical}
         lowCount={statusCounts.low}
         conflictCount={agent.conflicts.length}
         divisions={agent.divisions}
         stageMs={STAGE_STEP_MS}
         onReview={() => navigate('/approvals')}
         onInspectInventory={() => navigate('/inventory')}
       />
        </div>

        {runActive && (
          <ol ref={stepperRef} className="cc-stepper" aria-label="Tahap alur kerja AI" data-tour="cc-stepper">
            {STAGES.map((label, idx) => {
              const isDone =
                idx < currentStage ||
                (idx === currentStage &&
                  (agent.auditClosedAt !== null || (agent.telegram && idx === lastStage)))
              const isWaitingStep = waiting && idx === currentStage
              const isLoadingStep = (busy || executing) && idx === currentStage
              return (
                <li
                  ref={(el) => {
                    stepRefs.current[idx] = el
                  }}
                  className={`cc-step ${
                    isDone
                      ? 'is-done'
                      : isWaitingStep
                        ? 'is-waiting'
                        : idx === currentStage
                          ? 'is-active'
                          : 'is-pending'
                  }`}
                  key={label}
                >
                  <span className="cc-step-node">
                    {isDone ? (
                      <Check size={12} strokeWidth={3} />
                    ) : isWaitingStep ? (
                      <Clock size={12} strokeWidth={2.6} />
                    ) : isLoadingStep ? (
                      <Loader2 className="cc-step-spin" size={12} strokeWidth={2.8} />
                    ) : (
                      idx + 1
                    )}
                  </span>
                  <span className="cc-step-label">{label}</span>
                  {idx < STAGES.length - 1 && (
                    <i className={`cc-step-line ${isDone ? 'is-filled' : ''}`} aria-hidden="true" />
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </section>

      {(agent.snapshotId || agent.divisions.some((d) => d.status !== 'pending') || agent.brief) && (
        <section className="cc-card" aria-label="Snapshot dan 4 divisi" data-tour="cc-divisions">
          <div className="cc-card-head">
            <h2>Kerja 4 divisi</h2>
            {!busy && (agent.brief || agent.snapshotId) && canDecide && (
              <button type="button" className="cc-btn cc-btn-ghost cc-brief-link" onClick={() => navigate('/brief')}>
                Buka Brief Manager
              </button>
            )}
          </div>
          <div className="cc-division-grid">
            {agent.divisions.map((division) => {
              const owner = DIVISION_OWNER[division.division]
              return (
                <div key={division.division} className={`cc-division-card tone-${division.status}`}>
                  <div className="cc-division-head">
                    <b>{division.label || owner.label}</b>
                    <small>
                      {owner.role ? ROLE_LABEL[owner.role] : ''} · {division.agent || owner.agent}
                    </small>
                  </div>
                  <span className="cc-chip">
                    {division.status === 'running'
                      ? 'Bekerja'
                      : division.status === 'done'
                        ? 'Selesai'
                        : division.status === 'failed'
                          ? 'Gagal'
                          : 'Menunggu'}
                  </span>
                  <p>{division.summary || '—'}</p>
                  {division.findings && division.findings.length > 0 && (
                    <ul>
                      {division.findings.map((finding) => (
                        <li key={finding}>{finding}</li>
                      ))}
                    </ul>
                  )}
                  <small className="cc-division-meta">{DIVISION_BADGE[division.division]}</small>
                </div>
              )
            })}
          </div>
          {agent.brief && (
            <div className="cc-brief">
              <div>
                <span className="cc-chip">Brief</span>
                <b>{agent.brief.title}</b>
                <p>{agent.brief.summary}</p>
              </div>
              {agent.conflicts.length > 0 && (
                <div className="cc-conflicts">
                  <b>Konflik terdeteksi ({agent.conflicts.length})</b>
                  <ul>
                    {agent.conflicts.map((conflict) => (
                      <li key={conflict.id}>
                        <b>{conflict.title}</b> — {conflict.detail}
                        {conflict.resolution && <em> Resolusi: {conflict.resolution}</em>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {agent.fieldTasks.length > 0 && (
        <section className="cc-card" aria-label="Tugas lapangan" data-tour="cc-field-tasks">
          <div className="cc-card-head">
            <h2>Tugas lapangan</h2>
          </div>
          <ul className="cc-field-tasks">
            {agent.fieldTasks.map((task) => {
              const done = task.status === 'done'
              return (
                <li key={task.id} className={`cc-field-task ${done ? 'is-done' : ''}`}>
                  <div>
                    <b>{task.label}</b>
                    <small>
                      {task.role === 'warehouse_staff' ? 'Staf Gudang' : 'Staf Toko'} ·{' '}
                      {TASK_KIND_LABEL[task.kind] ?? task.kind}
                    </small>
                    <p>{task.detail}</p>
                  </div>
                  <span className={`cc-chip ${done ? '' : 'tone-low'}`}>{done ? 'Selesai' : 'Menunggu'}</span>
                  {!done && (task.role === 'warehouse_staff' || task.role === 'store_staff') && (
                    canCompleteTask && user?.role === task.role ? (
                      <button type="button" className="cc-btn cc-btn-ghost" onClick={() => agent.reportFieldTask(task.id)}>
                        Tandai selesai
                      </button>
                    ) : (
                      <RoleLockButton action="field_task:complete" className="cc-btn cc-btn-ghost">
                        Tandai selesai
                      </RoleLockButton>
                    )
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {(agent.auditClosedAt || agent.telegram) && (
        <section className="cc-card" aria-label="Penutupan audit dan laporan akhir">
          <div className="cc-card-head">
            <h2>Penutupan & laporan akhir</h2>
          </div>
          <div className="cc-closure-grid">
            <div className={`cc-closure-item ${agent.auditClosedAt ? 'is-done' : ''}`}>
              <CircleCheck size={17} />
              <div>
                <b>Audit ditutup</b>
                <small>
                  {agent.auditClosedAt
                    ? `Ditutup pada ${new Date(agent.auditClosedAt).toLocaleString('id-ID')}`
                    : 'Belum ditutup'}
                </small>
              </div>
            </div>
            <div className={`cc-closure-item ${agent.telegram?.status === 'sent' ? 'is-done' : ''}`}>
              <CircleCheck size={17} />
              <div>
                <b>Laporan akhir dikirim ke Telegram</b>
                <small>
                  {agent.telegram
                    ? `${agent.telegram.status === 'sent' ? 'Terkirim' : agent.telegram.status}${
                        agent.telegram.chat ? ` · ${agent.telegram.chat}` : ''
                      }${
                        agent.telegram.sentAt
                          ? ` · ${new Date(agent.telegram.sentAt).toLocaleString('id-ID')}`
                          : ''
                      }`
                    : 'Dikirim di akhir setelah audit ditutup'}
                </small>
                {agent.telegram?.preview && <p>{agent.telegram.preview}</p>}
              </div>
            </div>
          </div>
        </section>
      )}

      {summaryQuery.isError && <EmptyState title="Ringkasan gagal dimuat" description={summaryQuery.error.message} />}
      {inventoryQuery.isError && (
        <EmptyState title="Heatmap stok gagal dimuat" description={inventoryQuery.error.message} />
      )}

      <div className="cc-grid">
        <section className="cc-card cc-heatmap-card" data-tour="cc-heatmap" data-tour-ready={!inventoryQuery.isLoading ? '' : undefined}>
          <BranchHeatmap
            branch={branch}
            items={inventoryItems}
            branchOrder={[...BRANCH_LIST, ...branchNames]}
            branchHealth={summaryQuery.data?.branchHealth ?? []}
            loading={inventoryQuery.isLoading}
            onViewInventory={handleHeatmapJump}
          />
        </section>

        <section className="cc-card cc-action-card">
          <div className="cc-card-head">
            <h2>Perlu tindakan</h2>
          </div>
          {inventoryQuery.isLoading ? (
            <div className="cc-skel-list" aria-busy="true" aria-label="Memuat daftar tindakan">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div className="cc-skel-row-item" key={idx}>
                  <span className="cc-skel-circle" />
                  <span className="cc-skel-lines">
                    <i style={{ width: '62%' }} />
                    <i style={{ width: '85%' }} />
                  </span>
                </div>
              ))}
            </div>
          ) : urgentItems.length === 0 ? (
            <p className="cc-empty-copy">Tidak ada stok kritis yang cocok dengan filter saat ini.</p>
          ) : (
            <div className="cc-action-list">
              {urgentItems.map((item) => (
                <button
                  type="button"
                  key={item.key}
                  className="cc-action-item"
                  onClick={() => navigate('/inventory')}
                >
                  <span className={`cc-action-letter tone-${item.status}`}>
                    {item.skuFull.charAt(0).toUpperCase()}
                  </span>
                  <span className="cc-action-copy">
                    <b>{item.skuFull}</b>
                    <small>
                      {item.branch} · sisa {item.qty}, cukup {item.daysLeft} hari
                    </small>
                  </span>
                  <span className={`cc-chip tone-${item.status}`}>{STATUS_LABEL[item.status]}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {activities.length > 0 && (
        <section className="cc-card cc-activity-card">
          <div className="cc-card-head">
            <h2>Aktivitas tim AI</h2>
          </div>
          <ul className="cc-activity-list">
            {activities.map((item) => (
              <li className="cc-activity-row" key={item.id}>
                <span className={`cc-activity-icon is-${item.tone}`} aria-hidden="true">
                  {item.tone === 'waiting' ? (
                    <Clock size={17} strokeWidth={2} />
                  ) : (
                    <CircleCheck size={17} strokeWidth={2} />
                  )}
                </span>
                <div className="cc-activity-copy">
                  <div className="cc-activity-title">
                    <b>{item.title}</b>
                    {item.durationMs !== undefined && (
                      <span className="cc-duration">{Math.round(item.durationMs)} ms</span>
                    )}
                  </div>
                  {item.detail && <p>{item.detail}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}