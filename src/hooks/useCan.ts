import { useAuthStore } from '../stores/auth-store'
import { canDo, canSee, canDecide, type Action, type PageKey } from '../lib/permission'

export const useRole = () => useAuthStore((s) => s.user?.role)
export const useUser = () => useAuthStore((s) => s.user)
export const useCan = (a: Action) => canDo(useRole(), a)
export const useCanSee = (p: PageKey) => canSee(useRole(), p)
export const useCanDecide = (item: { action_type: string; payload: { total?: number } }) =>
  canDecide(useRole(), item)
