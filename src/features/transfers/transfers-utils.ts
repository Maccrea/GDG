import type { StockTransfer } from '../../types/models'

export type TransferStatusKey =
  | 'in_transit'
  | 'approved'
  | 'proposed'
  | 'picking'
  | 'packed'
  | 'received'
  | 'cancelled'

export type TransferTone = 'blue' | 'amber' | 'neutral' | 'green' | 'red'

export const TRANSFER_STATUS_ORDER: TransferStatusKey[] = [
  'in_transit',
  'packed',
  'picking',
  'approved',
  'proposed',
  'received',
  'cancelled',
]

export const TRANSFER_STATUS_META: Record<
  TransferStatusKey,
  { label: string; tone: TransferTone; rank: number; canReceive: boolean; canDispatch: boolean }
> = {
  in_transit: {
    label: 'Dalam perjalanan',
    tone: 'blue',
    rank: 0,
    canReceive: true,
    canDispatch: false,
  },
  packed: {
    label: 'Dikemas',
    tone: 'blue',
    rank: 1,
    canReceive: false,
    canDispatch: true,
  },
  picking: {
    label: 'Disiapkan',
    tone: 'blue',
    rank: 2,
    canReceive: false,
    canDispatch: true,
  },
  approved: {
    label: 'Disetujui',
    tone: 'amber',
    rank: 3,
    canReceive: false,
    canDispatch: true,
  },
  proposed: {
    label: 'Menunggu persetujuan',
    tone: 'neutral',
    rank: 4,
    canReceive: false,
    canDispatch: false,
  },
  received: {
    label: 'Diterima',
    tone: 'green',
    rank: 5,
    canReceive: false,
    canDispatch: false,
  },
  cancelled: {
    label: 'Dibatalkan',
    tone: 'red',
    rank: 6,
    canReceive: false,
    canDispatch: false,
  },
}

export function normalizeTransferStatus(raw: string): TransferStatusKey {
  const key = raw.trim().toLowerCase().replaceAll('-', '_').replaceAll(' ', '_')
  if (key.includes('transit') || key.includes('perjalanan') || key === 'shipped') {
    return 'in_transit'
  }
  if (key.includes('pack') || key.includes('kemas')) return 'packed'
  if (key.includes('pick') || key.includes('siap')) return 'picking'
  if (key.includes('approv') || key.includes('setuju')) return 'approved'
  if (key.includes('propos') || key.includes('pending') || key.includes('draft')) return 'proposed'
  if (key.includes('receiv') || key.includes('terima') || key === 'done') return 'received'
  if (key.includes('cancel') || key.includes('batal') || key.includes('reject')) {
    return 'cancelled'
  }
  throw new Error(`Status transfer tidak dikenal: ${raw}`)
}

export function getTransferTotalUnits(transfer: StockTransfer): number {
  return transfer.items.reduce((sum, item) => sum + (item.quantity || 0), 0)
}

export function getTransferSummary(transfer: StockTransfer): {
  title: string
  meta: string
} {
  if (!transfer.items.length) {
    return { title: '—', meta: '0 unit' }
  }
  const first = transfer.items[0]
  const totalUnits = getTransferTotalUnits(transfer)
  if (transfer.items.length === 1) {
    return { title: first.product, meta: `${totalUnits} unit` }
  }
  return {
    title: `${first.product} +${transfer.items.length - 1} lainnya`,
    meta: `${totalUnits} unit · ${transfer.items.length} SKU`,
  }
}

export function sortTransfers(rows: StockTransfer[]): StockTransfer[] {
  return [...rows].sort((a, b) => {
    const rankDiff =
      TRANSFER_STATUS_META[normalizeTransferStatus(a.status)].rank -
      TRANSFER_STATUS_META[normalizeTransferStatus(b.status)].rank
    if (rankDiff !== 0) return rankDiff
    return b.id.localeCompare(a.id, 'id', { numeric: true })
  })
}