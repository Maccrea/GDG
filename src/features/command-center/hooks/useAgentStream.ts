import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { cancelAgentRun, createAgentRun, simulateScenario } from '../api'
import { connectAgentStream } from '../../../lib/sse-client'
import { useNotificationStore } from '../../../stores/notification-store'
import { useUiStore } from '../../../stores/ui-store'
import type { AgentEvent, RunStep } from '../../../types/agent'

const useMock = import.meta.env.VITE_USE_MOCK === 'true'

const INITIAL_STEPS: RunStep[] = [
  { tool: 'get_inventory_snapshot', detail: 'Menunggu pemindaian stok.', duration: '—', done: false },
  { tool: 'forecast_demand', detail: 'Menunggu perhitungan kebutuhan.', duration: '—', done: false },
  { tool: 'get_supplier_options', detail: 'Menunggu perbandingan supplier.', duration: '—', done: false },
  { tool: 'create_purchase_requisition', detail: 'Menunggu draft rekomendasi.', duration: '—', done: false },
  { tool: 'approval.required', detail: 'Tim AI berhenti di sini sampai kamu memutuskan.', duration: 'menunggu', done: false },
]

export type AgentController = {
  steps: RunStep[]
  running: boolean
  activeStep: number
  awaitingApproval: boolean
  startRun: (goal: string, trigger?: 'manual' | 'simulation') => Promise<void>
  cancelRun: () => Promise<void>
  resetDemo: () => Promise<void>
}

export function useAgentStream(): AgentController {
  const queryClient = useQueryClient()
  const addNotification = useNotificationStore((state) => state.add)
  const setActiveRunId = useUiStore((state) => state.setActiveRunId)

  const [steps, setSteps] = useState<RunStep[]>(INITIAL_STEPS)
  const [running, setRunning] = useState(false)
  const [activeStep, setActiveStep] = useState(-1)
  const [awaitingApproval, setAwaitingApproval] = useState(false)

  const stepsRef = useRef<RunStep[]>(INITIAL_STEPS)
  const controllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    stepsRef.current = steps
  }, [steps])

  useEffect(() => {
    return () => {
      controllerRef.current?.abort()
      controllerRef.current = null
    }
  }, [])

  const invalidateDashboardData = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      queryClient.invalidateQueries({ queryKey: ['runs'] }),
      queryClient.invalidateQueries({ queryKey: ['approvals'] }),
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['transfers'] }),
    ])
  }, [queryClient])

  const handleEvent = useCallback(
    (event: AgentEvent) => {
      if (event.type === 'plan.created') {
        stepsRef.current = event.steps
        setSteps(event.steps)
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
        } else {
          const next = [...stepsRef.current, {
            tool: event.tool,
            detail,
            duration: '—',
            done: false,
          }]
          stepsRef.current = next
          setSteps(next)
          setActiveStep(next.length - 1)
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
      if (event.type === 'approval.required') {
        const index = stepsRef.current.findIndex((step) => step.tool === 'approval.required')
        if (index >= 0) setActiveStep(index)
        setAwaitingApproval(true)
        void queryClient.invalidateQueries({ queryKey: ['approvals'] })
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
        return
      }
      if (event.type === 'run.resumed') {
        setAwaitingApproval(false)
        const next = stepsRef.current.map((step) =>
          step.tool === 'approval.required' ? { ...step, done: true } : step,
        )
        stepsRef.current = next
        setSteps(next)
        void queryClient.invalidateQueries({ queryKey: ['approvals'] })
        void queryClient.invalidateQueries({ queryKey: ['purchase-orders'] })
        void queryClient.invalidateQueries({ queryKey: ['purchase-requisitions'] })
        void queryClient.invalidateQueries({ queryKey: ['transfers'] })
        return
      }
      if (
        event.type === 'run.completed' ||
        event.type === 'run.failed' ||
        event.type === 'run.cancelled'
      ) {
        setRunning(false)
        setAwaitingApproval(false)
        setActiveStep(-1)
        setActiveRunId(null)
        if (event.type === 'run.failed') toast.error(event.message)
        if (event.type === 'run.cancelled') toast.info('Run dibatalkan.')
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
        void queryClient.invalidateQueries({ queryKey: ['inventory'] })
        void queryClient.invalidateQueries({ queryKey: ['runs'] })
      }
    },
    [addNotification, queryClient, setActiveRunId],
  )

  const startRun = useCallback(
    async (goal: string, trigger: 'manual' | 'simulation' = 'manual') => {
      const trimmedGoal = goal.trim()
      if (running || !trimmedGoal) return

      const freshSteps = INITIAL_STEPS.map((step) => ({ ...step, done: false }))
      try {
        const run = await createAgentRun(trimmedGoal, trigger)
        const abortController = new AbortController()
        controllerRef.current = abortController

        setActiveRunId(run.id)
        stepsRef.current = freshSteps
        setSteps(freshSteps)
        setActiveStep(0)
        setAwaitingApproval(false)
        setRunning(true)

        if (useMock) {
          const { streamMockRun } = await import('../../../mocks/mock-sse')
          await streamMockRun(run, handleEvent, abortController.signal)
        } else {
          await connectAgentStream(run.id, handleEvent, abortController.signal)
        }
      } catch (error) {
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          toast.error(error instanceof Error ? error.message : 'Run agen gagal dijalankan.')
        }
        setRunning(false)
        setAwaitingApproval(false)
        setActiveStep(-1)
        setActiveRunId(null)
      } finally {
        controllerRef.current = null
      }
    },
    [handleEvent, running, setActiveRunId],
  )

  const cancelRun = useCallback(async () => {
    const runId = useUiStore.getState().activeRunId
    if (!runId) return

    try {
      await cancelAgentRun(runId)
      controllerRef.current?.abort()
      controllerRef.current = null
      setRunning(false)
      setAwaitingApproval(false)
      setActiveStep(-1)
      setActiveRunId(null)
      toast.info('Run dibatalkan.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Run tidak dapat dibatalkan.')
    }
  }, [setActiveRunId])

  const resetDemo = useCallback(async () => {
    try {
      await simulateScenario('reset')
      controllerRef.current?.abort()
      controllerRef.current = null
      stepsRef.current = INITIAL_STEPS
      setSteps(INITIAL_STEPS)
      setRunning(false)
      setAwaitingApproval(false)
      setActiveStep(-1)
      setActiveRunId(null)
      await invalidateDashboardData()
      toast.success('Demo dikembalikan ke data awal.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Reset demo gagal.')
    }
  }, [invalidateDashboardData, setActiveRunId])

  return { steps, running, activeStep, awaitingApproval, startRun, cancelRun, resetDemo }
}