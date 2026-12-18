import type { StockTransfer } from '../../types/models'

export type TransferStatusKey =
  | 'in_transit'
  | 'approved'
  | 'draft'
  | 'received'
  | 'cancelled'

export type TransferTone = 'blue' | 'amber' | 'neutral' | 'green' | 'red'

export const TRANSFER_STATUS_ORDER: TransferStatusKey[] = [
  'in_transit',
  'approved',
  'draft',
  'received',
  'cancelled',
]

export const TRANSFER_STATUS_META: Record<
  TransferStatusKey,
  { label: string; tone: TransferTone; rank: number; canReceive: boolean }
> = {
  in_transit: {
    label: 'Dalam perjalanan',
    tone: 'blue',
    rank: 0,
    canReceive: true,
  },
  approved: {
    label: 'Disetujui',
    tone: 'amber',
    rank: 1,
    canReceive: false,
  },
  draft: {
    label: 'Draft',
    tone: 'neutral',
    rank: 2,
    canReceive: false,
  },
  received: {
    label: 'Diterima',
    tone: 'green',
    rank: 3,
    canReceive: false,
  },
  cancelled: {
    label: 'Dibatalkan',
    tone: 'red',
    rank: 4,
    canReceive: false,
  },
}

export function normalizeTransferStatus(raw: string): TransferStatusKey {
  const key = raw.trim().toLowerCase().replaceAll('-', '_').replaceAll(' ', '_')
  if (key.includes('transit') || key.includes('perjalanan') || key === 'shipped') {
    return 'in_transit'
  }
  if (key.includes('approv') || key.includes('setuju')) return 'approved'
  if (key.includes('receiv') || key.includes('terima') || key === 'done') return 'received'
  if (key.includes('cancel') || key.includes('batal') || key.includes('reject')) {
    return 'cancelled'
  }
  return 'draft'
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