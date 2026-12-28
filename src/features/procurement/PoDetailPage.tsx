import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { ArrowLeft, Check, Copy, Download, Info, Lock, PackageCheck } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState } from '../../components/shared/EmptyState'
import { TableSkeleton } from '../../components/shared/TableSkeleton'
import { downloadFile } from '../../lib/desktop'
import { formatDaysUntil, formatRupiah } from '../../lib/format'
import { canDo } from '../../lib/permission'
import { alertRoleRequired } from '../../lib/role-alert'
import { useAuthStore } from '../../stores/auth-store'
import {
  downloadPurchaseOrder,
  getPurchaseOrder,
  receiveGoods,
  simulateSupplierUpdate,
} from './api'
import { GoodsReceiptDialog } from './components/GoodsReceiptDialog'
import { PoProgressBar } from './components/PoProgressBar'
import { PoTimeline } from './components/PoTimeline'
import {
  PO_STATUS_META,
  formatLocation,
  formatPoRef,
  normalizePoStatus,
  type PoItemWithPrice,
  type PurchaseOrderWithMeta,
} from './procurement-utils'
import './procurement.css'

function inferDownloadMime(filename: string): string {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.pdf')) return 'application/pdf'
  if (lower.endsWith('.csv')) return 'text/csv;charset=utf-8'
  if (lower.endsWith('.html')) return 'text/html;charset=utf-8'
  return 'text/plain;charset=utf-8'
}

