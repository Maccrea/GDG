import {
  Box,
  CircleCheck,
  FileText,
  History,
  Home,
  LogOut,
  Settings2,
  Truck,
  UserRound,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useAuthStore } from '../../stores/auth-store'
import { canSee, ROLE_LABEL, type PageKey } from '../../lib/permission'

type NavItem = {
  label: string
  icon: LucideIcon
  page: PageKey
  badgeType?: 'approval' | 'transfer'
}

type NavGroup = {
  title: string
  items: NavItem[]
}

const navGroups: NavGroup[] = [
  {
    title: 'Operasi',
    items: [
      { label: 'Beranda', icon: Home, page: 'home' },
      { label: 'Kantor AI', icon: UserRound, page: 'office' },
      { label: 'Brief Manager', icon: FileText, page: 'brief' },
      { label: 'Persetujuan', icon: CircleCheck, page: 'approvals', badgeType: 'approval' },
    ],
  },
  {
    title: 'Rantai pasok',
    items: [
      { label: 'Inventory', icon: Box, page: 'inventory' },
      { label: 'Pengadaan', icon: FileText, page: 'procurement' },
      { label: 'Transfer', icon: Truck, page: 'transfers', badgeType: 'transfer' },
    ],
  },
  {
    title: 'Insight',
    items: [
      { label: 'Riwayat dan audit', icon: History, page: 'history' },
      { label: 'Master Data', icon: Settings2, page: 'master' },
    ],
  },
]

const aiAgents = [
  { id: 0, name: 'Ino', division: 'Inventory', color: '#2E9E6B' },
  { id: 1, name: 'Wiro', division: 'Gudang', color: '#3B7DDD' },
  { id: 2, name: 'Prima', division: 'Procurement', color: '#E5732B' },
  { id: 3, name: 'Tari', division: 'Toko', color: '#8A5CE0' },
]

const SKIN = ['#F2C9A5', '#C98E64', '#E8B98F', '#F6D3B3']
const HAIR = ['#2a2420', '#4b2e1c', '#1c1c28', '#3a2418']
const HIJAB = '#FFF1E3'

function AgentAvatar({ index, color }: { index: number; color: string }) {
  const sk = SKIN[index] ?? SKIN[0]
  const hr = HAIR[index] ?? HAIR[0]

  return (
    <svg viewBox="12 4 76 76" className="ai-avatar-svg" width="100%" height="100%" aria-hidden="true">
      {index === 2 && <ellipse cx="50" cy="48" rx="30" ry="34" fill={HIJAB} />}
      <rect x="20" y="66" width="60" height="58" rx="26" fill={color} />
      <rect x="42" y="64" width="16" height="10" rx="5" fill={sk} />
      <path d="M40 68l10 12 10-12" fill="#fff" opacity={0.9} />
      <circle cx="50" cy="44" r="23" fill={sk} />

      {index === 0 && <path d="M27 40a23 23 0 0146 0c-10-9-34-10-46 0z" fill={hr} />}
      {index === 1 && (
        <g fill={hr}>
          <circle cx="32" cy="24" r="9" />
          <circle cx="50" cy="18" r="11" />
          <circle cx="68" cy="24" r="9" />
        </g>
      )}
      {index === 2 && (
        <path d="M26 41a24 24 0 0148 0c-8-5-15-11-24-11s-16 6-24 11z" fill={HIJAB} />
      )}
      {index === 3 && (
        <path
          d="M24 56V38a26 26 0 0152 0v18c-5 0-6-10-6-17-10-3-30-3-40 0 0 7-1 17-6 17z"
          fill={hr}
        />
      )}

      <circle cx="36" cy="52" r="4" fill="#FF7A8A" opacity={0.35} />
      <circle cx="64" cy="52" r="4" fill="#FF7A8A" opacity={0.35} />
      <ellipse cx="41" cy="44" rx="2.6" ry="3.2" fill="#222" />
      <ellipse cx="59" cy="44" rx="2.6" ry="3.2" fill="#222" />
      <path d="M43 54q7 6 14 0" stroke="#7a3b2e" fill="none" strokeWidth={2.2} strokeLinecap="round" />
      {index === 3 && (
        <g fill="none" stroke="#222" strokeWidth={1.8}>
          <circle cx="41" cy="44" r="7" />
          <circle cx="59" cy="44" r="7" />
          <path d="M48 44h4" />
        </g>
      )}
    </svg>
  )
}

