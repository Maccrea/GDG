import { EmptyState } from '../../../components/shared/EmptyState'
import { TableSkeleton } from '../../../components/shared/TableSkeleton'
import { formatRupiah, formatWibDate } from '../../../lib/format'
import type { PurchaseRequisition } from '../../../types/models'
import { getPrStatusMeta } from '../procurement-utils'

export function PrTable({
  items,
  loading,
  error,
}: {
  items: PurchaseRequisition[]
  loading: boolean
  error?: string
}) {
  if (loading) {
    return (
      <div className="proc-state">
        <TableSkeleton rows={4} />
      </div>
    )
  }

  if (error) {
    return (
      <div className="proc-state">
        <EmptyState title="Purchase requisition gagal dimuat" description={error} />
      </div>
    )
  }

  if (!items.length) {
    return (
      <div className="proc-state">
        <EmptyState
          title="Belum ada purchase requisition"
          description="Draft rekomendasi dari agen akan muncul di sini."
        />
      </div>
    )
  }

  return (
    <div className="proc-table-scroll">
      <table className="proc-table proc-table--static">
        <thead>
          <tr>
            <th>Referensi</th>
            <th>Supplier</th>
            <th>Tanggal</th>
            <th className="col-num">Nilai</th>
            <th className="col-status">Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const meta = getPrStatusMeta(item.status)
            return (
              <tr key={item.id}>
                <td className="proc-cell-main">
                  <b>{item.id}</b>
                  {(item.reason || item.itemCount !== undefined) && (
                    <small>
                      {[item.reason, item.itemCount !== undefined ? `${item.itemCount} produk` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </td>
                <td className="proc-cell-muted">{item.supplier || 'Belum ditentukan'}</td>
                <td className="proc-cell-muted">{formatWibDate(item.createdAt)}</td>
                <td className="col-num proc-cell-total">
                  {item.total === undefined ? '—' : formatRupiah(item.total)}
                </td>
                <td className="col-status">
                  <span className={`proc-pill tone-${meta.tone}`}>{meta.label}</span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}