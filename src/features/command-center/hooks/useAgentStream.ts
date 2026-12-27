import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { cancelAgentRun, closeAgentRun, completeTask, createAgentRun, resetSimulation, simulateScenario } from '../api'
import { connectAgentStream } from '../../../lib/sse-client'
import { DIVISION_OWNER } from '../../../lib/permission'
import { useNotificationStore } from '../../../stores/notification-store'
import { useUiStore } from '../../../stores/ui-store'
import type {
  AgentEvent,
  ConflictItem,
  DivisionKey,
  DivisionReport,
  FieldTask,
  RunBrief,
  RunStep,
  TelegramDelivery,
} from '../../../types/agent'

const useMock = import.meta.env.VITE_USE_MOCK === 'true'

const DIVISION_KEYS: DivisionKey[] = ['inventory', 'warehouse', 'procurement', 'store']

function initialDivisions(): DivisionReport[] {
  return DIVISION_KEYS.map((division) => ({
    division,
    label: DIVISION_OWNER[division].label,
    agent: DIVISION_OWNER[division].agent,
    status: 'pending',
    summary: 'Menunggu penugasan AI Manager.',
  }))
}

const INITIAL_STEPS: RunStep[] = [
  { tool: 'freeze_snapshot', detail: 'Membekukan snapshot stok.', duration: '—', done: false },
  { tool: 'delegate_divisions', detail: 'AI Manager membagi tugas ke 4 divisi.', duration: '—', done: false },
  { tool: 'divisions.parallel', detail: '4 divisi bekerja paralel pada snapshot yang sama.', duration: '—', done: false },
  { tool: 'synthesize_brief', detail: 'Menyintesis laporan, mendeteksi konflik, menyusun brief.', duration: '—', done: false },
  { tool: 'approval.required', detail: 'Usulan menunggu keputusan Manajer/Procurement.', duration: 'menunggu', done: false },
  { tool: 'execute_field_tasks', detail: 'Mengeksekusi usulan & membuat tugas lapangan.', duration: '—', done: false },
  { tool: 'field_tasks.complete', detail: 'Staf gudang & toko menyelesaikan tugas lapangan.', duration: '—', done: false },
  { tool: 'audit.closed', detail: 'Audit ditutup.', duration: '—', done: false },
  { tool: 'telegram.report', detail: 'Laporan akhir dikirim ke Telegram.', duration: '—', done: false },
]

export type AgentController = {
  steps: RunStep[]
  running: boolean
  activeStep: number
  awaitingApproval: boolean
  executing: boolean
  snapshotId: string | null
  divisions: DivisionReport[]
  brief: RunBrief | null
  conflicts: ConflictItem[]
  fieldTasks: FieldTask[]
  auditClosedAt: string | null
  telegram: TelegramDelivery | null
  startRun: (goal: string, trigger?: 'manual' | 'simulation') => Promise<void>
  simulateSpike: () => Promise<void>
  cancelRun: () => Promise<void>
  closeRun: () => Promise<void>
  resetDemo: () => Promise<void>
  reportFieldTask: (taskId: string) => Promise<void>
}

