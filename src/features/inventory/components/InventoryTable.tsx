import { ArrowRight } from 'lucide-react'
import type { InventoryItem } from '../../../types/models'
import { STATUS_META, normalizeStatus, sortInventoryRows } from '../inventory-utils'

export function InventoryTable({
  branch,
  search,
  onViewAll,
  items,
}: {
  branch: string
  search: string
  onViewAll: () => void
  items: InventoryItem[]
}) {
  const sourceRows = items

  const keyword = search.trim().toLowerCase()
  const rows = sortInventoryRows(
    sourceRows
      .filter((item) => branch === 'Semua cabang' || item.branch === branch)
      .filter((item) => ['stockout', 'critical'].includes(normalizeStatus(item.status)))
      .filter((item) =>
        !keyword ? true : `${item.product} ${item.branch}`.toLowerCase().includes(keyword),
      ),
  ).slice(0, 5)

  return (
    <section className="inv-widget">
      <div className="inv-widget-head">
        <h2>Perlu tindakan</h2>
        <button type="button" className="inv-widget-link" onClick={onViewAll}>
          Lihat semua <ArrowRight size={13} />
        </button>
      </div>

      <div className="inv-widget-list">
        {rows.length === 0 ? (
          <p className="inv-widget-empty">Semua stok aman untuk cabang yang dipilih.</p>
        ) : (
          rows.map((row) => {
            const meta = STATUS_META[normalizeStatus(row.status)]
            return (
              <button
                type="button"
                className="inv-widget-row"
                key={row.id}
                onClick={onViewAll}
              >
                <span className={`inv-widget-letter ${meta.className}`}>
                  {row.product.slice(0, 1)}
                </span>
                <span className="inv-widget-copy">
                  <b>{row.product}</b>
                  <small>
                    {row.branch} · sisa {row.onHand}, ROP {row.rop}
                  </small>
                </span>
                <span className={`inv-pill ${meta.className}`}>{meta.label}</span>
              </button>
            )
          })
        )}
      </div>
    </section>
  )
}