export function Sidebar({
  open,
  pendingCount,
  activePage,
  onNavigate,
  onClose,
  transferCount = 0,
  agentStatuses,
  onLogout,
}: {
  open: boolean
  pendingCount: number
  activePage: string | undefined
  onNavigate: (label: string) => void
  onClose: () => void
  transferCount?: number
  agentStatuses?: Record<string, string>
  onSelectAgent?: (agentName: string) => void
  onLogout?: () => void
}) {
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.user)
  const role = user?.role
  const displayName = user?.name ?? 'Pengguna'
  const roleLabel = role ? ROLE_LABEL[role] : '—'
  const initials = displayName
    .split(' ')
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase()

  const openAgentChat = (agentId: number) => {
    navigate(`/ai-office?agent=${agentId}&tab=chat`)
    onClose()
  }

  return (
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="brand">
        <div className="brand-mark">
          <img
            src="/logo.png"
            alt="JagaRak"
          />
        </div>
        <strong>JagaRak</strong>
        <button type="button" className="mobile-close" onClick={onClose} aria-label="Tutup menu">
          <X size={16} />
        </button>
      </div>

      <nav className="nav-list" aria-label="Navigasi" data-tour="sidebar-nav">
        {navGroups.map((group) => {
          const items = group.items.filter((item) => canSee(role, item.page))
          if (items.length === 0) return null
          return (
            <div className="nav-group" key={group.title}>
              <p className="nav-caption">{group.title}</p>
              {items.map(({ label, icon: Icon, page, badgeType }) => {
                const isActive = label === activePage
                const badgeValue =
                  badgeType === 'approval'
                    ? pendingCount
                    : badgeType === 'transfer'
                      ? transferCount
                      : 0

                return (
                  <button
                    type="button"
                    key={label}
                    className={`nav-item ${isActive ? 'nav-active' : ''}`}
                    onClick={() => onNavigate(label)}
                    aria-current={isActive ? 'page' : undefined}
                    data-tour={
                      page === 'approvals'
                        ? 'nav-approvals'
                        : page === 'procurement'
                          ? 'nav-procurement'
                          : page === 'transfers'
                            ? 'nav-transfers'
                            : page === 'history'
                              ? 'nav-history'
                              : page === 'master'
                                ? 'nav-master'
                                : undefined
                    }
                  >
                    <Icon size={19} strokeWidth={1.8} />
                    <span>{label}</span>
                    {badgeValue > 0 && (
                      <b className={`nav-badge ${badgeType === 'transfer' ? 'nav-badge-blue' : ''}`}>
                        {badgeValue}
                      </b>
                    )}
                  </button>
                )
              })}
            </div>
          )
        })}
      </nav>

      <div className="sidebar-section">
        <section className="ai-team">
          <span className="ai-team-title">Tim AI · 4 divisi</span>
          {aiAgents.map((agent) => {
            const status = agentStatuses?.[agent.name] ?? 'Standby'
            return (
              <button
                key={agent.id}
                type="button"
                onClick={() => openAgentChat(agent.id)}
                aria-label={`Buka obrolan dengan ${agent.name}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  width: '100%',
                  padding: '6px 8px',
                  border: 'none',
                  borderRadius: 10,
                  background: 'transparent',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: '50%',
                    background: '#F1F5F9',
                    overflow: 'hidden',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AgentAvatar index={agent.id} color={agent.color} />
                </span>
                <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
                  <b style={{ fontSize: 14, fontWeight: 600, color: '#0F172A' }}>{agent.name}</b>
                  <small style={{ fontSize: 12, color: '#64748B' }}>
                    {agent.division} · {status}
                  </small>
                </span>
              </button>
            )
          })}
        </section>
      </div>

      <div className="sidebar-footer">
        <div className="profile">
          <span className="avatar">{initials || 'U'}</span>
          <span className="profile-info">
            <b>{displayName}</b>
            <small>{roleLabel}</small>
          </span>
          <button type="button" className="logout-btn" onClick={onLogout} aria-label="Keluar">
            <LogOut size={17} strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </aside>
  )
}
