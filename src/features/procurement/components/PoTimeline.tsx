import { Check, X } from 'lucide-react'
import { formatTimelineDate, formatTimelineStatus } from '../procurement-utils'

export type TimelineEvent = { status: string; date: string; note: string }

export function PoTimeline({ events }: { events: TimelineEvent[] }) {
  if (!events.length) {
    return <p className="proc-timeline-empty">Belum ada pembaruan status dari supplier.</p>
  }

  return (
    <ol className="proc-timeline">
      {events.map((event, index) => {
        const statusKey = event.status.trim().toLowerCase()
        const isLast = index === events.length - 1
        const isCancelled = statusKey === 'cancelled'
        const isTerminalDone = isLast && statusKey === 'received'
        const isDone = !isLast || isTerminalDone
        const stateClass = isCancelled
          ? 'is-cancelled'
          : isDone
            ? 'is-done'
            : 'is-current'

        return (
          <li key={`${event.status}-${event.date}-${index}`} className={`proc-tl-item ${stateClass}`}>
            <span className="proc-tl-node" aria-hidden="true">
              {isCancelled ? (
                <X size={11} strokeWidth={2.5} />
              ) : isDone ? (
                <Check size={11} strokeWidth={2.5} />
              ) : (
                index + 1
              )}
            </span>
            <div className="proc-tl-copy">
              <div className="proc-tl-head">
                <b>{formatTimelineStatus(event.status)}</b>
                <small>{formatTimelineDate(event.date)}</small>
              </div>
              {event.note ? <p>{event.note}</p> : null}
            </div>
          </li>
        )
      })}
    </ol>
  )
}