import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, MapPin, Menu, Moon, Search, Sun, X, Zap } from 'lucide-react'
import type { Branch } from '../../types/models'
import type { Role } from '../../types/roles'
import { NotificationBell } from './NotificationBell'
import './topbar.css'

/** Sapaan santai per peran & waktu (WIB), biar topbar nggak kaku. */
const ROLE_GREETING: Record<Role, string> = {
  ops_manager: 'Siap memimpin hari ini',
  inventory_staff: 'Saatnya cocokin stok',
  warehouse_staff: 'Siap gerak di gudang',
  procurement_staff: 'PO nunggu di-review',
  store_staff: 'Rak nunggu diisi',
}
const TIME_SLOT_GREETING: Record<'pagi' | 'siang' | 'sore' | 'malam', string[]> = {
  pagi: ['Selamat pagi', 'Semangat pagi', 'Halo pagi'],
  siang: ['Selamat siang', 'Tetap fokus siang ini', 'Halo siang'],
  sore: ['Selamat sore', 'Sore, hampir selesai', 'Halo sore'],
  malam: ['Selamat malam', 'Masih semangat malam ini', 'Halo malam'],
}

function getTimeSlot(): 'pagi' | 'siang' | 'sore' | 'malam' {
  const h = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(
      new Date(),
    ),
  )
  return h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 18 ? 'sore' : 'malam'
}

function getGreeting(userName: string, role?: Role) {
  const options = TIME_SLOT_GREETING[getTimeSlot()]
  const pick = options[Math.floor(Math.random() * options.length)]
  const roleLine = role ? ROLE_GREETING[role] : undefined
  const headline = userName ? `${pick}, ${userName}` : pick
  return [headline, roleLine].filter(Boolean).join(' · ')
}

function BranchFilterDropdown({
  branch,
  branches,
  onBranchChange,
}: {
  branch: string
  branches: Branch[]
  onBranchChange: (branch: string) => void
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handlePointerDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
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

  const options = ['Semua cabang', ...branches.map((item) => item.name)]

  return (
    <div className="branch-filter" ref={wrapRef}>
      <button
        type="button"
        className={`branch-trigger${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter cabang"
        onClick={() => setOpen((prev) => !prev)}
      >
        <MapPin size={14} strokeWidth={2} aria-hidden="true" />
        <span>{branch || 'Semua cabang'}</span>
        <ChevronDown size={14} strokeWidth={2} className="branch-chevron" aria-hidden="true" />
      </button>

      {open && (
        <ul className="branch-menu" role="listbox" aria-label="Pilih cabang">
          {options.map((option) => {
            const active = branch === option
            return (
              <li key={option} role="option" aria-selected={active}>
                <button
                  type="button"
                  className={`branch-option${active ? ' is-active' : ''}`}
                  onClick={() => {
                    onBranchChange(option)
                    setOpen(false)
                  }}
                >
                  <span>{option}</span>
                  {active && <Check size={14} strokeWidth={2.4} aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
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
  const [greeting] = useState(() => getGreeting(userName ?? '', role))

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
        <div className="top-search">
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

        {showBranchSelect && (
          <BranchFilterDropdown
            branch={branch}
            branches={branches}
            onBranchChange={onBranchChange}
          />
        )}

        {onSimulate ? (
          <button
            type="button"
            className="simulate-topbar"
            disabled={simulateDisabled}
            aria-label="Simulasi lonjakan demand"
            title={simulateDisabled ? 'Analisis masih berjalan' : undefined}
            onClick={handleSimulateClick}
          >
            <Zap size={15} strokeWidth={2} aria-hidden="true" />
            <span>Simulasi lonjakan</span>
          </button>
        ) : null}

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