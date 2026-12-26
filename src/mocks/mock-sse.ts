import type { AgentEvent, AgentRun, ConflictItem, FieldTask } from '../types/agent'
import { completeAllTasks, patchRun, updateRunStatus, now } from './dummy-data'

/**
 * Simulasi SSE mode dummy (VITE_USE_MOCK=true) mengikuti event backend 5.2:
 * snapshot.created → division.started → division.report →
 * synthesis.conflict → brief.ready → waiting_approval → run.resumed →
 * run.executing → task.completed → audit.closed → telegram.sent → run.completed
 */

function wait(milliseconds: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(false)
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, milliseconds)
    function onAbort() {
      window.clearTimeout(timer)
      resolve(false)
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

const MOCK_CONFLICTS: ConflictItem[] = [
  {
    id: 'conflict-transfer-vs-po',
    divisions: ['inventory', 'warehouse', 'procurement'],
    title: 'Transfer gudang vs Purchase Order',
    detail: 'Stok pusat cukup untuk mengisi sebagian kekurangan; Procurement mengusulkan PO 120 unit.',
    resolution: 'Transfer diprioritaskan untuk kebutuhan mendesak; PO menutup sisa + buffer.',
    severity: 'medium',
  },
  {
    id: 'conflict-qty-cabang',
    divisions: ['inventory', 'store'],
    title: 'Perbedaan estimasi kebutuhan Cabang A',
    detail: 'Inventory memakai ROP; Toko melihat lonjakan penjualan promo (+12%).',
    resolution: 'Brief memakai ROP + buffer 10%.',
    severity: 'low',
  },
]

function buildFieldTasks(runId: string, decision: string, approvalTitle: string): FieldTask[] {
  if (decision === 'rejected') return []
  return [
    { id: `${runId}-task-1`, runId, division: 'warehouse', role: 'warehouse_staff', kind: 'receive_po', label: 'Terima barang PO', detail: `Catat penerimaan barang PO: ${approvalTitle}`, status: 'open', referenceType: 'purchase_order' },
    { id: `${runId}-task-2`, runId, division: 'warehouse', role: 'warehouse_staff', kind: 'ship_transfer', label: 'Kirim transfer', detail: 'Kirim stok dari Gudang Pusat ke cabang tujuan.', status: 'open', referenceType: 'transfer' },
    { id: `${runId}-task-3`, runId, division: 'store', role: 'store_staff', kind: 'receive_transfer', label: 'Terima transfer', detail: 'Konfirmasi penerimaan transfer di cabang tujuan.', status: 'open', referenceType: 'transfer', branchId: 'b-A' },
    { id: `${runId}-task-4`, runId, division: 'store', role: 'store_staff', kind: 'fill_shelf', label: 'Isi rak', detail: 'Isi rak penjualan dari stok backroom setelah transfer diterima.', status: 'open', referenceType: 'shelf', branchId: 'b-A' },
  ]
}

function buildBrief(runId: string, approvalTitle: string) {
  const briefId = `brief-${runId}`
  return {
    id: briefId,
    runId,
    title: 'Brief analisis stok & rekomendasi pengadaan',
    summary: 'AI Manager menyintesis laporan 4 divisi: 2 konflik terdeteksi dan rekomendasi siap ditinjau per kategori produk.',
    conflicts: MOCK_CONFLICTS,
    items: [
      {
        id: `${briefId}-item-1`,
        productId: 'p-mie',
        productName: 'Mie Goreng',
        branchId: 'b-A',
        branchName: 'Cabang A',
        category: 'Makanan Instan',
        conflict: true,
        conflictNote: 'Transfer gudang vs PO: stok pusat cukup sebagian, PO menutup sisa.',
        plan: { action_type: 'purchase_order', qty: 120, supplier_name: 'PT Sumber Pangan', total: 360000, lead_time_days: 3 },
        evidence: ['forecast_demand: rata-rata 9,7 unit/hari', 'get_supplier_options: PT Sumber Pangan 0,98'],
      },
      {
        id: `${briefId}-item-2`,
        productId: 'p-kopi',
        productName: 'Kopi Sachet',
        branchId: 'b-A',
        branchName: 'Cabang A',
        category: 'Minuman',
        conflict: false,
        plan: { action_type: 'stock_transfer', qty: 24, from_location_name: 'Gudang Pusat', to_location_name: 'Cabang A' },
        evidence: ['get_warehouse_stock: 90 unit di Gudang Pusat', 'get_inventory_snapshot: on_hand 30 < ROP 42'],
      },
      {
        id: `${briefId}-item-3`,
        productId: 'p-susu',
        productName: 'Susu UHT',
        branchId: 'b-A',
        branchName: 'Cabang A',
        category: 'Minuman',
        conflict: false,
        plan: { action_type: 'fill_shelf', qty: 36, to_location_name: 'Rak Cabang A' },
        evidence: ['get_sales_history: promo +12% penjualan', 'propose_shelf_replenishment: backroom 60 unit'],
      },
      {
        id: `${briefId}-item-4`,
        productId: 'p-gula',
        productName: 'Gula 1 kg',
        branchId: 'b-B',
        branchName: 'Cabang B',
        category: 'Bahan Pokok',
        conflict: false,
        plan: { action_type: 'purchase_order', qty: 60, supplier_name: 'PT Sumber Pangan', total: 780000, lead_time_days: 4 },
        evidence: ['forecast_demand: rata-rata 8 unit/hari', 'get_open_orders: tidak ada PO berjalan'],
      },
    ],
    recommendations: [`Prioritaskan ${approvalTitle}`, 'Selaraskan transfer gudang dengan PO sebelum eksekusi'],
    createdAt: now(),
  }
}

/** Ambil keputusan approval dari store dummy (diisi handler saat approve/modify/reject). */
function waitForDecision(runId: string, signal: AbortSignal): Promise<string | null> {
  const { getDecision, onDecision } = decisionHub
  const existing = getDecision(runId)
  if (existing) return Promise.resolve(existing)
  if (signal.aborted) return Promise.resolve(null)
  return new Promise((resolve) => {
    const off = onDecision(runId, (result) => {
      signal.removeEventListener('abort', onAbort)
      resolve(result)
    })
    function onAbort() {
      off()
      resolve(null)
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** Jembatan keputusan approval: dummy handlers menulis, mock-sse membaca. */
export const decisionHub = (() => {
  const decisions = new Map<string, string>()
  const waiters = new Map<string, (decision: string) => void>()
  return {
    getDecision(runId: string) {
      return decisions.get(runId) ?? null
    },
    resolve(runId: string, decision: string) {
      decisions.set(runId, decision)
      const waiter = waiters.get(runId)
      if (waiter) {
        waiters.delete(runId)
        waiter(decision)
      }
    },
    onDecision(runId: string, callback: (decision: string) => void) {
      waiters.set(runId, callback)
      return () => waiters.delete(runId)
    },
    reset() {
      decisions.clear()
      waiters.clear()
    },
  }
})()

export async function streamMockRun(run: AgentRun, onEvent: (event: AgentEvent) => void, signal: AbortSignal) {
  const { getState } = await import('./dummy-data')
  const approval = getState().approvals.find((item) => item.run_id === run.id)
  const approvalId = String(approval?.id ?? 'ap-seed')
  const approvalTitle = String(approval?.title ?? 'PO ke PT Sumber Pangan, 1 SKU')
  const snapshotId = run.snapshotId ?? `snap-${run.id}`

  const stop = () => {
    updateRunStatus(run.id, 'cancelled')
    onEvent({ type: 'run.cancelled', runId: run.id })
  }

  updateRunStatus(run.id, 'running')
  onEvent({ type: 'run.started', runId: run.id, goal: run.goal, snapshotId })
  if (!(await wait(120, signal))) return stop()

  // Langkah 1: snapshot dibekukan
  onEvent({ type: 'snapshot.created', runId: run.id, snapshotId, takenAt: now(), positions: 28 })
  if (!(await wait(140, signal))) return stop()

  // Langkah 2-3: 4 divisi paralel
  const divisions: Array<'inventory' | 'warehouse' | 'procurement' | 'store'> = ['inventory', 'warehouse', 'procurement', 'store']
  for (const division of divisions) onEvent({ type: 'division.started', runId: run.id, division, snapshotId })
  const reports: Array<{ division: typeof divisions[number]; summary: string; count: number }> = [
    { division: 'inventory', summary: 'Pemindaian stok selesai; 3 produk habis dan 4 hampir habis.', count: 7 },
    { division: 'warehouse', summary: 'Cek gudang selesai; stok pusat cukup untuk sebagian kebutuhan.', count: 3 },
    { division: 'procurement', summary: 'Perbandingan supplier selesai; PT Sumber Pangan terpilih (skor 0,98).', count: 2 },
    { division: 'store', summary: 'Data penjualan & kondisi rak cabang dilaporkan.', count: 4 },
  ]
  for (const report of reports) {
    if (!(await wait(130, signal))) return stop()
    onEvent({ type: 'division.report', runId: run.id, division: report.division, status: 'done', summary: report.summary, reportCount: report.count, finishedAt: now() })
  }
  if (!(await wait(160, signal))) return stop()

  // Langkah 4: sintesis & brief
  for (const conflict of MOCK_CONFLICTS) onEvent({ type: 'synthesis.conflict', runId: run.id, conflict })
  const brief = buildBrief(run.id, approvalTitle)
  patchRun(run.id, { brief, briefId: brief.id })
  onEvent({ type: 'brief.ready', runId: run.id, briefId: brief.id, brief, conflicts: MOCK_CONFLICTS })
  if (!(await wait(180, signal))) return stop()

  // Langkah 5: usulan menunggu persetujuan
  onEvent({ type: 'waiting_approval', runId: run.id, approvalId, title: approvalTitle })
  updateRunStatus(run.id, 'awaiting_approval')
  const decision = await waitForDecision(run.id, signal)
  if (!decision || signal.aborted) return stop()

  // Langkah 6-7: keputusan → eksekusi & field tasks
  updateRunStatus(run.id, 'executing')
  onEvent({ type: 'run.resumed', runId: run.id, approvalId, decision })
  const tasks = buildFieldTasks(run.id, decision, approvalTitle)
  const { getState: getStateAgain } = await import('./dummy-data')
  for (const task of tasks) {
    getStateAgain().fieldTasks.push({ id: task.id, run_id: run.id, action_id: approvalId, assignee_role: task.role, branch_id: task.branchId ?? null, type: task.kind, ref_type: task.referenceType ?? null, ref_id: null, status: 'open', due_at: now(), done_by: null, done_at: null, label: task.label, detail: task.detail })
  }
  onEvent({ type: 'run.executing', runId: run.id, taskCount: tasks.length, tasks })
  if (!(await wait(160, signal))) return stop()

  // Langkah 8: staf menyelesaikan tugas
  for (const task of tasks) {
    if (!(await wait(160, signal))) return stop()
    onEvent({ type: 'task.completed', runId: run.id, taskId: task.id, taskKind: task.kind, task: { ...task, status: 'done', completedAt: now() } })
  }
  completeAllTasks(run.id)
  if (!(await wait(140, signal))) return stop()

  // Langkah 9: audit ditutup
  onEvent({ type: 'audit.closed', runId: run.id, closedAt: now(), completionReason: 'all_done' })
  if (!(await wait(140, signal))) return stop()

  // Langkah 10: telegram
  onEvent({
    type: 'telegram.sent', runId: run.id, status: 'sent',
    delivery: { status: 'sent', kind: 'final_report', chat: '@jagarak_ops', messageId: `tg-${Date.now()}`, sentAt: now(), preview: `Laporan akhir run ${run.id}: keputusan ${decision}, ${tasks.length} tugas lapangan selesai, audit ditutup.` },
  })
  if (!(await wait(120, signal))) return stop()

  updateRunStatus(run.id, 'completed')
  onEvent({ type: 'run.completed', runId: run.id, completionReason: 'all_done', summary: decision === 'rejected' ? 'Usulan ditolak; laporan akhir dikirim ke Telegram.' : 'Usulan dieksekusi, tugas lapangan selesai, audit ditutup, dan laporan akhir dikirim ke Telegram.' })
}

export function resumeMockRun(run: AgentRun, onEvent: (event: AgentEvent) => void, signal: AbortSignal) {
  return streamMockRun(run, onEvent, signal)
}
