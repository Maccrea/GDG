import { useEffect, useRef, useState } from 'react'
import { Compass, Lock, MapPin, Menu, Moon, Search, Sun, X, Zap } from 'lucide-react'
import type { Branch } from '../../types/models'
import type { Role } from '../../types/roles'
import { useAuthStore } from '../../stores/auth-store'
import { FilterDropdown } from '../shared/FilterDropdown'
import { BackendStatus } from './BackendStatus'
import { NotificationBell } from './NotificationBell'
import { useTourStore } from '../../stores/tour-store'
import './topbar.css'

function getTimeSlot(): 'pagi' | 'siang' | 'sore' | 'malam' {
  const h = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(
      new Date(),
    ),
  )
  return h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 18 ? 'sore' : 'malam'
}

function getGreeting(userName: string) {
  const firstName = userName.split(' ')[0]
  const greeting = `Selamat ${getTimeSlot()}`
  return firstName ? `${greeting}, ${firstName}` : greeting
}

export function Topbar({
  branch,
  search,
  activePage,
  branches = [],
  theme = 'light',
  onToggleTheme,
  onBranchChange,
  onSearchChange,
  onMenuOpen,
  onNotify,
  onSimulate,
  simulateDisabled = false,
  showBranchSelect = false,
  userName,
  role,
}: {
  branch: string
  search: string
  activePage: string
  branches?: Branch[]
  theme?: 'light' | 'dark'
  onToggleTheme?: () => void
  onBranchChange: (branch: string) => void
  onSearchChange: (value: string) => void
  onMenuOpen: () => void
  onNotify: (message: string) => void
  onSimulate?: () => void
  simulateDisabled?: boolean
  showBranchSelect?: boolean
  userName?: string
  role?: Role
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [greeting] = useState(() => getGreeting(userName ?? ''))
  const startTour = useTourStore((s) => s.start)

  function replayTour() {
    startTour()
  }

  const user = useAuthStore((s) => s.user) as { branchId?: string | null; branch_id?: string | null } | null
  const userBranchId = user?.branchId ?? user?.branch_id
  const userBranchName = branches.find((b) => b.id === userBranchId)?.name ?? 'Cabang saya'

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return
      }
      event.preventDefault()
      inputRef.current?.focus()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  function handleSimulateClick() {
    if (onSimulate) {
      onSimulate()
    } else {
      onNotify('Simulasi agen tidak tersedia.')
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-start">
        <button
          type="button"
          className="mobile-menu"
          onClick={onMenuOpen}
          aria-label="Buka menu navigasi"
        >
          <Menu size={18} strokeWidth={2} />
        </button>

        <div className="breadcrumb" aria-label="Halaman aktif">
          <b>{activePage}</b>
          <span className="topbar-greeting">{greeting}</span>
        </div>
      </div>

      <div className="topbar-actions">
        <BackendStatus />

        <div className="top-search" data-tour="topbar-search">
          <Search size={16} strokeWidth={2} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            placeholder="Cari produk atau cabang"
            aria-label="Cari produk atau cabang"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && search) {
                event.preventDefault()
                onSearchChange('')
              }
            }}
          />
          {search.length > 0 && (
            <button
              type="button"
              className="top-search-clear"
              aria-label="Hapus pencarian"
              onClick={() => {
                onSearchChange('')
                inputRef.current?.focus()
              }}
            >
              <X size={13} strokeWidth={2.2} />
            </button>
          )}
        </div>

        {role === 'store_staff' ? (
          <span className="topbar-branch-locked" title="Akun ini hanya untuk satu cabang">
            <MapPin size={14} aria-hidden="true" />
            {userBranchName}
            <Lock size={12} aria-hidden="true" />
          </span>
        ) : (
          showBranchSelect && (
            <FilterDropdown
              value={branch || 'Semua cabang'}
              options={[
                { value: 'Semua cabang', label: 'Semua cabang' },
                ...branches.map((item) => ({ value: item.name, label: item.name })),
              ]}
              onChange={onBranchChange}
              ariaLabel="Filter cabang"
              icon={<MapPin size={14} strokeWidth={2} aria-hidden="true" />}
              variant="topbar"
            />
          )
        )}

        {onSimulate ? (
          <button
            type="button"
            className="simulate-topbar"
            data-tour="topbar-simulate"
            disabled={simulateDisabled}
            data-role-locked={role !== 'ops_manager' ? 'true' : undefined}
            aria-label="Simulasi lonjakan demand"
            title={
              role !== 'ops_manager'
                ? 'Hanya Manajer Operasional yang dapat menjalankan simulasi'
                : simulateDisabled
                  ? 'Analisis masih berjalan'
                  : undefined
            }
            onClick={handleSimulateClick}
          >
            <Zap size={15} strokeWidth={2} aria-hidden="true" />
            <span>Simulasi lonjakan</span>
          </button>
        ) : null}

        <button
          type="button"
          className="icon-button tour-help"
          data-tour="topbar-tour"
          aria-label="Panduan aplikasi"
          title="Panduan aplikasi — ulangi tur"
          onClick={replayTour}
        >
          <Compass size={16} strokeWidth={1.9} />
        </button>

        <NotificationBell />

        <button
          type="button"
          className="icon-button theme-toggle"
          aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          onClick={() =>
            onToggleTheme ? onToggleTheme() : onNotify('Pengaturan tema belum terhubung.')
          }
        >
          {theme === 'dark' ? (
            <Sun size={16} strokeWidth={1.9} />
          ) : (
            <Moon size={16} strokeWidth={1.9} />
          )}
        </button>
      </div>
    </header>
  )
}