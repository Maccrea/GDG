import type { Role } from '../types/roles'

export type PageKey =
  | 'home' | 'office' | 'brief' | 'approvals' | 'inventory'
  | 'procurement' | 'transfers' | 'history' | 'master'

const M: Role = 'ops_manager'
const I: Role = 'inventory_staff'
const W: Role = 'warehouse_staff'
const P: Role = 'procurement_staff'
const S: Role = 'store_staff'

/**
 * Matriks akses halaman per role (flow JagaRak):
 * - ops_manager       : semua halaman (pemilik proses end-to-end)
 * - inventory_staff   : Beranda, Kantor AI, Brief, Inventory
 * - warehouse_staff   : Beranda, Kantor AI, Pengadaan, Transfer
 * - procurement_staff : Beranda, Kantor AI, Brief, Persetujuan, Inventory, Pengadaan, Transfer, Riwayat
 * - store_staff       : Beranda, Kantor AI, Inventory, Transfer
 */
export const PAGE_ACCESS: Record<PageKey, Role[]> = {
  home: [M, I, W, P, S],
  office: [M, I, W, P, S],
  brief: [M, I, P],
  approvals: [M, P],
  inventory: [M, I, P, S],
  procurement: [M, W, P],
  transfers: [M, W, P, S],
  history: [M, P],
  master: [M],
}

/**
 * Aksi yang dibatasi role sesuai flow:
 * 1-5  : ops_manager memulai analisis (membekukan snapshot, mendelegasikan 4 divisi, menyusun brief)
 * 6    : ops_manager & procurement_staff memutuskan persetujuan
 * 7    : eksekusi & pembuatan tugas lapangan
 * 8    : warehouse_staff & store_staff mengerjakan tugas lapangan
 * 9-10 : audit ditutup + laporan akhir (termasuk Telegram) di akhir, hanya ops_manager
 */
export const ACTION_ACCESS = {
  'run:start': [M],
  'run:cancel': [M],
  'run:close': [M],
  'snapshot:freeze': [M],
  'approval:decide': [M, P],
  'field_task:complete': [W, S],
  'po:receive': [W],
  'transfer:dispatch': [W],
  'transfer:receive': [S],
  'shelf:fill': [S],
  'stock:count': [M, I],
  'audit:close': [M],
  'telegram:send': [M, P],
  'master:edit': [M],
} satisfies Record<string, Role[]>

export type Action = keyof typeof ACTION_ACCESS

export const canSee = (r: Role | undefined, p: PageKey) =>
  !!r && PAGE_ACCESS[p].includes(r)

export const canDo = (r: Role | undefined, a: Action) =>
  !!r && (ACTION_ACCESS[a] as Role[]).includes(r)

export const PO_LIMIT = 5_000_000

/**
 * Aturan can_decide (dokumen BE 2.3):
 * - purchase_order < ambang (default Rp5.000.000) & stock_transfer : procurement_staff, ops_manager
 * - purchase_order >= ambang, stock_adjustment, invoice_release   : ops_manager saja
 */
export function canDecide(
  r: Role | undefined,
  item: { action_type: string; payload?: { total?: number } },
) {
  if (!r) return false
  if (r === M) return true
  if (r !== P) return false
  const actionType = item.action_type.toLowerCase()
  if (actionType === 'stock_transfer') return true
  if (actionType === 'purchase_order') {
    return (item.payload?.total ?? Infinity) < PO_LIMIT
  }
  // stock_adjustment, invoice_release, dan lainnya hanya ops_manager
  return false
}

/** Label role untuk ditampilkan di UI. */
export const ROLE_LABEL: Record<Role, string> = {
  ops_manager: 'Manajer Operasional',
  inventory_staff: 'Staf Inventory',
  warehouse_staff: 'Staf Gudang',
  procurement_staff: 'Staf Procurement',
  store_staff: 'Staf Toko',
}

/** Peran divisi AI pada langkah 2-3 flow (4 divisi bekerja paralel). */
export type DivisionKey = 'inventory' | 'warehouse' | 'procurement' | 'store'

export const DIVISION_OWNER: Record<DivisionKey, { role: Role; agent: string; label: string }> = {
  inventory: { role: 'inventory_staff', agent: 'Ino', label: 'Divisi Inventory' },
  warehouse: { role: 'warehouse_staff', agent: 'Wiro', label: 'Divisi Gudang' },
  procurement: { role: 'procurement_staff', agent: 'Prima', label: 'Divisi Procurement' },
  store: { role: 'store_staff', agent: 'Tari', label: 'Divisi Toko' },
}
