import { Navigate, Outlet } from 'react-router'
import { canSee, type PageKey } from '../lib/permission'
import { useRole } from '../hooks/useCan'

export function RequirePage({ page }: { page: PageKey }) {
  const role = useRole()
  if (!role) return <Navigate to="/login" replace />
  return canSee(role, page) ? <Outlet /> : <Navigate to="/" replace />
}

export type { PageKey }
