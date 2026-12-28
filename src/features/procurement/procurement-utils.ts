import type { PurchaseOrder } from '../../types/models'

export type PoStatusKey =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'sent'
  | 'confirmed'
  | 'shipped'
  | 'partial'
  | 'received'
  | 'cancelled'

export type StatusTone = 'green' | 'blue' | 'amber' | 'neutral' | 'red'

export const PO_STAGES = [
  'Usulan',
  'Persetujuan',
  'Disetujui',
  'Dikirim ke supplier',
  'Dikonfirmasi',
  'Dalam pengiriman',
  'Diterima',
] as const

export const PO_STAGE_SHORT = [
  'Usulan',
  'Review',
  'Disetujui',
  'Dikirim',
  'Dikonfirmasi',
  'Pengiriman',
  'Diterima',
] as const

export const PO_STATUS_ORDER: PoStatusKey[] = [
  'shipped',
  'partial',
  'confirmed',
  'sent',
  'approved',
  'pending_approval',
  'draft',
  'received',
  'cancelled',
]

export const PO_STATUS_META: Record<
  PoStatusKey,
  {
    label: string
    tone: StatusTone
    doneCount: number
    activeIndex: number
    canReceive: boolean
    rank: number
  }
> = {
  shipped: {
    label: 'Dalam pengiriman',
    tone: 'blue',
    doneCount: 5,
    activeIndex: 5,
    canReceive: true,
    rank: 0,
  },
  partial: {
    label: 'Diterima sebagian',
    tone: 'amber',
    doneCount: 5,
    activeIndex: 5,
    canReceive: true,
    rank: 1,
  },
  confirmed: {
    label: 'Dikonfirmasi',
    tone: 'blue',
    doneCount: 4,
    activeIndex: 4,
    canReceive: false,
    rank: 2,
  },
  sent: {
    label: 'Dikirim ke supplier',
    tone: 'amber',
    doneCount: 3,
    activeIndex: 3,
    canReceive: false,
    rank: 3,
  },
  draft: {
    label: 'Usulan',
    tone: 'neutral',
    doneCount: 0,
    activeIndex: 0,
    canReceive: false,
    rank: 6,
  },
  pending_approval: {
    label: 'Menunggu persetujuan',
    tone: 'amber',
    doneCount: 1,
    activeIndex: 1,
    canReceive: false,
    rank: 5,
  },
  approved: {
    label: 'Disetujui',
    tone: 'green',
    doneCount: 2,
    activeIndex: 2,
    canReceive: false,
    rank: 4,
  },
  received: {
    label: 'Diterima',
    tone: 'green',
    doneCount: 7,
    activeIndex: -1,
    canReceive: false,
    rank: 7,
  },
  cancelled: {
    label: 'Dibatalkan',
    tone: 'red',
    doneCount: 0,
    activeIndex: -1,
    canReceive: false,
    rank: 8,
  },
}

export function normalizePoStatus(raw: string): PoStatusKey {
  const key = raw.trim().toLowerCase().replaceAll('_', ' ').replaceAll('-', ' ')
  if (key.includes('pending') || key.includes('awaiting approval')) return 'pending_approval'
  if (key === 'approved' || key === 'disetujui') return 'approved'
  if (key === 'draft' || key === 'usulan') return 'draft'
  if (key.includes('partial') || key.includes('sebagian')) return 'partial'
  if (key.includes('shipped') || key.includes('transit') || key.includes('pengiriman')) {
    return 'shipped'
  }
  if (key.includes('confirm') || key.includes('konfirmasi')) return 'confirmed'
  if (key.includes('sent') || key.includes('dikirim')) return 'sent'
  if (key.includes('receiv') || key.includes('complet') || key.includes('diterima') || key === 'done') {
    return 'received'
  }
  if (key.includes('cancel') || key.includes('reject') || key.includes('batal') || key.includes('tolak')) {
    return 'cancelled'
  }
  throw new Error(`Status purchase order tidak dikenal: ${raw}`)
}

export function getPrStatusMeta(raw: string): { label: string; tone: StatusTone } {
  const key = raw.trim().toLowerCase().replaceAll('_', ' ')
  if (key.includes('approv') || key.includes('setuju') || key.includes('convert')) {
    return { label: key.includes('convert') ? 'Jadi PO' : 'Disetujui', tone: 'green' }
  }
  if (key.includes('reject') || key.includes('tolak') || key.includes('cancel')) {
    return { label: 'Ditolak', tone: 'red' }
  }
  if (key.includes('pending') || key.includes('review') || key.includes('menunggu')) {
    return { label: 'Menunggu persetujuan', tone: 'amber' }
  }
  if (key === 'open' || key === 'draft') return { label: 'Draft', tone: 'neutral' }
  return { label: raw ? raw.replaceAll('_', ' ') : 'Draft', tone: 'neutral' }
}

export function getPoItemCount(order: PurchaseOrder): number | null {
  if (Array.isArray(order.items) && order.items.length > 0) return order.items.length
  const extra = (order as PurchaseOrder & { itemCount?: number; skuCount?: number })
  const count = extra.itemCount ?? extra.skuCount
  return typeof count === 'number' && Number.isFinite(count) ? count : null
}