export function PoDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const role = useAuthStore((state) => state.user?.role)
  const canReceivePo = canDo(role, 'po:receive')
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [copied, setCopied] = useState(false)

  const query = useQuery({
    queryKey: ['purchase-order', id],
    queryFn: () => getPurchaseOrder(id),
    enabled: Boolean(id),
  })

  const receipt = useMutation({
    mutationFn: (input: Parameters<typeof receiveGoods>[0]) => receiveGoods(input),
    onSuccess: async (result) => {
      toast.success(
        result.discrepancy?.approval_id
          ? 'Penerimaan tersimpan; selisih barang menunggu persetujuan.'
          : 'Penerimaan barang tersimpan.',
      )
      setReceiptOpen(false)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['purchase-order', id] }),
        queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['approvals'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
      ])
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : 'Penerimaan gagal disimpan.'),
  })

  const supplierUpdate = useMutation({
    mutationFn: (status: 'confirmed' | 'shipped') => simulateSupplierUpdate(id, status),
    onSuccess: async () => {
      toast.success('Status dari supplier diperbarui.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['purchase-order', id] }),
        queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
      ])
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : 'Status supplier gagal diperbarui.'),
  })

  if (query.isLoading) {
    return (
      <section className="proc-page">
        <div className="proc-card proc-state">
          <TableSkeleton rows={5} />
        </div>
      </section>
    )
  }

  if (query.isError || !query.data) {
    return (
      <section className="proc-page">
        <div className="proc-card proc-state">
          <EmptyState
            title="Purchase order tidak tersedia"
            description={query.error?.message ?? 'Periksa kembali nomor PO.'}
            action={{ label: 'Kembali ke pengadaan', onClick: () => navigate('/procurement') }}
          />
        </div>
      </section>
    )
  }

  const { data: order, timeline } = query.data
  const detailOrder = order as PurchaseOrderWithMeta
  const lineItems: PoItemWithPrice[] = detailOrder.items
  const hasPricing = lineItems.some(
    (item) => item.unitPrice !== undefined || item.subtotal !== undefined,
  )

  const shortRef = formatPoRef(order.id)
  const rawId = detailOrder.backendId ?? order.id
  const locationLabel = formatLocation(order.deliveryLocation, detailOrder.deliveryLocationName)
  const statusKey = normalizePoStatus(order.status)
  const meta = PO_STATUS_META[statusKey]
  const totalOrdered = lineItems.reduce((sum, item) => sum + item.quantity, 0)
  const totalReceived = lineItems.reduce((sum, item) => sum + item.received, 0)
  const overallPct =
    totalOrdered > 0 ? Math.min(100, Math.round((totalReceived / totalOrdered) * 100)) : 0

  const subtitleParts = [
    order.supplier,
    `Tujuan: ${locationLabel}`,
    order.expectedAt && statusKey !== 'received' && statusKey !== 'cancelled'
      ? formatDaysUntil(order.expectedAt)
      : null,
  ].filter(Boolean)

  async function handleCopyId() {
    try {
      await navigator.clipboard.writeText(rawId)
      setCopied(true)
      toast.success(`ID disalin: ${shortRef}`)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error('Gagal menyalin ID purchase order.')
    }
  }

  async function handleDownload() {
    setDownloading(true)
    try {
      const file = await downloadPurchaseOrder(id)
      downloadFile(file.filename, file.content, inferDownloadMime(file.filename))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Dokumen PO gagal diunduh.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <section className="proc-page">
      <button
        type="button"
        className="proc-back-btn"
        onClick={() => navigate('/procurement')}
      >
        <ArrowLeft size={15} /> Kembali ke Pengadaan
      </button>

      <div className="proc-card proc-detail-hero">
        <div className="proc-detail-top">
          <div>
            <div className="proc-detail-title-row">
              <h1 title={rawId}>{shortRef}</h1>
              <button
                type="button"
                className={`proc-detail-copy${copied ? ' is-copied' : ''}`}
                title={`Salin ID lengkap (${rawId})`}
                aria-label={`Salin ID ${shortRef}`}
                onClick={() => void handleCopyId()}
              >
                {copied ? <Check size={14} strokeWidth={2.4} /> : <Copy size={14} strokeWidth={2} />}
              </button>
              <span className={`proc-pill tone-${meta.tone}`}>{meta.label}</span>
            </div>
            <p className="proc-detail-sub">{subtitleParts.join(' · ')}</p>
          </div>

          <div className="proc-detail-value">
            <small>Total nilai PO</small>
            <b>{formatRupiah(order.total)}</b>
          </div>
        </div>

        <PoProgressBar status={statusKey} variant="labeled" />

        <div className="proc-detail-footer">
          <div className="proc-detail-summary">
            <span className="proc-received-summary">
              Diterima <b>{totalReceived}</b> dari <b>{totalOrdered}</b> unit
              {totalOrdered > 0 ? <span className="proc-received-pct"> · {overallPct}%</span> : null}
            </span>

            {meta.canReceive && lineItems.length > 0 && !canReceivePo && (
              <button
                type="button"
                className="proc-role-note is-role-locked"
                aria-disabled="true"
                title="Penerimaan barang PO hanya dapat dilakukan Staf Gudang."
                onClick={() =>
                  alertRoleRequired(['warehouse_staff'], {
                    action: 'po:receive',
                    message: 'Penerimaan barang PO hanya dapat dilakukan Staf Gudang.',
                  })
                }
              >
                <Lock size={12} aria-hidden="true" />
                Penerimaan barang dilakukan oleh Staf Gudang.
              </button>
            )}
            {meta.canReceive && lineItems.length === 0 && (
              <span className="proc-role-note">
                <Info size={12} aria-hidden="true" />
                Detail item belum tersedia untuk pencatatan penerimaan.
              </span>
            )}
          </div>

          <div className="proc-detail-actions">
            <button
              type="button"
              className="proc-btn proc-btn--outline"
              disabled={downloading}
              onClick={handleDownload}
            >
              <Download size={14} /> {downloading ? 'Mengunduh…' : 'Unduh PO'}
            </button>

            {import.meta.env.VITE_USE_MOCK === 'true' && statusKey === 'sent' && (
              <button
                type="button"
                className="proc-btn proc-btn--outline"
                disabled={supplierUpdate.isPending}
                onClick={() => supplierUpdate.mutate('confirmed')}
              >
                {supplierUpdate.isPending ? 'Memperbarui…' : 'Simulasikan supplier konfirmasi'}
              </button>
            )}
            {import.meta.env.VITE_USE_MOCK === 'true' && statusKey === 'confirmed' && (
              <button
                type="button"
                className="proc-btn proc-btn--outline"
                disabled={supplierUpdate.isPending}
                onClick={() => supplierUpdate.mutate('shipped')}
              >
                {supplierUpdate.isPending ? 'Memperbarui…' : 'Simulasikan barang dikirim'}
              </button>
            )}

            {meta.canReceive && lineItems.length > 0 && canReceivePo && (
              <button
                type="button"
                className="proc-btn proc-btn--primary"
                onClick={() => setReceiptOpen(true)}
              >
                <PackageCheck size={15} /> Catat barang tiba
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="proc-detail-grid">
        <div className="proc-card">
          <div className="proc-card-head proc-card-head--compact">
            <div>
              <h2>Daftar produk</h2>
              <p>{lineItems.length} SKU dalam pesanan ini.</p>
            </div>
          </div>

          {lineItems.length === 0 ? (
            <div className="proc-timeline-wrap">
              <p className="proc-timeline-empty">Belum ada daftar produk pada pesanan ini.</p>
            </div>
          ) : (
            <div className="proc-table-scroll">
              <table className={`proc-items-table${hasPricing ? ' has-pricing' : ''}`}>
                <thead>
                  <tr>
                    <th className="col-product">Produk</th>
                    <th className="col-sku">SKU</th>
                    <th className="col-progress">Penerimaan</th>
                    <th className="col-num">Jumlah</th>
                    {hasPricing && (
                      <>
                        <th className="col-price">Harga</th>
                        <th className="col-price">Subtotal</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map((item) => {
                    const pct =
                      item.quantity > 0
                        ? Math.min(100, Math.round((item.received / item.quantity) * 100))
                        : 0
                    const complete = item.received >= item.quantity && item.quantity > 0
                    const lineSubtotal =
                      item.subtotal ??
                      (item.unitPrice !== undefined ? item.unitPrice * item.quantity : undefined)

                    return (
                      <tr key={item.sku}>
                        <td className="proc-item-name col-product">{item.product}</td>
                        <td className="proc-item-sku col-sku">{item.sku}</td>
                        <td className="col-progress">
                          <div className="proc-item-bar-wrap">
                            <div className="proc-item-track">
                              <span
                                className={`proc-item-fill${complete ? ' is-complete' : ''}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span>
                              {item.received}/{item.quantity}
                            </span>
                          </div>
                        </td>
                        <td className="col-num">{item.quantity}</td>
                        {hasPricing && (
                          <>
                            <td className="col-price proc-item-price">
                              {item.unitPrice !== undefined ? formatRupiah(item.unitPrice) : '—'}
                            </td>
                            <td className="col-price">
                              {lineSubtotal !== undefined ? formatRupiah(lineSubtotal) : '—'}
                            </td>
                          </>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
                {hasPricing && (
                  <tfoot>
                    <tr>
                      <td colSpan={5} className="proc-items-foot-label">
                        Total nilai PO
                      </td>
                      <td className="col-price proc-items-foot-value">
                        {formatRupiah(order.total)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </div>

        <div className="proc-card">
          <div className="proc-card-head proc-card-head--compact">
            <div>
              <h2>Timeline PO</h2>
              <p>Riwayat pembaruan status dari supplier.</p>
            </div>
          </div>
          <div className="proc-timeline-wrap">
            <PoTimeline events={timeline} />
          </div>
        </div>
      </div>

      <GoodsReceiptDialog
        open={receiptOpen}
        onOpenChange={setReceiptOpen}
        orderId={order.id}
        supplier={order.supplier}
        pending={receipt.isPending}
        onSubmit={(items, notes) =>
          receipt.mutate({ purchaseOrderId: id, items, notes })
        }
      />
    </section>
  )
}