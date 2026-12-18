import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/ui/tabs'
import { EmptyState } from '../../../components/shared/EmptyState'
import type { InventoryItem } from '../../../types/models'
import { getInventoryDetail } from '../api'
import {
  ROP_MARKER_PERCENT,
  STATUS_META,
  getDaysLeft,
  getStockFillPercent,
  normalizeStatus,
} from '../inventory-utils'
import { SalesDailyTab } from './SalesDailyTab'
import { StockMovementsTab } from './StockMovementsTab'

export function InventoryDetailSheet({
  item,
  onClose,
}: {
  item: InventoryItem
  onClose: () => void
}) {
  const productId = item.productId
  const locationId = item.locationId
  const detailQuery = useQuery({
    queryKey: ['inventory-detail', productId, locationId],
    queryFn: () => {
      if (!productId || !locationId) throw new Error('ID produk atau lokasi tidak tersedia.')
      return getInventoryDetail(productId, locationId)
    },
    enabled: Boolean(productId && locationId),
  })
  const displayItem = detailQuery.data?.item ?? item
  const statusKey = normalizeStatus(displayItem.status)
  const meta = STATUS_META[statusKey]
  const fillPercent = getStockFillPercent(displayItem.onHand, displayItem.rop)
  const daysLeft = getDaysLeft(displayItem)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="inv-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        className="inv-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="inventory-detail-title"
      >
        <div className="inv-drawer-head">
          <div>
            <span className="inv-kicker">Detail inventory</span>
            <h2 id="inventory-detail-title">{displayItem.product}</h2>
            <p className="inv-drawer-sub">
              {displayItem.branch} · {displayItem.sku}
            </p>
          </div>
          <button
            type="button"
            className="inv-close-btn"
            onClick={onClose}
            aria-label="Tutup detail"
          >
            <X size={16} />
          </button>
        </div>

        <div className="inv-drawer-status-row">
          <span className={`inv-pill ${meta.className}`}>{meta.label}</span>
          {daysLeft !== null && (
            <span className="inv-drawer-days">Cukup untuk ±{daysLeft} hari</span>
          )}
        </div>

        <div className="inv-drawer-metrics">
          <div>
            <small>Stok saat ini</small>
            <b>{displayItem.onHand} unit</b>
          </div>
          <div>
            <small>Reorder point</small>
            <b>{displayItem.rop} unit</b>
          </div>
          <div>
            <small>Safety stock</small>
            <b>{displayItem.safetyStock} unit</b>
          </div>
          <div>
            <small>Dalam pesanan</small>
            <b>{displayItem.onOrder} unit</b>
          </div>
        </div>

        <div className="inv-drawer-level">
          <div className="inv-level-track">
            {displayItem.onHand > 0 && (
              <span
                className={`inv-level-fill ${meta.className}`}
                style={{ width: `${fillPercent}%` }}
              />
            )}
            <span
              className="inv-level-rop"
              style={{ left: `${ROP_MARKER_PERCENT}%` }}
              title={`Batas ROP: ${displayItem.rop}`}
            />
          </div>
          <small>Garis hitam menandai batas pesan ulang (ROP {displayItem.rop} unit).</small>
        </div>

        <div className="inv-drawer-body">
          <Tabs defaultValue="summary">
            <TabsList className="inv-tabs-list">
              <TabsTrigger value="summary" className="inv-tabs-trigger">
                Ringkasan
              </TabsTrigger>
              <TabsTrigger value="sales" className="inv-tabs-trigger">
                Penjualan
              </TabsTrigger>
              <TabsTrigger value="movements" className="inv-tabs-trigger">
                Pergerakan
              </TabsTrigger>
            </TabsList>

            <TabsContent value="summary">
              {detailQuery.isError && (
                <EmptyState title="Detail stok gagal dimuat" description={detailQuery.error.message} />
              )}
              <div className="inv-formula-card">
                <span className="inv-kicker">Kebutuhan stok</span>
                <b>
                  {displayItem.onHand < displayItem.rop
                    ? `Di bawah ROP (${displayItem.rop - displayItem.onHand} unit kurang)`
                    : `Di atas ROP (+${displayItem.onHand - displayItem.rop} unit)`}
                </b>
                <p>
                  Safety stock <strong>{displayItem.safetyStock} unit</strong> dan pesanan berjalan{' '}
                  <strong>{displayItem.onOrder} unit</strong>. ROP dihitung dari rata-rata permintaan
                  harian × lead time supplier ditambah safety stock.
                </p>
              </div>
            </TabsContent>

            <TabsContent value="sales">
              <SalesDailyTab productId={displayItem.productId} branchId={displayItem.branchId} />
            </TabsContent>

            <TabsContent value="movements">
              <StockMovementsTab productId={displayItem.productId} locationId={displayItem.locationId} />
            </TabsContent>
          </Tabs>
        </div>
      </aside>
    </div>
  )
}