import { useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { getApprovals } from '../../features/approvals/api'
import { getBranches } from '../../features/master-data/api'
import { useAuthStore } from '../../stores/auth-store'
import { useNotificationStore } from '../../stores/notification-store'
import { useUiStore } from '../../stores/ui-store'
import { EvidenceDrawer } from '../shared/EvidenceDrawer'
import { useAgentStream } from '../../features/command-center/hooks/useAgentStream'

const routes: Record<string, string> = {
  Beranda: '/',
  'Kantor AI': '/ai-office',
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
  const clearSession = useAuthStore((state) => state.clearSession)
  const addNotification = useNotificationStore((state) => state.add)
  const agent = useAgentStream()
  const approvalsQuery = useQuery({ queryKey: ['approvals'], queryFn: () => getApprovals() })
  const branchesQuery = useQuery({ queryKey: ['branches'], queryFn: () => getBranches() })
  const activePage = Object.entries(routes).find(([, path]) => path === pathname)?.[0]
    ?? (pathname.startsWith('/procurement/pos/') ? 'Pengadaan' : pathname === '/audit-logs' ? 'Riwayat dan audit' : 'Beranda')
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
        activePage={activePage}
        onNavigate={(label) => { setMenuOpen(false); openPage(label) }}
        agentStatuses={Object.fromEntries(['Ino', 'Wiro', 'Prima', 'Tari'].map((name) => [name, agent.running ? 'Menganalisis' : 'Standby']))}
        onLogout={() => { clearSession(); navigate('/login', { replace: true }) }}
        onClose={() => setMenuOpen(false)}
      />
      <div className="main-column">
        <Topbar
          branch={branch}
          search={search}
          activePage={activePage}
          branches={branchesQuery.data ?? []}
          onBranchChange={setBranch}
          onSearchChange={setSearch}
          onMenuOpen={() => setMenuOpen(true)}
          onNotify={notify}
          onSimulate={() => void agent.startRun('Analisis lonjakan demand dan usulkan pengadaan.', 'simulation')}
          showBranchSelect={
            activePage === 'Beranda' || activePage === 'Inventory' || activePage === 'Transfer'
          }
        />
        <main className="page-content"><Outlet context={agent} /></main>
      </div>
      {evidenceOpen && <EvidenceDrawer onClose={() => setEvidenceOpen(false)} />}
    </div>
  )
}