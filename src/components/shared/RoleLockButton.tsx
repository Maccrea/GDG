import type { MouseEvent, ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { ACTION_ACCESS, type Action } from '../../lib/permission'
import { alertRoleRequired, rolesText } from '../../lib/role-alert'

export function RoleLockButton({
  action,
  message,
  className = 'role-lock-btn',
  children,
  title,
}: {
  action: Action
  message?: string
  className?: string
  title?: string
  children: ReactNode
}) {
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    alertRoleRequired(ACTION_ACCESS[action], { action, message })
  }
  return (
    <button
      type="button"
      className={`${className} is-role-locked`}
      aria-disabled="true"
      title={title ?? message ?? `Hanya ${rolesText(ACTION_ACCESS[action])}`}
      onClick={onClick}
    >
      <Lock size={12} strokeWidth={2.4} aria-hidden="true" />
      <span>{children}</span>
    </button>
  )
}

export function RoleRequiredChip({ action, className = 'role-required-chip' }: { action: Action; className?: string }) {
  return (
    <span className={className} title={`Hanya ${rolesText(ACTION_ACCESS[action])}`}>
      <Lock size={11} strokeWidth={2.4} aria-hidden="true" />
      Hanya {rolesText(ACTION_ACCESS[action])}
    </span>
  )
}