export function getRemainingQuantity(order: PurchaseOrder): number | undefined {
  if (!Array.isArray(order.items) || order.items.length === 0) return undefined
  const remaining = order.items.reduce(
    (sum, item) => sum + Math.max(0, item.quantity - item.received),
    0,
  )
  return remaining > 0 ? remaining : undefined
}

export function sortPurchaseOrders(orders: PurchaseOrder[]): PurchaseOrder[] {
  return [...orders].sort((a, b) => {
    const rankDiff =
      PO_STATUS_META[normalizePoStatus(a.status)].rank -
      PO_STATUS_META[normalizePoStatus(b.status)].rank
    if (rankDiff !== 0) return rankDiff
    return b.id.localeCompare(a.id, 'id', { numeric: true })
  })
}

export type PoItemWithPrice = PurchaseOrder['items'][number] & {
  unitPrice?: number
  subtotal?: number
}

export type PurchaseOrderWithMeta = Omit<PurchaseOrder, 'items'> & {
  items: PoItemWithPrice[]
  deliveryLocationName?: string
  createdAt?: string
  requisitionId?: string
}

export const LOCATION_LABELS: Record<string, string> = {
  'loc-wh': 'Gudang Pusat',
  'loc-A-shelf': 'Cabang A - Rak Utama',
  'loc-A-back': 'Cabang A - Backroom',
  'loc-B-shelf': 'Cabang B - Rak Utama',
  'loc-B-back': 'Cabang B - Backroom',
  'loc-C-shelf': 'Cabang C - Rak Utama',
  'loc-C-back': 'Cabang C - Backroom',
  'loc-D-shelf': 'Cabang D - Rak Utama',
  'loc-D-back': 'Cabang D - Backroom',
}

export function buildLocationMap(
  locations?: Array<{ id: string; name: string }>,
): Record<string, string> {
  if (!locations?.length) return {}
  return Object.fromEntries(locations.map((loc) => [loc.id, loc.name]))
}

export function formatPoRef(rawId?: string | null): string {
  if (!rawId) return '—'
  if (/^po-[a-z0-9]+$/i.test(rawId)) return rawId.toUpperCase()
  const compact = rawId.replace(/^po-/i, '').replace(/-/g, '').slice(0, 6).toUpperCase()
  return `PO-${compact}`
}

export function formatLocation(
  rawLocation?: string | null,
  explicitName?: string | null,
  locationMap?: Record<string, string>,
): string {
  if (explicitName) return explicitName
  if (!rawLocation) return '—'
  return locationMap?.[rawLocation] ?? LOCATION_LABELS[rawLocation] ?? rawLocation
}

export function formatPoSubtitle(order: PurchaseOrderWithMeta, itemCount: number | null): string {
  const parts: string[] = [order.supplier]

  if (order.items.length === 1 && order.items[0]?.product) {
    const first = order.items[0]
    parts.push(`${first.product} (${first.quantity} unit)`)
  } else if (order.items.length > 1 && order.items[0]?.product) {
    parts.push(`${order.items[0].product} +${order.items.length - 1} produk`)
  } else if (itemCount !== null) {
    parts.push(`${itemCount} produk`)
  }

  if (order.requisitionId) {
    const prShort = order.requisitionId.replace(/^pr-/i, '').replace(/-/g, '').slice(0, 6).toUpperCase()
    parts.push(`PR-${prShort}`)
  } else if (order.createdAt) {
    const parsed = new Date(order.createdAt)
    if (!Number.isNaN(parsed.getTime())) {
      parts.push(
        new Intl.DateTimeFormat('id-ID', {
          day: '2-digit',
          month: 'short',
          timeZone: 'Asia/Jakarta',
        }).format(parsed),
      )
    }
  }

  return parts.join(' · ')
}

const TIMELINE_STATUS_LABELS: Record<string, string> = {
  draft: 'Draf dibuat',
  pending_approval: 'Menunggu persetujuan',
  approved: 'Disetujui',
  sent: 'Dikirim ke supplier',
  confirmed: 'Dikonfirmasi supplier',
  shipped: 'Dalam pengiriman',
  partially_received: 'Diterima sebagian',
  partial: 'Diterima sebagian',
  goods_receipt: 'Penerimaan barang dicatat',
  received: 'Diterima lengkap',
  cancelled: 'Dibatalkan',
}

export function formatTimelineStatus(status: string): string {
  const key = status.trim().toLowerCase().replace(/\s+/g, '_')
  return TIMELINE_STATUS_LABELS[key] ?? status.replaceAll('_', ' ')
}

export function formatTimelineDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const datePart = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date)
  const timePart = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(date)
  return `${datePart} · ${timePart} WIB`
}

export function formatPrRef(rawId?: string | null): string {
  if (!rawId) return '—'
  const trimmed = rawId.trim()
  if (/^(pr|req)-[a-z0-9-]{1,12}$/i.test(trimmed)) return trimmed.toUpperCase()
  const compact = trimmed.replace(/^(pr|req)-/i, '').replace(/-/g, '').slice(0, 6).toUpperCase()
  return `PR-${compact}`
}