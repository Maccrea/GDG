import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useOutletContext } from 'react-router'
import { Check, CircleCheck, Clock, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { getDashboardSummary } from './api'
import { getInventory } from '../inventory/api'
import { useUiStore } from '../../stores/ui-store'
import type { AgentController } from './hooks/useAgentStream'
import { TableSkeleton } from '../../components/shared/TableSkeleton'
import { EmptyState } from '../../components/shared/EmptyState'
import { TeamAvatars } from './components/TeamAvatars'

type StockStatus = 'stockout' | 'critical' | 'low' | 'ok' | 'overstock'
type ActivityTone = 'done' | 'waiting' | 'active' | 'pending'
type Rec = Record<string, unknown>
type StockCell = { key: string; branch: string; branchIndex: number; skuShort: string; skuFull: string; skuIndex: number; qty: number; rop: number; daysLeft: number; status: StockStatus }
type ActivityEntry = { id: string; title: string; detail: string; durationMs?: number; tone: ActivityTone }

const STAGES = ['Memindai stok', 'Menghitung kebutuhan', 'Memilih supplier', 'Menyusun PO', 'Persetujuan']
const ACTIVITY_LABELS: Record<string, string> = {
  get_inventory_snapshot: 'Memindai stok cabang',
  forecast_demand: 'Menghitung kebutuhan',
  get_warehouse_stock: 'Mengecek stok gudang',
  get_supplier_options: 'Memilih supplier',
  create_purchase_requisition: 'Membuat requisition',
  draft_purchase_order: 'Membuat draft PO',
  approval: 'Menunggu persetujuan',
}
const BRANCH_LIST = ['Cabang A', 'Cabang B', 'Cabang C', 'Cabang D']
// [short, full, avgDaily, sigmaDaily, leadTime]
const SKUS = [
  ['Mie', 'Mie Goreng', 9, 4.9, 3], ['Kopi', 'Kopi Sachet', 14, 5, 2], ['Susu', 'Susu UHT', 11, 4, 3],
  ['Teh', 'Teh Botol', 10, 3, 2], ['Gula', 'Gula 1 kg', 8, 3, 4], ['Sabun', 'Sabun Cair', 6, 2, 3], ['Minyak', 'Minyak Goreng', 7, 3, 3],
] as const
const FALLBACK_OH = [[18, 120, 40, 200, 0, 55, 70], [0, 30, 15, 90, 100, 10, 25], [45, 70, 60, 30, 150, 40, 200], [30, 0, 6, 40, 60, 100, 35]]
const FALLBACK_ACTIVITY: ActivityEntry[] = [
  { id: 'wait-approval', title: 'Menunggu persetujuanmu', detail: 'Tim AI berhenti di sini sampai kamu memutuskan.', tone: 'waiting' },
  { id: 'draft-po', title: 'Menyusun PO', detail: 'Draft PO siap, total Rp1.968.000.', durationMs: 64, tone: 'done' },
  { id: 'supplier', title: 'Memilih supplier', detail: 'PT Sumber Pangan terpilih dengan skor 0,87.', durationMs: 96, tone: 'done' },
  { id: 'forecast', title: 'Menghitung kebutuhan', detail: 'Mie Goreng Cabang A: rata-rata 9/hari, ROP 41, stok tinggal 18.', durationMs: 218, tone: 'done' },
  { id: 'scan', title: 'Memindai stok', detail: '2 produk habis dan 3 hampir habis ditemukan.', durationMs: 142, tone: 'done' },
]
const STATUS_LABEL: Record<StockStatus, string> = { stockout: 'Habis', critical: 'Hampir habis', low: 'Mulai menipis', ok: 'Aman', overstock: 'Berlebih' }
const SEVERITY_RANK: Record<StockStatus, number> = { stockout: 0, critical: 1, low: 2, ok: 3, overstock: 4 }
const DEFAULT_GOAL = 'Cek stok kritis semua cabang dan usulkan PO terbaik'

const calcRop = (i: number) => Math.round(SKUS[i][2] * SKUS[i][4] + Math.round(1.65 * SKUS[i][3] * Math.sqrt(SKUS[i][4])))
const classifyStock = (qty: number, rop: number): StockStatus =>
  qty <= 0 ? 'stockout' : qty < rop / 2 ? 'critical' : qty < rop ? 'low' : qty > rop * 3.5 ? 'overstock' : 'ok'
const asRec = (v: unknown): Rec | null => (v && typeof v === 'object' ? (v as Rec) : null)
const pickStr = (r: Rec, keys: string[]) => keys.map((k) => r[k]).find((v): v is string => typeof v === 'string' && v.trim() !== '')?.trim()
const pickNum = (r: Rec, keys: string[]) => {
  for (const k of keys) {
    const v = r[k]
    if ((typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v))) return Number(v)
  }
}
const matchesCell = (c: StockCell, branch: string, q: string) =>
  (!branch || branch === 'Semua cabang' || c.branch === branch) && (!q || [c.skuFull, c.skuShort, c.branch].some((s) => s.toLowerCase().includes(q)))

function getGreeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(new Date()))
  return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam'
}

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
  FALLBACK_OH.flatMap((row, bIdx) => row.map((qty, sIdx) => {
    const rop = calcRop(sIdx)
    return { key: `${bIdx}-${sIdx}`, branch: BRANCH_LIST[bIdx], branchIndex: bIdx, skuShort: SKUS[sIdx][0], skuFull: SKUS[sIdx][1], skuIndex: sIdx, qty, rop, daysLeft: Math.round(qty / SKUS[sIdx][2]), status: classifyStock(qty, rop) }
  }))

function normalizeInventory(rawItems: unknown): StockCell[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return buildFallbackCells()
  const parsed = rawItems.reduce<StockCell[]>((acc, item, idx) => {
    const rec = asRec(item)
    if (!rec) return acc
    const skuRaw = pickStr(rec, ['productName', 'skuName', 'name', 'product', 'itemName']) ?? pickStr(asRec(rec.product) ?? {}, ['name'])
    const branchRaw = pickStr(rec, ['branchName', 'branch', 'storeName', 'location']) ?? pickStr(asRec(rec.branch) ?? {}, ['name'])
    const qty = pickNum(rec, ['onHand', 'stock', 'qty', 'quantity', 'currentStock', 'available'])
    if (!skuRaw || !branchRaw || qty === undefined) return acc
    const sLow = skuRaw.toLowerCase()
    const mSku = SKUS.findIndex(([short, full]) => sLow.includes(full.toLowerCase()) || sLow.includes(short.toLowerCase()))
    const skuIndex = mSku >= 0 ? mSku : idx % SKUS.length
    const mBranch = BRANCH_LIST.findIndex((b) => branchRaw.toLowerCase().includes(b.toLowerCase()))
    const rop = pickNum(rec, ['rop', 'reorderPoint', 'reorder_point']) ?? calcRop(skuIndex)
    const avg = pickNum(rec, ['avgDaily', 'dailyDemand', 'avg_daily_demand']) ?? SKUS[skuIndex][2]
    acc.push({
      key: `${branchRaw}-${skuRaw}`, branch: branchRaw, branchIndex: mBranch >= 0 ? mBranch : 0,
      skuShort: mSku >= 0 ? SKUS[mSku][0] : skuRaw.split(' ')[0], skuFull: skuRaw, skuIndex, qty, rop,
      daysLeft: pickNum(rec, ['daysLeft', 'daysOfCover', 'days_of_cover', 'doc']) ?? Math.round(qty / Math.max(1, avg)),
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
    const tone: ActivityTone = /wait|approv|pause/.test(st) ? 'waiting' : /run|active|progress/.test(st) ? 'active' : /pend|queue/.test(st) ? 'pending' : 'done'
    acc.push({ id: pickStr(rec, ['id']) ?? `step-${idx}`, title, detail: isPlannedStage ? '' : detail ?? '', durationMs: pickNum(rec, ['durationMs', 'duration_ms', 'latencyMs', 'duration']), tone })
    return acc
  }, [])
  return parsed.length > 0 ? parsed.reverse() : FALLBACK_ACTIVITY
}

function resolveStage(activeStep: unknown, running: boolean) {
  if (typeof activeStep === 'number' && Number.isFinite(activeStep) && activeStep >= 0) {
    return Math.min(STAGES.length - 1, activeStep)
  }
  const idx =
    typeof activeStep === 'string'
      ? STAGES.findIndex((s) => activeStep.toLowerCase().includes(s.toLowerCase()))
      : -1
  return idx >= 0 ? idx : running ? 0 : 4
}

// Satu tahap tampil ±4,4 dtk: cukup untuk 2 balon dialog (kerja -> hasil) yang terbaca santai.
// TeamAvatars memakai angka yang sama lewat prop stageMs, jadi dialog & stepper selalu sejalan.
const STAGE_STEP_MS = 4400

// Backend/mock bisa mengirim semua tahap dalam sekejap; tampilkan satu tahap per STAGE_STEP_MS supaya terasa "bekerja".
function usePacedStage(target: number, active: boolean) {
  const [shown, setShown] = useState(target)
  const stageStartRef = useRef(0)

  // Reset langsung di render (tanpa kedip satu frame) saat run baru dimulai / berhenti.
  if ((!active || target < shown) && shown !== target) setShown(target)

  useEffect(() => {
    stageStartRef.current = performance.now()
  }, [shown])

  useEffect(() => {
    if (!active || shown >= target) return
    // Hitung sisa waktu supaya perubahan target di tengah tahap tidak memperpanjang tahap itu.
    const wait = Math.max(0, STAGE_STEP_MS - (performance.now() - stageStartRef.current))
    const id = window.setTimeout(() => setShown((s) => Math.min(target, s + 1)), wait)
    return () => window.clearTimeout(id)
  }, [target, shown, active])

  return shown
}

export function CommandCenterPage() {
  const navigate = useNavigate()
  const branch = useUiStore((s) => s.branch)
  const search = useUiStore((s) => s.search)
  const agent = useOutletContext<AgentController>()
  const [goal, setGoal] = useState(DEFAULT_GOAL)
  const summaryQuery = useQuery({ queryKey: ['dashboard'], queryFn: getDashboardSummary })
  const inventoryQuery = useQuery({ queryKey: ['inventory', branch], queryFn: () => getInventory() })

  const pendingCount = summaryQuery.data?.pendingApprovals ?? 0
  const searchLower = search.trim().toLowerCase()
  const stockCells = useMemo(() => normalizeInventory(inventoryQuery.data?.data), [inventoryQuery.data?.data])
  const branchNames = useMemo(() => Array.from(new Set(stockCells.map((c) => c.branch))), [stockCells])
  const skuColumns = useMemo(() => Array.from(new Map(stockCells.map((c) => [c.skuShort, c.skuFull] as const)).entries()).map(([short, full]) => ({ short, full })), [stockCells])
  const cellLookup = useMemo(() => new Map(stockCells.map((c) => [`${c.branch}::${c.skuShort}`, c] as const)), [stockCells])
  const statusCounts = useMemo(() => stockCells.reduce((acc, c) => {
    if (c.status === 'stockout' || c.status === 'critical' || c.status === 'low') acc[c.status] += 1
    return acc
  }, { stockout: 0, critical: 0, low: 0 }), [stockCells])
  const urgentItems = useMemo(() => stockCells
    .filter((c) => c.status !== 'ok' && c.status !== 'overstock' && matchesCell(c, branch, searchLower))
    .sort((a, b) => SEVERITY_RANK[a.status] - SEVERITY_RANK[b.status] || a.daysLeft - b.daysLeft || a.branchIndex - b.branchIndex)
    .slice(0, 4), [stockCells, branch, searchLower])

  const activities = useMemo(() => normalizeActivities(agent.steps), [agent.steps])
  // Run masih "hidup" di backend saat menunggu persetujuan, tapi tim AI sebenarnya sudah selesai bekerja.
  const lastStage = STAGES.length - 1
  const rawWaiting = agent.awaitingApproval
  const currentStage = usePacedStage(rawWaiting ? lastStage : resolveStage(agent.activeStep, agent.running), agent.running)
  const busy = agent.running && (!rawWaiting || currentStage < lastStage)
  const waiting = rawWaiting && !busy
  const hasProposal = pendingCount > 0 || waiting
  const handleAnalyze = () => void agent.startRun(goal.trim() || DEFAULT_GOAL, 'simulation')
  const handleCellClick = (c: StockCell) => toast.info(`${c.skuFull} · ${c.branch}: stok ${c.qty} (ROP ${c.rop}, cukup ±${c.daysLeft} hari) — ${STATUS_LABEL[c.status]}.`)

  return (
    <div className="cc-page">
      <section className="cc-hero">
        <div className="cc-hero-top">
          <div className="cc-hero-copy">
            <span className="cc-greeting">{getGreeting()}, Manajer</span>
            <h1>{pendingCount > 0 ? `Ada ${pendingCount} usulan yang menunggu keputusanmu` : waiting ? 'Ada usulan yang menunggu keputusanmu' : 'Semua stok cabang siap dipantau'}</h1>
            <p>{hasProposal ? 'PO sudah disiapkan. Periksa dulu, lalu setujui, ubah, atau tolak.' : 'Jalankan analisis tim AI untuk memindai stok dan menyusun rekomendasi.'}</p>
            <div className="cc-hero-controls">
              <input type="text" className="cc-goal-input" value={goal} aria-label="Instruksi analisis AI" placeholder={DEFAULT_GOAL} onChange={(e) => setGoal(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !agent.running) handleAnalyze() }} />
              <div className="cc-hero-actions">
                {busy ? (
                  <>
                    <button type="button" className="cc-btn cc-btn-primary" disabled><span className="cc-spinner" aria-hidden="true" />Menganalisis…</button>
                    <button type="button" className="cc-btn cc-btn-ghost" onClick={() => void agent.cancelRun()}>Batal</button>
                  </>
                ) : (
                  <>
                    {hasProposal && <button type="button" className="cc-btn cc-btn-primary" onClick={() => navigate('/approvals')}>Tinjau usulan</button>}
                    <button type="button" className={`cc-btn ${hasProposal ? 'cc-btn-ghost' : 'cc-btn-primary'}`} disabled={waiting} title={waiting ? 'Selesaikan persetujuan dulu' : undefined} onClick={handleAnalyze}>
                      {waiting ? <><Clock size={14} strokeWidth={2.4} aria-hidden="true" />Menunggu persetujuanmu</> : 'Mulai analisis'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
          <TeamAvatars
  running={busy}
  waitingApproval={waiting}
  stage={currentStage}
  pendingCount={pendingCount}
  stockoutCount={statusCounts.stockout}
  criticalCount={statusCounts.critical}
  lowCount={statusCounts.low}
  stageMs={STAGE_STEP_MS}
  onReview={() => navigate('/approvals')}
  onInspectInventory={() => navigate('/inventory')}
/>
        </div>
        <ol className="cc-stepper" aria-label="Tahap alur kerja AI">
          {STAGES.map((label, idx) => {
            const isDone = idx < currentStage
            const isWaitingStep = waiting && idx === currentStage
            const isLoadingStep = busy && idx === currentStage
            return (
              <li className={`cc-step ${isDone ? 'is-done' : isWaitingStep ? 'is-waiting' : idx === currentStage ? 'is-active' : 'is-pending'}`} key={label}>
                <span className="cc-step-node">{isDone ? <Check size={12} strokeWidth={3} /> : isWaitingStep ? <Clock size={12} strokeWidth={2.6} /> : isLoadingStep ? <Loader2 className="cc-step-spin" size={12} strokeWidth={2.8} /> : idx + 1}</span>
                <span className="cc-step-label">{label}</span>
                {idx < STAGES.length - 1 && <i className={`cc-step-line ${isDone ? 'is-filled' : ''}`} aria-hidden="true" />}
              </li>
            )
          })}
        </ol>
      </section>

      {summaryQuery.isError && <EmptyState title="Ringkasan gagal dimuat" description={summaryQuery.error.message} />}
      {inventoryQuery.isError && <EmptyState title="Heatmap stok gagal dimuat" description={inventoryQuery.error.message} />}

      <div className="cc-grid">
        {inventoryQuery.isLoading ? <><TableSkeleton rows={4} /><TableSkeleton rows={4} /></> : (
          <>
            <section className="cc-card cc-heatmap-card">
              <div className="cc-card-head">
                <h2>Peta stok cabang</h2>
                <p>Tiap kotak adalah jumlah stok satu produk. Klik untuk melihat hitungannya.</p>
              </div>
              <div className="cc-summary-pills">
                <span className="cc-chip tone-stockout">{statusCounts.stockout} habis</span>
                <span className="cc-chip tone-critical">{statusCounts.critical} hampir habis</span>
                <span className="cc-chip tone-low">{statusCounts.low} mulai menipis</span>
              </div>
              <div className="cc-heatmap-scroll">
                <div className="cc-heatmap" style={{ gridTemplateColumns: `76px repeat(${skuColumns.length}, minmax(44px, 1fr))` }}>
                  <span className="cc-heatmap-corner" aria-hidden="true" />
                  {skuColumns.map((col) => <span className="cc-col-label" key={col.short} title={col.full}>{col.short}</span>)}
                  {(branchNames.length > 0 ? branchNames : BRANCH_LIST).map((bName) => (
                    <div className="cc-heatmap-row" key={bName}>
                      <span className="cc-row-label">{bName}</span>
                      {skuColumns.map((col) => {
                        const cell = cellLookup.get(`${bName}::${col.short}`)
                        if (!cell) return <span className="cc-tile is-empty" key={`${bName}-${col.short}`}>-</span>
                        return (
                          <button type="button" key={cell.key} onClick={() => handleCellClick(cell)}
                            className={`cc-tile tone-${cell.status} ${matchesCell(cell, branch, searchLower) ? '' : 'is-dimmed'}`}
                            title={`${cell.skuFull} · ${cell.branch} (${STATUS_LABEL[cell.status]})`}>{cell.qty}</button>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <section className="cc-card cc-action-card">
              <div className="cc-card-head"><h2>Perlu tindakan</h2></div>
              {urgentItems.length === 0 ? <p className="cc-empty-copy">Tidak ada stok kritis yang cocok dengan filter saat ini.</p> : (
                <div className="cc-action-list">
                  {urgentItems.map((item) => (
                    <button type="button" key={item.key} className="cc-action-item" onClick={() => navigate('/inventory')}>
                      <span className={`cc-action-letter tone-${item.status}`}>{item.skuFull.charAt(0).toUpperCase()}</span>
                      <span className="cc-action-copy"><b>{item.skuFull}</b><small>{item.branch} · sisa {item.qty}, cukup {item.daysLeft} hari</small></span>
                      <span className={`cc-chip tone-${item.status}`}>{STATUS_LABEL[item.status]}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      <section className="cc-card cc-activity-card">
        <div className="cc-card-head"><h2>Aktivitas tim AI</h2></div>
        <ul className="cc-activity-list">
          {activities.map((item) => (
            <li className="cc-activity-row" key={item.id}>
              <span className={`cc-activity-icon is-${item.tone}`} aria-hidden="true">
                {item.tone === 'waiting' ? <Clock size={17} strokeWidth={2} /> : <CircleCheck size={17} strokeWidth={2} />}
              </span>
              <div className="cc-activity-copy">
                <div className="cc-activity-title">
                  <b>{item.title}</b>
                  {item.durationMs !== undefined && <span className="cc-duration">{Math.round(item.durationMs)} ms</span>}
                </div>
                {item.detail && <p>{item.detail}</p>}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}