export function useAgentStream(): AgentController {
  const queryClient = useQueryClient()
  const addNotification = useNotificationStore((state) => state.add)
  const setActiveRunId = useUiStore((state) => state.setActiveRunId)

  const [steps, setSteps] = useState<RunStep[]>(INITIAL_STEPS)
  const [running, setRunning] = useState(false)
  const [activeStep, setActiveStep] = useState(-1)
  const [awaitingApproval, setAwaitingApproval] = useState(false)
  const [executing, setExecuting] = useState(false)
  const [snapshotId, setSnapshotId] = useState<string | null>(null)
  const [divisions, setDivisions] = useState<DivisionReport[]>(initialDivisions)
  const [brief, setBrief] = useState<RunBrief | null>(null)
  const [conflicts, setConflicts] = useState<ConflictItem[]>([])
  const [fieldTasks, setFieldTasks] = useState<FieldTask[]>([])
  const [auditClosedAt, setAuditClosedAt] = useState<string | null>(null)
  const [telegram, setTelegram] = useState<TelegramDelivery | null>(null)

  const stepsRef = useRef<RunStep[]>(INITIAL_STEPS)
  const controllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    stepsRef.current = steps
  }, [steps])

  useEffect(() => {
    if (!useMock) return
    const runId = useUiStore.getState().activeRunId
    if (!runId) return
    void import('../../../mocks/handlers').then(({ patchMockRun }) => {
      patchMockRun(runId, {
        snapshotId: snapshotId ?? undefined,
        divisions,
        brief: brief ?? undefined,
        auditClosedAt: auditClosedAt ?? undefined,
        telegram: telegram ?? undefined,
      })
    })
  }, [snapshotId, divisions, brief, auditClosedAt, telegram])

  useEffect(() => {
    if (!useMock) return
    const runId = useUiStore.getState().activeRunId
    if (!runId) return
    void import('../../../mocks/handlers').then(({ patchMockRun }) => {
      patchMockRun(runId, { fieldTasks })
    })
  }, [fieldTasks])

  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
      controllerRef.current = null
    }
  }, [])

  const invalidateDashboardData = useCallback(async () => {
    if (useMock) {
      const { patchMockRun } = await import('../../../mocks/handlers')
      const runId = useUiStore.getState().activeRunId
      if (runId) {
        patchMockRun(runId, {
          snapshotId: snapshotId ?? undefined,
          divisions,
          brief: brief ?? undefined,
          fieldTasks,
          auditClosedAt: auditClosedAt ?? undefined,
          telegram: telegram ?? undefined,
        })
      }
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      queryClient.invalidateQueries({ queryKey: ['runs'] }),
      queryClient.invalidateQueries({ queryKey: ['approvals'] }),
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['transfers'] }),
    ])
  }, [queryClient, snapshotId, divisions, brief, fieldTasks, auditClosedAt, telegram])

  const resetRunState = useCallback(() => {
    stepsRef.current = INITIAL_STEPS
    setSteps(INITIAL_STEPS)
    setRunning(false)
    setAwaitingApproval(false)
    setExecuting(false)
    setActiveStep(-1)
    setSnapshotId(null)
    setDivisions(initialDivisions())
    setBrief(null)
    setConflicts([])
    setFieldTasks([])
    setAuditClosedAt(null)
    setTelegram(null)
    setActiveRunId(null)
  }, [setActiveRunId])

  const updateStep = useCallback((tool: string, patch: Partial<RunStep>) => {
    const next = stepsRef.current.map((step) => (step.tool === tool ? { ...step, ...patch } : step))
    stepsRef.current = next
    setSteps(next)
  }, [])

  const handleEvent = useCallback(
    (event: AgentEvent) => {
      if (event.type === 'run.started') {
        if (event.snapshotId) setSnapshotId(event.snapshotId)
        return
      }
      if (event.type === 'snapshot.frozen' || event.type === 'snapshot.created') {
        // Langkah 1: snapshot dibekukan
        setSnapshotId(event.snapshotId)
        const detail = [event.positions ? `${event.positions} posisi stok` : 'Snapshot stok dibekukan', event.snapshotId]
          .filter(Boolean)
          .join(' · ')
        updateStep('freeze_snapshot', { detail, done: true, duration: '—' })
        setActiveStep(1)
        return
      }
      if (event.type === 'plan.created') {
        // Langkah 2: AI Manager membagi tugas ke 4 divisi
        const fresh = INITIAL_STEPS.map((step, index) => ({ ...step, done: index < 2, detail: index < 2 ? step.detail : step.detail }))
        stepsRef.current = fresh
        setSteps(fresh)
        if (event.divisions?.length) setDivisions(event.divisions)
        updateStep('delegate_divisions', {
          detail: `Tugas dibagi ke 4 divisi: Inventory, Gudang, Procurement, Toko.`,
          done: true,
        })
        setActiveStep(2)
        return
      }
      if (event.type === 'division.started') {
        // Langkah 3: divisi mulai bekerja paralel pada snapshot yang sama
        setDivisions((current) =>
          current.map((item) =>
            item.division === event.division
              ? {
                ...item,
                label: event.label ?? item.label,
                agent: event.agent ?? item.agent,
                status: 'running',
                summary: item.summary === 'Menunggu penugasan AI Manager.' ? 'Sedang bekerja…' : item.summary,
              }
              : item,
          ),
        )
        updateStep('divisions.parallel', {
          detail: `4 divisi bekerja paralel pada snapshot ${snapshotId ?? ''}`.trim(),
          done: false,
        })
        setActiveStep(2)
        return
      }
      if (event.type === 'division.reported' || event.type === 'division.report') {
        setDivisions((current) =>
          current.map((item) =>
            item.division === event.division
              ? {
                ...item,
                status: event.status ?? 'done',
                summary: event.summary ?? item.summary,
                findings: event.findings ?? item.findings,
                reportCount: event.reportCount ?? item.reportCount,
                finishedAt: event.finishedAt ?? new Date().toISOString(),
              }
              : item,
          ),
        )
        return
      }
      if (event.type === 'brief.ready' || event.type === 'brief.created') {
        // Langkah 4: sintesis, deteksi konflik, susun brief
        const brief = event.brief
        if (!brief) return
        setBrief(brief)
        setConflicts(event.conflicts?.length ? event.conflicts : brief.conflicts)
        updateStep('divisions.parallel', { detail: 'Semua divisi selesai melapor.', done: true })
        updateStep('synthesize_brief', {
          detail: brief.title || 'Brief siap.',
          done: true,
        })
        setActiveStep(4)
        // Brief sudah siap: segarkan halaman Brief Manager dari backend (GET /briefs/:run_id).
        void queryClient.invalidateQueries({ queryKey: ['brief'] })
        void queryClient.invalidateQueries({ queryKey: ['runs'] })
        return
      }
      if (event.type === 'conflict.detected' || event.type === 'synthesis.conflict') {
        setConflicts((current) =>
          current.some((item) => item.id === event.conflict.id) ? current : [...current, event.conflict],
        )
        return
      }
      if (event.type === 'step.started') {
        const index = stepsRef.current.findIndex((step) => step.tool === event.stepId)
        if (index >= 0) {
          const next = stepsRef.current.map((step, stepIndex) =>
            stepIndex === index ? { ...step, detail: event.title || step.detail, done: false } : step,
          )
          stepsRef.current = next
          setSteps(next)
          setActiveStep(index)
        }
        return
      }
      if (event.type === 'tool.called') {
        const index = stepsRef.current.findIndex((step) => step.tool === event.tool)
        const detail = event.detail || 'Sedang diproses…'
        if (index >= 0) {
          const next = stepsRef.current.map((step, stepIndex) =>
            stepIndex === index ? { ...step, detail, done: false } : step,
          )
          stepsRef.current = next
          setSteps(next)
          setActiveStep(index)
        }
        return
      }
      if (event.type === 'tool.result') {
        setSteps((current) =>
          current.map((step) =>
            step.tool === event.tool
              ? { ...step, detail: event.detail || step.detail, done: true, duration: event.duration }
              : step,
          ),
        )
        return
      }
      if (event.type === 'notification') {
        addNotification(event.title, event.message)
        return
      }
      if (event.type === 'approval.required' || event.type === 'approval.created' || event.type === 'waiting_approval') {
        // Langkah 5: usulan masuk antrean persetujuan (backend bisa mengirim approval.created berulang,
        // jadi jangan reset status eksekusi atau menimpa detail langkah yang sudah terisi).
        const index = stepsRef.current.findIndex((step) => step.tool === 'approval.required')
        if (index >= 0) setActiveStep(index)
        setAwaitingApproval(true)
        setExecuting(false)
        void queryClient.invalidateQueries({ queryKey: ['approvals'] })
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
        return
      }
      if (event.type === 'run.executing') {
        // Langkah 7: backend mulai eksekusi & membuat field_tasks
        setAwaitingApproval(false)
        setExecuting(true)
        updateStep('approval.required', { done: true, duration: '—' })
        updateStep('execute_field_tasks', {
          detail: event.taskCount !== undefined ? `${event.taskCount} tugas lapangan dibuat.` : 'Mengeksekusi usulan & membuat tugas lapangan.',
          done: true,
        })
        if (event.tasks?.length) setFieldTasks(event.tasks)
        setActiveStep(6)
        void queryClient.invalidateQueries({ queryKey: ['me-tasks'] })
        void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] })
        void queryClient.invalidateQueries({ queryKey: ['transfers'] })
        void queryClient.invalidateQueries({ queryKey: ['inventory'] })
        return
      }
      if (event.type === 'task.completed') {
        // Langkah 8: satu tugas lapangan selesai
        setFieldTasks((current) => {
          const completed = event.task
          const byId = completed
            ? current.some((task) => task.id === completed.id)
              ? current.map((task) => (task.id === completed.id ? completed : task))
              : [...current, completed]
            : current.map((task) =>
                task.id === event.taskId ? { ...task, status: 'done' as const, completedAt: new Date().toISOString() } : task,
              )
          const allDone = byId.length > 0 && byId.every((task) => task.status === 'done')
          if (allDone) updateStep('field_tasks.complete', { detail: 'Semua tugas lapangan selesai.', done: true })
          return byId
        })
        return
      }
      if (event.type === 'run.resumed') {
        // Langkah 6-9: keputusan diproses -> eksekusi + tugas lapangan -> audit ditutup
        setAwaitingApproval(false)
        setExecuting(true)
        updateStep('approval.required', { done: true, duration: '—' })
        updateStep('execute_field_tasks', {
          detail: event.decision === 'rejected' ? 'Usulan ditolak; tidak ada eksekusi.' : 'Mengeksekusi usulan & membuat tugas lapangan.',
          done: false,
        })
        setActiveStep(5)
        void queryClient.invalidateQueries({ queryKey: ['approvals'] })
        return
      }
      if (event.type === 'field_tasks.created') {
        // Langkah 7: tugas lapangan dibuat
        setFieldTasks(event.tasks)
        updateStep('execute_field_tasks', {
          detail:
            event.tasks.length === 0
              ? 'Tidak ada tugas lapangan (usulan ditolak).'
              : `${event.tasks.length} tugas lapangan dibuat untuk Staf Gudang & Staf Toko.`,
          done: true,
        })
        updateStep('field_tasks.complete', {
          detail:
            event.tasks.length === 0
              ? 'Tidak ada tugas lapangan untuk dikerjakan.'
              : 'Menunggu Staf Gudang & Staf Toko menyelesaikan tugas.',
          done: event.tasks.length === 0,
        })
        setActiveStep(event.tasks.length === 0 ? 8 : 6)
        void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] })
        void queryClient.invalidateQueries({ queryKey: ['purchase-requisitions'] })
        void queryClient.invalidateQueries({ queryKey: ['transfers'] })
        void queryClient.invalidateQueries({ queryKey: ['inventory'] })
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
        void queryClient.invalidateQueries({ queryKey: ['approvals'] })
        return
      }
      if (event.type === 'field_task.updated') {
        setFieldTasks((current) => {
          const exists = current.some((task) => task.id === event.task.id)
          const next = exists
            ? current.map((task) => (task.id === event.task.id ? event.task : task))
            : [...current, event.task]
          const allDone = next.length > 0 && next.every((task) => task.status === 'done')
          if (allDone) {
            updateStep('field_tasks.complete', { detail: 'Semua tugas lapangan selesai.', done: true })
          }
          return next
        })
        return
      }
      if (event.type === 'audit.closed') {
        // Langkah 9: audit ditutup
        setAuditClosedAt(event.closedAt)
        setExecuting(false)
        updateStep('audit.closed', { detail: 'Audit ditutup.', done: true })
        setActiveStep(8)
        void queryClient.invalidateQueries({ queryKey: ['audit-logs'] })
        return
      }
      if (event.type === 'telegram.sent') {
        // Langkah 10: laporan akhir dikirim ke Telegram di akhir
        setTelegram(event.delivery)
        updateStep('telegram.report', {
          detail: event.delivery.status === 'sent' ? 'Laporan akhir terkirim ke Telegram.' : `Telegram: ${event.delivery.status}`,
          done: event.delivery.status !== 'failed',
        })
        return
      }
      if (
        event.type === 'run.completed' ||
        event.type === 'run.failed' ||
        event.type === 'run.cancelled' ||
        event.type === 'run.closed'
      ) {
        setRunning(false)
        setAwaitingApproval(false)
        setExecuting(false)
        setActiveStep(-1)
        setActiveRunId(null)
        if (event.type === 'run.failed') toast.error(event.message)
        if (event.type === 'run.cancelled') toast.info('Run dibatalkan.')
        if (event.type === 'run.closed') {
          // Backend mengirim run.completed dengan completion_reason=closed_by_manager.
          setAuditClosedAt(new Date().toISOString())
          updateStep('audit.closed', { detail: 'Run ditutup manajer (closed_by_manager).', done: true })
          setFieldTasks((current) =>
            current.map((task) => (task.status === 'done' ? task : { ...task, status: 'expired' as const })),
          )
          toast.info('Run ditutup oleh manajer.')
        }
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
        void queryClient.invalidateQueries({ queryKey: ['inventory'] })
        void queryClient.invalidateQueries({ queryKey: ['runs'] })
        void queryClient.invalidateQueries({ queryKey: ['approvals'] })
        void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] })
        void queryClient.invalidateQueries({ queryKey: ['transfers'] })
        void queryClient.invalidateQueries({ queryKey: ['audit-logs'] })
      }
    },
    [addNotification, queryClient, setActiveRunId, snapshotId, updateStep],
  )

  const startRun = useCallback(
    async (goal: string, trigger: 'manual' | 'simulation' = 'manual') => {
      const trimmedGoal = goal.trim()
      if (running || !trimmedGoal) return

      const freshSteps = INITIAL_STEPS.map((step) => ({ ...step, done: false }))
      try {
        // Langkah 1: Mulai analisis -> sistem membekukan snapshot_id
        const { run, snapshotId: frozen } = await createAgentRun(trimmedGoal, trigger)
        const abortController = new AbortController()
        controllerRef.current = abortController

        setActiveRunId(run.id)
        setSnapshotId(frozen ?? null)
        setDivisions(initialDivisions())
        setBrief(null)
        setConflicts([])
        setFieldTasks([])
        setAuditClosedAt(null)
        setTelegram(null)
        setExecuting(false)
        stepsRef.current = freshSteps
        setSteps(freshSteps)
        setActiveStep(0)
        setAwaitingApproval(false)
        setRunning(true)

        if (useMock) {
          const { streamMockRun } = await import('../../../mocks/mock-sse')
          await streamMockRun(run, handleEvent, abortController.signal)
        } else {
          await connectAgentStream(
            run.id,
            handleEvent,
            abortController.signal,
            (message) => {
              toast.error(message)
            },
            () => {
              // Stream SSE benar-benar terbuka ke backend.
              updateStep('freeze_snapshot', { detail: 'Stream agen terhubung ke backend.', done: false })
            },
          )
          if (!abortController.signal.aborted) {
            // Stream selesai tanpa event terminal (mis. koneksi ditutup) → lepas state busy.
            setRunning(false)
            setAwaitingApproval(false)
            setExecuting(false)
            setActiveStep(-1)
            void queryClient.invalidateQueries({ queryKey: ['runs'] })
          }
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          toast.error(error instanceof Error ? error.message : 'Run agen gagal dijalankan.')
        }
        setRunning(false)
        setAwaitingApproval(false)
        setExecuting(false)
        setActiveStep(-1)
        setActiveRunId(null)
      } finally {
        controllerRef.current = null
      }
    },
    [handleEvent, queryClient, running, setActiveRunId, updateStep],
  )

  const cancelRun = useCallback(async () => {
    const runId = useUiStore.getState().activeRunId
    if (!runId) return

    try {
      await cancelAgentRun(runId)
      controllerRef.current?.abort()
      controllerRef.current = null
      resetRunState()
      toast.info('Run dibatalkan.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Run tidak dapat dibatalkan.')
    }
  }, [resetRunState])

  const simulateSpike = useCallback(async () => {
    if (running) {
      toast.info('Analisis masih berjalan.')
      return
    }
    try {
      await simulateScenario('demand_spike')
      await invalidateDashboardData()
      await startRun('Analisis lonjakan demand dan usulkan pengadaan.', 'simulation')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Simulasi lonjakan gagal.')
    }
  }, [running, invalidateDashboardData, startRun])

  const resetDemo = useCallback(async () => {
    try {
      // Spesifikasi v2: POST /dev/simulate/reset (memulihkan data seed).
      await resetSimulation()
      controllerRef.current?.abort()
      controllerRef.current = null
      resetRunState()
      await invalidateDashboardData()
      toast.success('Demo dikembalikan ke data awal.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Reset demo gagal.')
    }
  }, [invalidateDashboardData, resetRunState])

  const reportFieldTask = useCallback(
    async (taskId: string) => {
      try {
        await completeTask(taskId)
        setFieldTasks((current) => {
          const next = current.map((task) =>
            task.id === taskId
              ? { ...task, status: 'done' as const, completedAt: new Date().toISOString() }
              : task,
          )
          const allDone = next.length > 0 && next.every((task) => task.status === 'done')
          if (allDone) {
            updateStep('field_tasks.complete', { detail: 'Semua tugas lapangan selesai.', done: true })
          }
          return next
        })
        void queryClient.invalidateQueries({ queryKey: ['me-tasks'] })
        void queryClient.invalidateQueries({ queryKey: ['inventory'] })
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
        void queryClient.invalidateQueries({ queryKey: ['transfers'] })
        void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] })
        toast.success('Tugas lapangan selesai.')
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Tugas lapangan gagal diselesaikan.')
      }
    },
    [queryClient, updateStep],
  )

  /** Dokumen 4.4 + langkah 9 flow: Manajer menutup run executing (tugas terbuka -> expired). */
  const closeRun = useCallback(async () => {
    const runId = useUiStore.getState().activeRunId
    if (!runId) return
    try {
      await closeAgentRun(runId)
      setAuditClosedAt(new Date().toISOString())
      setExecuting(false)
      setRunning(false)
      setAwaitingApproval(false)
      setFieldTasks((current) =>
        current.map((task) =>
          task.status === 'done' ? task : { ...task, status: 'expired' as const },
        ),
      )
      updateStep('audit.closed', { detail: 'Run ditutup manajer (closed_by_manager).', done: true })
      controllerRef.current?.abort()
      controllerRef.current = null
      toast.success('Run ditutup. Tugas yang belum selesai menjadi expired.')
      await queryClient.invalidateQueries({ queryKey: ['runs'] })
      await queryClient.invalidateQueries({ queryKey: ['audit-logs'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Run tidak dapat ditutup.')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, updateStep])

  return {
    steps,
    running,
    activeStep,
    awaitingApproval,
    executing,
    snapshotId,
    divisions,
    brief,
    conflicts,
    fieldTasks,
    auditClosedAt,
    telegram,
    startRun,
    simulateSpike,
    cancelRun,
    closeRun,
    resetDemo,
    reportFieldTask,
  }
}
