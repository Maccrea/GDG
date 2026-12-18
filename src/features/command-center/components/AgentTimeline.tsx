import { CircleCheck, Clock, Loader2 } from 'lucide-react'
import type { RunStep } from '../../../types/agent'

const TOOL_LABELS: Record<string, string> = {
  get_inventory_snapshot: 'Memindai stok',
  forecast_demand: 'Menghitung kebutuhan',
  get_supplier_options: 'Memilih supplier',
  create_purchase_requisition: 'Menyusun PO',
  create_stock_transfer: 'Menyusun transfer stok',
  'approval.required': 'Menunggu persetujuanmu',
}

export function AgentTimeline({
  steps,
  running,
  activeStep,
  onRunsClick,
}: {
  steps: RunStep[]
  running: boolean
  activeStep: number
  onRunsClick: () => void
}) {
  const orderedSteps = steps
    .map((step, originalIndex) => ({ step, originalIndex }))
    .reverse()

  return (
    <section className="panel timeline-panel">
      <div className="panel-header">
        <h2>Aktivitas tim AI</h2>
        <button type="button" className="timeline-header-link" onClick={onRunsClick}>
          Riwayat eksekusi →
        </button>
      </div>

      <div className="timeline-list">
        {orderedSteps.map(({ step, originalIndex }) => {
          const waiting = step.tool === 'approval.required' && !step.done && !running
          const active = running && originalIndex === activeStep
          const showDuration = Boolean(
            step.done && step.duration && step.duration !== '—' && step.duration !== 'menunggu',
          )
          const title = TOOL_LABELS[step.tool] ?? step.tool
          const itemClass = [
            'timeline-item',
            step.done ? 'timeline-done' : '',
            active ? 'timeline-active' : '',
            waiting ? 'timeline-approval' : '',
          ]
            .filter(Boolean)
            .join(' ')

          return (
            <div className={itemClass} key={`${step.tool}-${originalIndex}`}>
              <span className="timeline-node" aria-hidden="true">
                {step.done ? (
                  <CircleCheck size={17} strokeWidth={2} />
                ) : waiting ? (
                  <Clock size={17} strokeWidth={2} />
                ) : active ? (
                  <Loader2 size={16} strokeWidth={2} className="timeline-spin" />
                ) : (
                  <Clock size={16} strokeWidth={1.8} />
                )}
              </span>

              <div className="timeline-content">
                <div className="timeline-title-row">
                  <b>{title}</b>
                  {showDuration && <span className="duration-pill">{step.duration}</span>}
                  {!step.done && active && <span className="duration-pill is-active">Berjalan</span>}
                </div>
                <p>{step.detail}</p>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}