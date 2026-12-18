import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { ArrowUpRight, Download, MapPin, PackageCheck } from 'lucide-react'
import { toast } from 'sonner'
import { downloadFile } from '../../../lib/desktop'
import { formatDaysUntil, formatRupiah } from '../../../lib/format'
import type { PurchaseOrder } from '../../../types/models'
import { downloadPurchaseOrder, getPurchaseOrder } from '../api'
import { PO_STATUS_META, normalizePoStatus } from '../procurement-utils'
import { PoProgressBar } from './PoProgressBar'
import { PoTimeline } from './PoTimeline'
import { SupplierBadge } from './SupplierBadge'

type InspectorTab = 'items' | 'timeline'

export function PoInspectorPanel({
  order,
  onReceive,
}: {
  order: PurchaseOrder
  onReceive: (target: PurchaseOrder) => void
}) {
  const navigate = useNavigate()
  const [tab, setTab] = useState<InspectorTab>('items')
  const [downloading, setDownloading] = useState(false)

  const query = useQuery({
    queryKey: ['purchase-order', order.id],
    queryFn: () => getPurchaseOrder(order.id),
    enabled: Boolean(order.id),
  })

  const detail = query.data?.data ?? order
  const timeline = query.data?.timeline ?? []
  const items = Array.isArray(detail.items) ? detail.items : []
  const statusKey = normalizePoStatus(detail.status)
  const meta = PO_STATUS_META[statusKey]

  const totalOrdered = items.reduce((sum, item) => sum + item.quantity, 0)
  const totalReceived = items.reduce((sum, item) => sum + item.received, 0)
  const etaText =
    detail.expectedAt && statusKey !== 'received' && statusKey !== 'cancelled'
      ? formatDaysUntil(detail.expectedAt)
      : statusKey === 'received'
        ? 'Tiba lengkap'
        : '—'

  async function handleDownload() {
    setDownloading(true)
    try {
      const file = await downloadPurchaseOrder(detail.id)
      downloadFile(file.filename, file.content, 'text/plain')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'PDF PO gagal diunduh.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <aside className="proc-inspector" aria-label={`Detail ${detail.id}`}>
      {/* Header panel kanan */}
      <div className="proc-insp-head">
        <div className="proc-insp-identity">
          <SupplierBadge name={detail.supplier} size="lg" />
          <div className="proc-insp-titles">
            <div className="proc-insp-id-row">
              <h3>{detail.id}</h3>
              <span className={`proc-pill tone-${meta.tone}`}>{meta.label}</span>
            </div>
            <p className="proc-insp-supplier">{detail.supplier}</p>
            {detail.deliveryLocation && (
              <span className="proc-insp-location">
                <MapPin size={12} /> Tujuan: {detail.deliveryLocation}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Ringkasan angka tanpa kotak menumpuk */}
      <div className="proc-insp-stats">
        <div>
          <small>Total nilai</small>
          <b>{formatRupiah(detail.total)}</b>
        </div>
        <div>
          <small>Diterima</small>
          <b>{totalOrdered > 0 ? `${totalReceived}/${totalOrdered}` : '—'}</b>
        </div>
        <div>
          <small>Estimasi</small>
          <b>{etaText}</b>
        </div>
      </div>

      {/* Stepper 5 tahap terhubung */}
      <div className="proc-insp-stepper">
        <PoProgressBar status={statusKey} variant="labeled" />
      </div>

      {/* Tombol aksi */}
      <div className="proc-insp-actions">
        {meta.canReceive ? (
          <button
            type="button"
            className="proc-btn proc-btn--primary proc-btn--grow"
            onClick={() => onReceive(detail)}
          >
            <PackageCheck size={15} /> Terima barang
          </button>
        ) : (
          <button
            type="button"
            className="proc-btn proc-btn--primary proc-btn--grow"
            onClick={() => navigate(`/procurement/pos/${detail.id}`)}
          >
            Buka detail penuh <ArrowUpRight size={15} />
          </button>
        )}

        <button
          type="button"
          className="proc-btn proc-btn--icon"
          title="Unduh PO"
          aria-label="Unduh PO"
          disabled={downloading}
          onClick={handleDownload}
        >
          <Download size={15} />
        </button>

        {meta.canReceive && (
          <button
            type="button"
            className="proc-btn proc-btn--outline"
            onClick={() => navigate(`/procurement/pos/${detail.id}`)}
          >
            Detail <ArrowUpRight size={14} />
          </button>
        )}
      </div>

      {/* Tab Produk & Timeline */}
      <div className="proc-insp-tabs" role="tablist" aria-label="Detail pesanan">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'items'}
          className={`proc-insp-tab${tab === 'items' ? ' is-active' : ''}`}
          onClick={() => setTab('items')}
        >
          Daftar produk <span>{items.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'timeline'}
          className={`proc-insp-tab${tab === 'timeline' ? ' is-active' : ''}`}
          onClick={() => setTab('timeline')}
        >
          Timeline <span>{timeline.length}</span>
        </button>
      </div>

      <div className="proc-insp-body">
        {query.isLoading && (
          <div className="proc-insp-skeleton">
            <span />
            <span />
            <span />
          </div>
        )}

        {!query.isLoading && tab === 'items' && (
          items.length > 0 ? (
            <ul className="proc-insp-items">
              {items.map((item) => {
                const pct =
                  item.quantity > 0
                    ? Math.min(100, Math.round((item.received / item.quantity) * 100))
                    : 0
                const done = item.quantity > 0 && item.received >= item.quantity
                return (
                  <li key={item.sku} className="proc-insp-item">
                    <div className="proc-insp-item-top">
                      <b>{item.product}</b>
                      <span>
                        {item.received}/{item.quantity} unit
                      </span>
                    </div>
                    <div className="proc-insp-item-sub">
                      <small>{item.sku}</small>
                      <div className="proc-item-track">
                        <span
                          className={`proc-item-fill${done ? ' is-complete' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="proc-insp-empty">Detail SKU belum tersedia untuk PO ini.</p>
          )
        )}

        {!query.isLoading && tab === 'timeline' && (
          <div className="proc-insp-tl">
            <PoTimeline events={timeline} />
          </div>
        )}
      </div>
    </aside>
  )
}