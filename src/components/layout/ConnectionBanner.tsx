import { useQuery } from '@tanstack/react-query'
import { RefreshCw, WifiOff } from 'lucide-react'
import { checkHealth } from '../../features/auth/api'
import { apiBaseUrl } from '../../services/jagarak'
import './connection-banner.css'

export function ConnectionBanner() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: checkHealth,
    retry: false,
    refetchInterval: (query) => (query.state.status === 'error' ? 10_000 : 60_000),
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  })

  if (!health.isError) return null

  return (
    <div className="conn-banner is-offline" role="alert">
      <WifiOff size={15} aria-hidden="true" />
      <span>
        <b>Backend tidak terhubung.</b> Pastikan server <code>{apiBaseUrl}</code> berjalan.
      </span>
      <button
        type="button"
        className="conn-retry"
        onClick={() => void health.refetch()}
        disabled={health.isFetching}
      >
        <RefreshCw size={13} className={health.isFetching ? 'conn-spin' : undefined} aria-hidden="true" />
        {health.isFetching ? 'Menghubungkan…' : 'Coba lagi'}
      </button>
    </div>
  )
}