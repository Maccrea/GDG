import type { InventoryItem } from '../../types/models'

export type StockStatusKey = 'stockout' | 'critical' | 'overstock' | 'ok'

export type InventoryItemMeta = InventoryItem & {
  daysOfSupply?: number
  daysLeft?: number
  daysOfCover?: number
  avgDailySales?: number
  averageDaily?: number
  dailySales?: number
}

export const STATUS_ORDER: StockStatusKey[] = [
  'stockout',
  'critical',
  'overstock',
  'ok',
]

export const STATUS_META: Record<
  StockStatusKey,
  { label: string; rank: number; className: string }
> = {
  stockout: { label: 'Habis', rank: 0, className: 'is-stockout' },
  critical: { label: 'Hampir habis', rank: 1, className: 'is-critical' },
  overstock: { label: 'Menumpuk', rank: 2, className: 'is-overstock' },
  ok: { label: 'Aman', rank: 3, className: 'is-ok' },
}

const DEFAULT_AVG_DAILY: Record<string, number> = {
  'mie goreng': 9,
  'kopi sachet': 14,
  'susu uht': 11,
  'teh botol': 10,
  'gula 1 kg': 8,
  'sabun cair': 6,
  'minyak goreng': 7,
}

export const ROP_MARKER_PERCENT = 38

export function normalizeStatus(status: string): StockStatusKey {
  // 'low' (menipis) berada di bawah ROP seperti 'critical', jadi digabung ke bucket kritis.
  if (status === 'low') return 'critical'
  if (status in STATUS_META) return status as StockStatusKey
  return 'ok'
}

export function getDaysLeft(item: InventoryItem): number | null {
  const meta = item as InventoryItemMeta
  if (item.onHand <= 0) return 0

  const direct = meta.daysOfSupply ?? meta.daysLeft ?? meta.daysOfCover
  if (typeof direct === 'number' && Number.isFinite(direct)) {
    return Math.max(0, Math.round(direct))
  }

  const avgFromApi = meta.avgDailySales ?? meta.averageDaily ?? meta.dailySales
  if (typeof avgFromApi === 'number' && avgFromApi > 0) {
    return Math.max(1, Math.round(item.onHand / avgFromApi))
  }

  const key = item.product.trim().toLowerCase()
  const avgFallback = DEFAULT_AVG_DAILY[key]
  if (avgFallback && avgFallback > 0) {
    return Math.max(1, Math.round(item.onHand / avgFallback))
  }

  if (item.rop > item.safetyStock) {
    const inferredDaily = (item.rop - item.safetyStock) / 3
    if (inferredDaily > 0) {
      return Math.max(1, Math.round(item.onHand / inferredDaily))
    }
  }

  return null
}

export function getStockFillPercent(onHand: number, rop: number): number {
  if (onHand <= 0) return 0
  if (rop <= 0) return 100

  if (onHand <= rop) {
    return Math.min(ROP_MARKER_PERCENT, (onHand / rop) * ROP_MARKER_PERCENT)
  }

  const extra = ((onHand - rop) / (rop * 3.5)) * (100 - ROP_MARKER_PERCENT)
  return Math.min(100, ROP_MARKER_PERCENT + extra)
}

export function sortInventoryRows(rows: InventoryItem[]): InventoryItem[] {
  return [...rows].sort((a, b) => {
    const rankDiff =
      STATUS_META[normalizeStatus(a.status)].rank -
      STATUS_META[normalizeStatus(b.status)].rank
    if (rankDiff !== 0) return rankDiff

    const daysA = getDaysLeft(a) ?? Number.MAX_SAFE_INTEGER
    const daysB = getDaysLeft(b) ?? Number.MAX_SAFE_INTEGER
    if (daysA !== daysB) return daysA - daysB

    const productDiff = a.product.localeCompare(b.product, 'id')
    if (productDiff !== 0) return productDiff

    return a.branch.localeCompare(b.branch, 'id')
  })
}