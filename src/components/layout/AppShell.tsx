import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { ConnectionBanner } from './ConnectionBanner'
import { getApprovals } from '../../features/approvals/api'
import { getBranches } from '../../features/master-data/api'
import { getTransfers } from '../../features/transfers/api'
import { useAuthStore } from '../../stores/auth-store'
import { useNotificationStore } from '../../stores/notification-store'
import { useUiStore } from '../../stores/ui-store'
import { canDo, canSee } from '../../lib/permission'
import { alertRoleRequired } from '../../lib/role-alert'
import { EvidenceDrawer } from '../shared/EvidenceDrawer'
import { useAgentStream } from '../../features/command-center/hooks/useAgentStream'
import { GuidedTour } from '../../features/onboarding/GuidedTour'
import { seenKeyFor, tourKeyFor, useTourStore } from '../../stores/tour-store'

const routes: Record<string, string> = {
  Beranda: '/',
  'Kantor AI': '/ai-office',
  'Brief Manager': '/brief',
  Persetujuan: '/approvals',
  Inventory: '/inventory',
  Pengadaan: '/procurement',
  Transfer: '/transfers',
  'Riwayat dan audit': '/runs',
  'Master Data': '/master',
}

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const branch = useUiStore((state) => state.branch)
  const search = useUiStore((state) => state.search)
  const setBranch = useUiStore((state) => state.setBranch)
  const setSearch = useUiStore((state) => state.setSearch)
  const evidenceOpen = useUiStore((state) => state.evidenceOpen)
  const setEvidenceOpen = useUiStore((state) => state.setEvidenceOpen)
  const user = useAuthStore((state) => state.user)
  const clearSession = useAuthStore((state) => state.clearSession)
  const startTour = useTourStore((state) => state.start)
  const activeTour = useTourStore((state) => state.activeTour)
  const addNotification = useNotificationStore((state) => state.add)
  const { resolvedTheme, setTheme } = useTheme()
  const theme = resolvedTheme === 'dark' ? 'dark' : 'light'
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  const agent = useAgentStream()
  const role = user?.role
  const approvalsQuery = useQuery({
    queryKey: ['approvals'],
    queryFn: () => getApprovals(),
    enabled: canSee(role, 'approvals'),
  })
  const branchesQuery = useQuery({ queryKey: ['branches'], queryFn: () => getBranches() })
  const transfersQuery = useQuery({
    queryKey: ['transfers'],
    queryFn: () => getTransfers(),
    enabled: canSee(role, 'transfers'),
  })
  const activePage = Object.entries(routes).find(([, path]) => path === pathname)?.[0]
    ?? (pathname.startsWith('/procurement/pos/') ? 'Pengadaan' : pathname === '/audit-logs' ? 'Riwayat dan audit' : 'Beranda')

  const agentStatuses: Record<string, string> = {}
  for (const report of agent.divisions) {
    const name = report.agent || { inventory: 'Ino', warehouse: 'Wiro', procurement: 'Prima', store: 'Tari' }[report.division]
    agentStatuses[name] =
      report.status === 'running'
        ? 'Menganalisis'
        : report.status === 'done'
          ? 'Selesai'
          : report.status === 'failed'
            ? 'Gagal'
            : agent.running
              ? 'Menunggu'
              : 'Standby'
  }
  for (const name of ['Ino', 'Wiro', 'Prima', 'Tari']) {
    if (!agentStatuses[name]) agentStatuses[name] = agent.running ? 'Menganalisis' : 'Standby'
  }

  const simulateRef = useRef(agent.simulateSpike)
  useEffect(() => {
    simulateRef.current = agent.simulateSpike
  }, [agent.simulateSpike])

  useEffect(() => {
    if (activeTour !== 'simulate') return
    const handler = () => {
      if (!canDo(user?.role, 'run:start')) return
      // Pindah halaman diurus oleh langkah tur ('/ai-office'), agar tidak
      // bertabrakan dengan navigasi tur itu sendiri.
      void simulateRef.current()
    }
    window.addEventListener('jagarak:simulate', handler)
    return () => window.removeEventListener('jagarak:simulate', handler)
  }, [activeTour, user?.role])

  const notify = (message: string) => {
    addNotification('JagaRak', message)
    toast(message)
  }
  const openPage = (label: string) => {
    const path = routes[label]
    if (path) navigate(path)
  }

  return (
    <div className="app-shell">
      {menuOpen && <button className="mobile-backdrop" onClick={() => setMenuOpen(false)} aria-label="Tutup menu" />}
      <Sidebar
        open={menuOpen}
        pendingCount={approvalsQuery.data?.filter((item) => item.status === 'pending').length ?? 0}
        transferCount={
          transfersQuery.data?.filter((item) => item.status === 'in_transit' || item.status === 'packed' || item.status === 'picking').length ?? 0
        }
        activePage={activePage}
        onNavigate={(label) => { setMenuOpen(false); openPage(label) }}
        agentStatuses={agentStatuses}
        onLogout={() => { clearSession(); navigate('/login', { replace: true }) }}
        onClose={() => setMenuOpen(false)}
      />
      <div className="main-column">
        <ConnectionBanner />
        <Topbar
          branch={branch}
          search={search}
          activePage={activePage}
          branches={branchesQuery.data ?? []}
          theme={theme}
          onToggleTheme={toggleTheme}
          onBranchChange={setBranch}
          onSearchChange={setSearch}
          onMenuOpen={() => setMenuOpen(true)}
          onNotify={notify}
          onSimulate={() => {
            if (!canDo(user?.role, 'run:start')) {
              alertRoleRequired(['ops_manager'], {
                action: 'run:start',
                message: 'Simulasi lonjakan demand hanya dapat dijalankan Manajer Operasional.',
              })
              return
            }
            const userKey = tourKeyFor(user)
            const alreadySeen = userKey ? Boolean(useTourStore.getState().seen[seenKeyFor('simulate', userKey)]) : true
            if (!alreadySeen) {
              startTour('simulate', true)
              return
            }
            navigate('/ai-office')
            void agent.simulateSpike()
          }}
          simulateDisabled={agent.running}
          showBranchSelect={
            activePage === 'Beranda' || activePage === 'Inventory' || activePage === 'Transfer'
          }
          userName={user?.name}
          role={user?.role}
        />
        <main className="page-content"><Outlet context={agent} /></main>
      </div>
      {evidenceOpen && <EvidenceDrawer onClose={() => setEvidenceOpen(false)} />}
      <GuidedTour />
    </div>
  )
}
