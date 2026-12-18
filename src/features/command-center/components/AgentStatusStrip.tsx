import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Check, Loader2 } from 'lucide-react'

const STAGES = [
  'Memindai stok',
  'Menghitung kebutuhan',
  'Memilih supplier',
  'Menyusun PO',
  'Persetujuan',
] as const

type StagePhase = 'idle' | 'loading' | 'done'

export function AgentStatusStrip({
  running,
  activeStep = 0,
  stepDurationMs = 950,
  lineFillMs = 320,
  loopWhenIdle = false,
  onStageChange,
}: {
  running: boolean
  activeStep?: number
  stepDurationMs?: number
  lineFillMs?: number
  loopWhenIdle?: boolean
  onStageChange?: (stageIndex: number, phase: StagePhase) => void
}) {
  const [completedCount, setCompletedCount] = useState(0)
  const [loadingIndex, setLoadingIndex] = useState<number | null>(null)
  const [filledLines, setFilledLines] = useState(0)
  const [demoRunKey, setDemoRunKey] = useState(0)

  const onStageChangeRef = useRef(onStageChange)
  useEffect(() => {
    onStageChangeRef.current = onStageChange
  }, [onStageChange])

  useEffect(() => {
    const timers: number[] = []
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(fn, ms)
      timers.push(id)
    }

    const clampedTarget = Math.min(STAGES.length - 1, Math.max(0, activeStep))
    const shouldAnimate = running || loopWhenIdle

    if (!shouldAnimate) {
      setLoadingIndex(null)
      setCompletedCount(STAGES.length)
      setFilledLines(STAGES.length - 1)
      return () => timers.forEach((id) => window.clearTimeout(id))
    }

    // Reset dulu biar kelihatan jelas loading dari awal tiap putaran
    setCompletedCount(0)
    setFilledLines(0)
    setLoadingIndex(null)

    const startIndex = running ? clampedTarget : 0
    const endIndex = running ? clampedTarget : STAGES.length - 1

    // Kalau running mulai dari step > 0, tandai step sebelumnya sudah selesai
    if (running && startIndex > 0) {
      setCompletedCount(startIndex)
      setFilledLines(startIndex)
    }

    let cursor = 0
    const runStage = (idx: number) => {
      setLoadingIndex(idx)
      onStageChangeRef.current?.(idx, 'loading')

      later(() => {
        setLoadingIndex(null)
        setCompletedCount(idx + 1)
        onStageChangeRef.current?.(idx, 'done')

        if (idx < STAGES.length - 1) {
          later(() => {
            setFilledLines((prev) => Math.max(prev, idx + 1))
          }, 90)
        }

        if (!running && idx < endIndex) {
          later(() => runStage(idx + 1), lineFillMs + 140)
        } else if (!running && loopWhenIdle) {
          later(() => setDemoRunKey((k) => k + 1), 1500)
        }
      }, stepDurationMs)
    }

    cursor = startIndex
    later(() => runStage(cursor), 120)

    return () => timers.forEach((id) => window.clearTimeout(id))
  }, [running, activeStep, stepDurationMs, lineFillMs, loopWhenIdle, demoRunKey])

  return (
    <div className="agent-progress" aria-label="Tahap alur kerja agen">
      {STAGES.map((stage, index) => {
        const isDone = index < completedCount && loadingIndex !== index
        const isLoading = loadingIndex === index
        const isLineFilled = index < filledLines
        const state: StagePhase = isLoading ? 'loading' : isDone ? 'done' : 'idle'

        return (
          <div
            className="progress-stage"
            key={stage}
            data-state={state}
            style={{ '--line-fill-ms': `${lineFillMs}ms` } as CSSProperties}
          >
            <span
              className={`progress-node ${isDone ? 'complete' : ''} ${isLoading ? 'active is-loading' : ''}`}
            >
              {isDone ? (
                <Check size={12} strokeWidth={2.8} />
              ) : isLoading ? (
                <Loader2 size={12} strokeWidth={2.6} className="progress-spin" />
              ) : (
                index + 1
              )}
            </span>

            <span
              className={`progress-label ${isDone ? 'stage-done' : ''} ${isLoading ? 'stage-active is-loading' : ''}`}
            >
              {stage}
            </span>

            {index < STAGES.length - 1 && (
              <i
                className={`${isLineFilled ? 'progress-complete is-filled' : ''} ${
                  isLoading ? 'is-waiting-next' : ''
                }`}
                aria-hidden="true"
              />
            )}
          </div>
        )
      })}
    </div>
  )
}