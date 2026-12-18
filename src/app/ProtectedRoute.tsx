import { useQuery } from '@tanstack/react-query'
import { Navigate, Outlet, useLocation } from 'react-router'
import { getCurrentUser } from '../features/auth/api'
import { useAuthStore } from '../stores/auth-store'

export function ProtectedRoute() {
  const session = useAuthStore((state) => state.session)
  const clearSession = useAuthStore((state) => state.clearSession)
  const location = useLocation()
  const validation = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: getCurrentUser,
    enabled: Boolean(session?.token),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
  })

  if (!session?.token) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (validation.isLoading) return <main aria-busy="true">Memverifikasi sesi...</main>
  if (validation.isError) {
    return (
      <main role="alert">
        <p>Sesi gagal diverifikasi: {validation.error.message}</p>
        <button type="button" onClick={clearSession}>Kembali ke login</button>
      </main>
    )
  }

  return <Outlet />
}