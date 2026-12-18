import { Inbox } from 'lucide-react'

export function EmptyState({
  title, description, action,
}: {
  title: string
  description: string
  action?: { label: string; onClick: () => void }
}) {
  return (
    <div className="empty-state" role="status">
      <span><Inbox size={20} /></span>
      <b>{title}</b>
      <p>{description}</p>
      {action && <button className="text-button" onClick={action.onClick}>{action.label}</button>}
    </div>
  )
}