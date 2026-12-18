import { useNavigate } from 'react-router'
import { ChevronRight } from 'lucide-react'
import { EmptyState } from '../../../components/shared/EmptyState'
import { TableSkeleton } from '../../../components/shared/TableSkeleton'
import { formatDaysUntil, formatRupiah } from '../../../lib/format'
import type { PurchaseOrder } from '../../../types/models'
import { PO_STATUS_META, getPoItemCount, normalizePoStatus } from '../procurement-utils'
import { PoProgressBar } from './PoProgressBar'

export function PoTable({
  items,
  loading,
  error,
  onReceive,
}: {
  items: PurchaseOrder[]
  loading: boolean
  error?: string
  onReceive?: (order: PurchaseOrder) => void
}) {
  const navigate = useNavigate()

  if (loading) {
    return (
      <div className="proc-state">
        <TableSkeleton rows={5} />
      </div>
    )
  }

  if (error) {
    return (
      <div className="proc-state">
        <EmptyState title="Purchase order gagal dimuat" description={error} />
      </div>
    )
  }

  if (!items.length) {
    return (
      <div className="proc-state">
        <EmptyState
          title="Belum ada purchase order"
          description="Ubah filter status, kata pencarian, atau pilih cabang lain."
        />
      </div>
    )
  }

  return (
    <div className="proc-table-scroll">
      <table className="proc-table">
        <thead>
          <tr>
            <th>Pesanan</th>
            <th>Lokasi tujuan</th>
            <th className="col-progress">Progres</th>
            <th className="col-num">Total</th>
            <th className="col-status">Status</th>
            <th className="col-action" aria-label="Aksi" />
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const statusKey = normalizePoStatus(item.status)
            const meta = PO_STATUS_META[statusKey]
            const itemCount = getPoItemCount(item)
            const subParts = [item.supplier]
            if (itemCount !== null) subParts.push(`${itemCount} produk`)
            if (item.expectedAt && statusKey !== 'received' && statusKey !== 'cancelled') {
              subParts.push(formatDaysUntil(item.expectedAt))
            }

            return (
              <tr
                key={item.id}
                tabIndex={0}
                onClick={() => navigate(`/procurement/pos/${item.id}`)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    navigate(`/procurement/pos/${item.id}`)
                  }
                }}
              >
                <td className="proc-cell-main">
                  <b>{item.id}</b>
                  <small>{subParts.join(' · ')}</small>
                </td>
                <td className="proc-cell-muted">{item.deliveryLocation}</td>
                <td className="col-progress">
                  <PoProgressBar status={statusKey} />
                </td>
                <td className="col-num proc-cell-total">{formatRupiah(item.total)}</td>
                <td className="col-status">
                  <span className={`proc-pill tone-${meta.tone}`}>{meta.label}</span>
                </td>
                <td className="col-action">
                  {meta.canReceive ? (
                    <button
                      type="button"
                      className="proc-row-btn"
                      onClick={(event) => {
                        event.stopPropagation()
                        if (onReceive) {
                          onReceive(item)
                        } else {
                          navigate(`/procurement/pos/${item.id}`)
                        }
                      }}
                    >
                      Terima barang
                    </button>
                  ) : (
                    <span className="proc-row-arrow" aria-hidden="true">
                      <ChevronRight size={16} />
                    </span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}