import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, LoaderCircle, RefreshCw, WifiOff } from 'lucide-react'
import { checkHealth } from '../../features/auth/api'
import { apiBaseUrl, useMock } from '../../services/jagarak'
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

  if (health.isLoading) {
    return (
      <div className="conn-banner is-checking" role="status" aria-live="polite">
        <LoaderCircle className="conn-spin" size={15} aria-hidden="true" />
        <span>
          <b>Menghubungkan…</b> sedang memeriksa koneksi ke backend JagaRak.
        </span>
      </div>
    )
  }

  if (health.isError) {
    return (
      <div className="conn-banner is-offline" role="alert">
        <WifiOff size={15} aria-hidden="true" />
        <span>
          <b>Backend tidak terhubung.</b> Periksa koneksi internet/jaringan dan pastikan server{' '}
          <code>{apiBaseUrl}</code> berjalan, lalu coba lagi.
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

  const data = health.data
  return (
    <div className="conn-banner is-online" role="status" aria-live="polite">
      <CheckCircle2 size={15} aria-hidden="true" />
      <span>
        <b>Terhubung ke backend</b>
        {data?.service ? ` · ${data.service}` : ''}
        {data?.version ? ` v${data.version}` : ''}
        {useMock ? ' (mode dummy)' : ''}
      </span>
      <button
        type="button"
        className="conn-refresh"
        onClick={() => void health.refetch()}
        title="Periksa ulang koneksi"
        aria-label="Periksa ulang koneksi"
        disabled={health.isFetching}
      >
        <RefreshCw size={12} className={health.isFetching ? 'conn-spin' : undefined} aria-hidden="true" />
      </button>
    </div>
  )
}
