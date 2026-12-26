import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router'
import { ArrowLeft, Download, PackageCheck } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState } from '../../components/shared/EmptyState'
import { TableSkeleton } from '../../components/shared/TableSkeleton'
import { downloadFile } from '../../lib/desktop'
import { formatDaysUntil, formatRupiah } from '../../lib/format'
import { canDo } from '../../lib/permission'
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
import { PO_STATUS_META, normalizePoStatus } from './procurement-utils'
import './procurement.css'

export function PoDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const role = useAuthStore((state) => state.user?.role)
  const canReceivePo = canDo(role, 'po:receive')
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [downloading, setDownloading] = useState(false)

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
  const statusKey = normalizePoStatus(order.status)
  const meta = PO_STATUS_META[statusKey]
  const totalOrdered = order.items.reduce((sum, item) => sum + item.quantity, 0)
  const totalReceived = order.items.reduce((sum, item) => sum + item.received, 0)

  async function handleDownload() {
    setDownloading(true)
    try {
      const file = await downloadPurchaseOrder(id)
      downloadFile(file.filename, file.content, 'text/plain')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'PDF PO gagal diunduh.')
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

      {/* Hero Ringkasan PO */}
      <div className="proc-card proc-detail-hero">
        <div className="proc-detail-top">
          <div>
            <div className="proc-detail-title-row">
              <h1>{order.id}</h1>
              <span className={`proc-pill tone-${meta.tone}`}>{meta.label}</span>
            </div>
            <p className="proc-detail-sub">
              {order.supplier} · Tujuan: {order.deliveryLocation}
              {order.expectedAt && statusKey !== 'received' && statusKey !== 'cancelled'
                ? ` · ${formatDaysUntil(order.expectedAt)}`
                : ''}
            </p>
          </div>

          <div className="proc-detail-value">
            <small>Total nilai PO</small>
            <b>{formatRupiah(order.total)}</b>
          </div>
        </div>

        <PoProgressBar status={statusKey} variant="labeled" />

        <div className="proc-detail-footer">
          <span className="proc-received-summary">
            Diterima <b>{totalReceived}</b> dari <b>{totalOrdered}</b> unit
          </span>

          <div className="proc-detail-actions">
            <button
              type="button"
              className="proc-btn proc-btn--outline"
              disabled={downloading}
              onClick={handleDownload}
            >
              <Download size={14} /> {downloading ? 'Mengunduh…' : 'Unduh PO'}
            </button>

            {meta.canReceive && order.items.length > 0 && canReceivePo && (
              <button
                type="button"
                className="proc-btn proc-btn--primary"
                onClick={() => setReceiptOpen(true)}
              >
                <PackageCheck size={15} /> Catat barang tiba
              </button>
            )}
            {meta.canReceive && order.items.length > 0 && !canReceivePo && (
              <span className="proc-cell-muted">
                Pencatatan barang tiba dilakukan Staf Gudang (warehouse_staff).
              </span>
            )}
            {meta.canReceive && order.items.length === 0 && (
              <span className="proc-cell-muted">
                Detail item belum tersedia untuk pencatatan penerimaan.
              </span>
            )}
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
          </div>
        </div>
      </div>

      {/* Grid Produk & Timeline */}
      <div className="proc-detail-grid">
        <div className="proc-card">
          <div className="proc-card-head proc-card-head--compact">
            <div>
              <h2>Daftar produk</h2>
              <p>{order.items.length} SKU dalam pesanan ini.</p>
            </div>
          </div>

          <div className="proc-table-scroll">
            <table className="proc-items-table">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th>SKU</th>
                  <th className="col-progress">Penerimaan</th>
                  <th className="col-num">Jumlah</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((item) => {
                  const pct =
                    item.quantity > 0
                      ? Math.min(100, Math.round((item.received / item.quantity) * 100))
                      : 0
                  const complete = item.received >= item.quantity && item.quantity > 0
                  return (
                    <tr key={item.sku}>
                      <td className="proc-item-name">{item.product}</td>
                      <td className="proc-item-sku">{item.sku}</td>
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
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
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