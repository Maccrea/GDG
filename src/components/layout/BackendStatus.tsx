import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, LoaderCircle, RefreshCw, Server, WifiOff } from 'lucide-react'
import { checkHealth } from '../../features/auth/api'
import { apiBaseUrl, useMock } from '../../services/jagarak'
import './backend-status.css'

/**
 * Indikator status backend di topbar (menggantikan pill kecil).
 * Ringkas di topbar: titik status + label. Klik → popover berisi detail
 * layanan, versi, alamat API, mode data, waktu cek terakhir, dan tombol periksa ulang.
 */
export function BackendStatus() {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  // Query yang sama dengan ConnectionBanner / LoginPage — satu cache, satu polling.
  const health = useQuery({
    queryKey: ['health'],
    queryFn: checkHealth,
    retry: false,
    staleTime: 30_000,
    refetchInterval: (query) => (query.state.status === 'error' ? 10_000 : 60_000),
    refetchOnWindowFocus: true,
  })

  useEffect(() => {
    if (!open) return
    function handlePointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false)
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const state = health.isLoading ? 'checking' : health.isError ? 'offline' : 'online'
  const label = state === 'checking' ? 'Menghubungkan' : state === 'offline' ? 'Terputus' : 'Terhubung'
  const title =
    state === 'checking'
      ? 'Memeriksa koneksi ke backend…'
      : state === 'offline'
        ? 'Backend tidak terhubung — klik untuk detail & coba lagi'
        : 'Backend terhubung — klik untuk detail koneksi'

  const data = health.data
  const checkedAt = health.dataUpdatedAt
    ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(health.dataUpdatedAt))
    : '—'

  return (
    <div className="bs-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`bs-chip is-${state}`}
        onClick={() => setOpen((prev) => !prev)}
        title={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Status backend: ${label}`}
      >
        <span className={`bs-dot is-${state}`} aria-hidden="true">
          {state === 'checking' ? <LoaderCircle size={12} className="bs-spin" /> : state === 'offline' ? <WifiOff size={12} /> : null}
        </span>
        <span className="bs-chip-copy">
          <small>Backend</small>
          <b>{label}</b>
        </span>
        <ChevronDown size={14} className="bs-chevron" aria-hidden="true" />
      </button>

      {open && (
        <div className="bs-popover" role="dialog" aria-label="Detail koneksi backend">
          <div className={`bs-pop-head is-${state}`}>
            <span className="bs-pop-icon" aria-hidden="true">
              {state === 'checking' ? <LoaderCircle size={16} className="bs-spin" /> : state === 'offline' ? <WifiOff size={16} /> : <Server size={16} />}
            </span>
            <div>
              <b>{state === 'checking' ? 'Menghubungkan ke backend…' : state === 'offline' ? 'Backend tidak terhubung' : 'Backend terhubung'}</b>
              <small>
                {state === 'offline'
                  ? 'Periksa koneksi jaringan atau pastikan server berjalan.'
                  : data?.service
                    ? `${data.service}${data.version ? ` · v${data.version}` : ''}`
                    : 'Layanan JagaRak'}
              </small>
            </div>
          </div>

          <dl className="bs-pop-rows">
            <div>
              <dt>Alamat API</dt>
              <dd title={apiBaseUrl}><code>{apiBaseUrl}</code></dd>
            </div>
            <div>
              <dt>Mode data</dt>
              <dd>{useMock ? 'Data dummy lokal' : 'Backend live'}</dd>
            </div>
            <div>
              <dt>Terakhir diperiksa</dt>
              <dd>{checkedAt} WIB</dd>
            </div>
          </dl>

          <button
            type="button"
            className="bs-pop-action"
            onClick={() => void health.refetch()}
            disabled={health.isFetching}
          >
            {health.isFetching ? <LoaderCircle size={14} className="bs-spin" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
            {health.isFetching ? 'Memeriksa ulang…' : 'Periksa ulang koneksi'}
          </button>
        </div>
      )}
    </div>
  )
}
