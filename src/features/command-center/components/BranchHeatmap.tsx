import type { StockStatus } from '../../../types/enums'
import type { InventoryItem, DashboardSummary } from '../../../types/models'
import { KpiSummaryRow } from './KpiSummaryRow'

const labels: Record<StockStatus, string> = {
  ok: 'Sehat', low: 'Rendah', critical: 'Kritis', stockout: 'Habis', overstock: 'Berlebih',
}
const statusOrder: StockStatus[] = ['ok', 'low', 'critical', 'stockout', 'overstock']

export function BranchHeatmap({
  branch, onViewInventory, items = [], summary,
}: {
  branch: string
  onViewInventory: () => void
  items?: InventoryItem[]
  summary?: DashboardSummary
}) {
  const categories = ['Mie', 'Kopi', 'Susu', 'Teh', 'Gula', 'Sabun', 'Minyak']
  const branches = Array.from(new Set(items.map((item) => item.branch)))
  const visibleBranches = branch === 'Semua cabang' ? branches : [branch]
  return (
    <section className="panel heatmap-panel">
      <div className="panel-header">
        <div><span className="section-kicker">MULTI-LOCATION</span><h2>Peta stok cabang</h2></div>
        <button className="text-button" onClick={onViewInventory}>Semua stok <span>→</span></button>
      </div>
      <p className="panel-subtitle">Kondisi stok per cabang dan kategori produk</p>
      <KpiSummaryRow summary={summary} />
      <div className="heatmap-scroll">
        <div className="heatmap">
          <span className="heatmap-corner">CABANG / SKU</span>
          {categories.map((product) => <span className="heatmap-label" key={product}>{product}</span>)}
          {visibleBranches.map((name, rowIndex) => (
            <div className="heatmap-row" key={name}>
              <span className="branch-label"><i>{String.fromCharCode(65 + rowIndex)}</i>{name.replace('Cabang ', '')}</span>
              {categories.map((product, columnIndex) => {
                const match = items.find((item) => item.branch === name && item.product.toLowerCase().startsWith(product.toLowerCase()))
                if (!match) return <span className="heat-cell is-empty" key={`${name}-${columnIndex}`}>—</span>
                const quantity = match.onHand
                const status: StockStatus = match.status
                return <button className={`heat-cell cell-${status}`} key={`${name}-${columnIndex}`} title={`${name} · ${product}: ${quantity} unit · ${labels[status]}`} onClick={onViewInventory}>{quantity}</button>
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="heatmap-footer">
        <div className="legend">{statusOrder.map((status) => <span key={status}><i className={`cell-${status}`} />{labels[status]}</span>)}</div>
        <span className="heatmap-hint">Pilih sel untuk detail</span>
      </div>
    </section>
  )
}