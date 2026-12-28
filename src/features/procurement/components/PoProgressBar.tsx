import { PO_STAGES, PO_STAGE_SHORT, PO_STATUS_META, type PoStatusKey } from '../procurement-utils'

export function PoProgressBar({
  status,
  variant = 'compact',
}: {
  status: PoStatusKey
  variant?: 'compact' | 'labeled'
}) {
  const meta = PO_STATUS_META[status]
  const stepLabel =
    status === 'cancelled'
      ? '—'
      : status === 'received'
        ? `${PO_STAGES.length}/${PO_STAGES.length}`
        : `${Math.min(PO_STAGES.length, meta.activeIndex + 1)}/${PO_STAGES.length}`
  const ariaSummary =
    status === 'cancelled'
      ? 'PO dibatalkan'
      : `Tahap ${stepLabel} — ${meta.label}`

  if (variant === 'labeled') {
    return (
      <div className="proc-stepper-wrap" aria-label={`Progres PO: ${ariaSummary}`}>
        <div className="proc-stepper-mobile-meta">
          <span>{status === 'cancelled' ? 'Dibatalkan' : `Tahap ${stepLabel}`}</span>
          <b>{meta.label}</b>
        </div>
        <div className="proc-stepper">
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
              <div
                key={stageName}
                className={`proc-stepper-item ${stateClass}`}
                title={stageName}
              >
                <span className="proc-stepper-bar" aria-hidden="true" />
                <span className="proc-stepper-label">{PO_STAGE_SHORT[idx]}</span>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div
      className="proc-progress-inline"
      aria-label={ariaSummary}
      title={meta.label}
    >
      <div className="proc-meter" aria-hidden="true">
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