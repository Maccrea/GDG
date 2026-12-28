import { createElement } from 'react'
import { toast } from 'sonner'
import { Lock } from 'lucide-react'
import { ROLE_LABEL, type Action } from './permission'
import type { Role } from '../types/roles'

export function rolesText(roles: readonly Role[]): string {
  const labels = roles.map((role) => ROLE_LABEL[role])
  if (labels.length <= 1) return labels[0] ?? 'peran tertentu'
  return `${labels.slice(0, -1).join(', ')} atau ${labels[labels.length - 1]}`
}

export type RoleDeniedOptions = {
  action: Action
  message?: string
}

const ACTION_NOUN: Partial<Record<Action, string>> = {
  'run:start': 'memulai analisis',
  'run:cancel': 'membatalkan analisis',
  'run:close': 'menutup run',
  'snapshot:freeze': 'membekukan snapshot',
  'approval:decide': 'memutuskan usulan',
  'field_task:complete': 'menyelesaikan tugas lapangan',
  'po:receive': 'menerima barang PO',
  'transfer:dispatch': 'mengirim transfer',
  'transfer:receive': 'mengonfirmasi penerimaan transfer',
  'shelf:fill': 'mengisi rak',
  'stock:count': 'menghitung stok',
  'audit:close': 'menutup audit',
  'telegram:send': 'mengirim ringkasan ke Telegram',
  'master:edit': 'mengubah Master Data',
}

function showRoleToast(title: string, description: string) {
  toast.warning(title, {
    id: 'role-denied',
    icon: createElement(Lock, { size: 16, strokeWidth: 2.2, 'aria-hidden': true }),
    description,
    duration: 4000,
  })
}

export function alertRoleRequired(roles: readonly Role[], options: RoleDeniedOptions) {
  const message =
    options.message ??
    `Hanya ${rolesText(roles)} yang dapat ${ACTION_NOUN[options.action] ?? 'melakukan aksi ini'}.`
  showRoleToast(message, 'Akun kamu belum punya izin untuk aksi ini.')
}

export function alertPageRole(roles: readonly Role[], pageLabel?: string) {
  const where = pageLabel ? `Halaman ${pageLabel}` : 'Halaman ini'
  showRoleToast(
    `${where} hanya untuk ${rolesText(roles)}.`,
    'Kamu belum punya akses ke halaman ini, jadi kamu dikembalikan ke Beranda.',
  )
}