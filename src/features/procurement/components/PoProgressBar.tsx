import { PO_STAGES, PO_STAGE_SHORT, PO_STATUS_META, type PoStatusKey } from '../procurement-utils'

export function PoProgressBar({
  status,
  variant = 'compact',
}: {
  status: PoStatusKey
  variant?: 'compact' | 'labeled'
}) {
  const meta = PO_STATUS_META[status]

  if (variant === 'labeled') {
    return (
      <div className="proc-stepper" aria-label={`Progres PO: ${meta.label}`}>
        {PO_STAGES.map((stageName, idx) => {
          const isDone = idx < meta.doneCount
          const isActive = idx === meta.activeIndex
          const stateClass =
            status === 'cancelled'
              ? 'is-cancelled'
              : isDone
                ? 'is-done'
                : isActive
                  ? meta.tone === 'amber'
                    ? 'is-active is-amber'
                    : 'is-active'
                  : ''

          return (
            <div key={stageName} className={`proc-stepper-item ${stateClass}`}>
              <span className="proc-stepper-bar" />
              <span className="proc-stepper-label">{PO_STAGE_SHORT[idx]}</span>
            </div>
          )
        })}
      </div>
    )
  }

  const stepLabel =
    status === 'cancelled'
      ? '—'
      : status === 'received'
        ? `${PO_STAGES.length}/${PO_STAGES.length}`
        : `${Math.min(PO_STAGES.length, meta.activeIndex + 1)}/${PO_STAGES.length}`

  return (
    <div
      className="proc-progress-inline"
      aria-label={`Tahap ${stepLabel} — ${meta.label}`}
      title={meta.label}
    >
      <div className="proc-meter">
        {PO_STAGES.map((stageName, idx) => {
          const isDone = idx < meta.doneCount
          const isActive = idx === meta.activeIndex
          const stateClass =
            status === 'cancelled'
              ? 'is-cancelled'
              : isDone
                ? 'is-done'
                : isActive
                  ? meta.tone === 'amber'
                    ? 'is-active is-amber'
                    : 'is-active'
                  : ''

          return <span key={stageName} className={`proc-meter-seg ${stateClass}`} />
        })}
      </div>
      <span className="proc-step-count">{stepLabel}</span>
    </div>
  )
}