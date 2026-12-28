import { useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router'
import { Check, ChevronRight, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState } from '../../../components/shared/EmptyState'
import { TableSkeleton } from '../../../components/shared/TableSkeleton'
import { formatDaysUntil, formatRupiah } from '../../../lib/format'
import { canDo } from '../../../lib/permission'
import { alertRoleRequired } from '../../../lib/role-alert'
import { useAuthStore } from '../../../stores/auth-store'
import type { PurchaseOrder } from '../../../types/models'
import {
  PO_STATUS_META,
  formatLocation,
  formatPoRef,
  formatPoSubtitle,
  getPoItemCount,
  normalizePoStatus,
  type PurchaseOrderWithMeta,
} from '../procurement-utils'
import { PoProgressBar } from './PoProgressBar'

export function PoTable({
  items,
  loading,
  error,
  onReceive,
  canReceive,
  locationMap,
}: {
  items: PurchaseOrder[]
  loading: boolean
  error?: string
  onReceive?: (order: PurchaseOrder) => void
  canReceive?: boolean
  locationMap?: Record<string, string>
}) {
  const navigate = useNavigate()
  const role = useAuthStore((state) => state.user?.role)
  const canReceivePo = canReceive ?? canDo(role, 'po:receive')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  async function handleCopyId(event: MouseEvent<HTMLButtonElement>, item: PurchaseOrder) {
    event.stopPropagation()
    const rawId = item.backendId ?? item.id
    try {
      await navigator.clipboard.writeText(rawId)
      setCopiedId(item.id)
      toast.success(`ID disalin: ${formatPoRef(item.id)}`)
      window.setTimeout(() => {
        setCopiedId((current) => (current === item.id ? null : current))
      }, 1500)
    } catch {
      toast.error('Gagal menyalin ID purchase order.')
    }
  }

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
      <table className={`proc-table${canReceivePo ? ' has-action-btn' : ''}`}>
        <thead>
          <tr>
            <th className="col-order">Pesanan</th>
            <th className="col-loc">Tujuan</th>
            <th className="col-progress">Progres</th>
            <th className="col-num">Total</th>
            <th className="col-status">Status</th>
            <th
              className={canReceivePo ? 'col-action' : 'col-action col-action--icon'}
              aria-label={canReceivePo ? undefined : 'Detail'}
            >
              {canReceivePo ? 'Aksi' : null}
            </th>
          </tr>
        </thead>
        <tbody>
          {(items as PurchaseOrderWithMeta[]).map((item) => {
            const statusKey = normalizePoStatus(item.status)
            const meta = PO_STATUS_META[statusKey]
            const itemCount = getPoItemCount(item)
            const shortRef = formatPoRef(item.id)
            const rawId = item.backendId ?? item.id
            const locationLabel = formatLocation(
              item.deliveryLocation,
              item.deliveryLocationName,
              locationMap,
            )
            const etaLabel =
              item.expectedAt && statusKey !== 'received' && statusKey !== 'cancelled'
                ? formatDaysUntil(item.expectedAt)
                : null
            const orderSub = formatPoSubtitle(item, itemCount)
            const isCopied = copiedId === item.id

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
                <td className="proc-cell-main col-order">
                  <div className="proc-ref-row">
                    <b className="proc-ref-code" title={rawId}>
                      {shortRef}
                    </b>
                    <button
                      type="button"
                      className={`proc-ref-copy${isCopied ? ' is-copied' : ''}`}
                      title={`Salin ID lengkap (${rawId})`}
                      aria-label={`Salin ID ${shortRef}`}
                      onClick={(event) => void handleCopyId(event, item)}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      {isCopied ? (
                        <Check size={12} strokeWidth={2.4} />
                      ) : (
                        <Copy size={12} strokeWidth={2} />
                      )}
                    </button>
                  </div>
                  <small title={orderSub}>{orderSub}</small>
                </td>
                <td className="proc-cell-loc col-loc">
                  <span>{locationLabel}</span>
                  {etaLabel ? <small>{etaLabel}</small> : null}
                </td>
                <td className="col-progress">
                  <PoProgressBar status={statusKey} />
                </td>
                <td className="col-num proc-cell-total">{formatRupiah(item.total)}</td>
                <td className="col-status">
                  <div className="proc-status-stack">
                    <span className={`proc-pill tone-${meta.tone}`}>{meta.label}</span>
                    {meta.canReceive && !canReceivePo ? (
                      <button
                        type="button"
                        className="proc-status-hint is-role-locked"
                        aria-disabled="true"
                        title="Penerimaan barang dari PO dilakukan oleh Staf Gudang."
                        onClick={(event) => {
                          event.stopPropagation()
                          alertRoleRequired(['warehouse_staff'], {
                            action: 'po:receive',
                            message: 'Penerimaan barang PO hanya dapat dilakukan Staf Gudang.',
                          })
                        }}
                      >
                        Menunggu Staf Gudang
                      </button>
                    ) : null}
                  </div>
                </td>
                <td className={canReceivePo ? 'col-action' : 'col-action col-action--icon'}>
                  {meta.canReceive && canReceivePo ? (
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
                      onKeyDown={(event) => event.stopPropagation()}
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