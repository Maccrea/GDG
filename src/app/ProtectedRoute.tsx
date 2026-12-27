import { useQuery } from '@tanstack/react-query'
import { Navigate, Outlet, useLocation } from 'react-router'
import { LoaderCircle, RefreshCw, WifiOff } from 'lucide-react'
import { getCurrentUser } from '../features/auth/api'
import { useAuthStore } from '../stores/auth-store'
import { ApiError } from '../types/api'
import { apiBaseUrl } from '../services/jagarak'
import './protected-route.css'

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

  if (validation.isLoading) {
    return (
      <main className="route-gate" role="status" aria-busy="true" aria-live="polite">
        <LoaderCircle className="route-gate-spin" size={22} aria-hidden="true" />
        <b>Menghubungkan ke backend…</b>
        <span>Memverifikasi sesi Anda dengan server JagaRak.</span>
      </main>
    )
  }
  if (validation.isError) {
    const { error } = validation
    const isNetwork =
      error instanceof ApiError && (error.code === 'network_error' || error.status === 0)
    if (isNetwork) {
      return (
        <main className="route-gate is-error" role="alert">
          <WifiOff size={22} aria-hidden="true" />
          <b>Backend tidak terhubung.</b>
          <span>
            Periksa koneksi internet/jaringan dan pastikan server <code>{apiBaseUrl}</code> berjalan.
          </span>
          <div className="route-gate-actions">
            <button
              type="button"
              className="route-gate-primary"
              onClick={() => void validation.refetch()}
              disabled={validation.isFetching}
            >
              <RefreshCw size={14} className={validation.isFetching ? 'route-gate-spin' : undefined} aria-hidden="true" />
              {validation.isFetching ? 'Menghubungkan…' : 'Coba lagi'}
            </button>
            <button type="button" className="route-gate-ghost" onClick={clearSession}>
              Kembali ke login
            </button>
          </div>
        </main>
      )
    }
    return (
      <main className="route-gate is-error" role="alert">
        <b>Sesi gagal diverifikasi.</b>
        <span>{error.message}</span>
        <div className="route-gate-actions">
          <button type="button" className="route-gate-primary" onClick={() => void validation.refetch()}>
            Coba lagi
          </button>
          <button type="button" className="route-gate-ghost" onClick={clearSession}>
            Kembali ke login
          </button>
        </div>
      </main>
    )
  }

  return <Outlet />
}
