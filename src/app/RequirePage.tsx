import { useEffect, useRef } from 'react'
import { Navigate, Outlet } from 'react-router'
import { useAuthStore } from '../stores/auth-store'
import { useTourStore } from '../stores/tour-store'
import { canSee, PAGE_ACCESS, type PageKey } from '../lib/permission'
import { alertPageRole } from '../lib/role-alert'

const PAGE_LABEL: Record<PageKey, string> = {
  home: 'Beranda',
  office: 'Kantor AI',
  brief: 'Brief Manager',
  approvals: 'Persetujuan',
  inventory: 'Inventory',
  procurement: 'Pengadaan',
  transfers: 'Transfer',
  history: 'Riwayat dan audit',
  master: 'Master Data',
}


export function RequirePage({ page }: { page: PageKey }) {
  const role = useAuthStore((state) => state.user?.role)
  const allowed = canSee(role, page)
  const alerted = useRef(false)

  useEffect(() => {
    if (role && !allowed && !alerted.current) {
      alerted.current = true
      alertPageRole(PAGE_ACCESS[page], PAGE_LABEL[page])
      // Tur tidak boleh membawa pengguna ke halaman yang tidak boleh dibuka.
      if (useTourStore.getState().activeTour) useTourStore.getState().stop()
    }
    if (allowed) alerted.current = false
  }, [role, allowed, page])

  if (!role) return <Navigate to="/login" replace />
  return allowed ? <Outlet /> : <Navigate to="/" replace />
}

export type { PageKey }
