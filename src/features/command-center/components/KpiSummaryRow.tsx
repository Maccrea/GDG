import type { DashboardSummary } from '../../../types/models'

export function KpiSummaryRow({ summary }: { summary?: DashboardSummary }) {
  const counts = [
    { label: 'habis', value: summary?.stockout ?? 0, tone: 'stockout' },
    { label: 'menipis', value: summary?.low ?? 0, tone: 'low' },
    { label: 'berlebih', value: summary?.overstock ?? 0, tone: 'overstock' },
    { label: 'persetujuan', value: summary?.pendingApprovals ?? 0, tone: 'approval' },
    { label: 'PO terbuka', value: summary?.openPurchaseOrders ?? 0, tone: 'purchase' },
  ]

  return (
    <div className="stock-counts">
      {counts.map((item) => (
        <span className={`stock-count ${item.tone}`} key={item.label}>
          <b>{item.value}</b> {item.label}
        </span>
      ))}
    </div>
  )
}