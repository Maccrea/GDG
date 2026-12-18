import { Check } from 'lucide-react'

export type TimelineEvent = { status: string; date: string; note: string }

export function PoTimeline({ events }: { events: TimelineEvent[] }) {
  if (!events.length) return <p className="panel-subtitle">Belum ada pembaruan status dari supplier.</p>
  return <ol className="po-timeline">
    {events.map((event, index) => <li key={`${event.status}-${event.date}`}>
      <span className="timeline-node">{index < events.length - 1 ? <Check size={11} /> : index + 1}</span>
      <div><b>{event.status.replaceAll('_', ' ')}</b><small>{new Date(event.date).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}</small><p>{event.note}</p></div>
    </li>)}
  </ol>
}