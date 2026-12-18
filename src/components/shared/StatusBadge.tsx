import type { StockStatus } from '../../types/enums'

const labels: Record<StockStatus, string> = {
  ok: 'Aman',
  low: 'Hampir habis',
  critical: 'Hampir habis',
  stockout: 'Habis',
  overstock: 'Menumpuk',
}

export function StatusBadge({ status }: { status: StockStatus }) {
  return <span className={`status-tag status-${status}`}><i />{labels[status]}</span>
}