import { useMemo, useState } from 'react'
import { ArrowRight, MapPin, Plus, X } from 'lucide-react'
import type { StockStatus } from '../../../types/enums'
import type { InventoryItem } from '../../../types/models'

const STATUS_ORDER: StockStatus[] = ['ok', 'low', 'critical', 'stockout', 'overstock']
const STATUS_LABEL: Record<StockStatus, string> = {
  ok: 'Aman',
  low: 'Menipis',
  critical: 'Kritis',
  stockout: 'Habis',
  overstock: 'Berlebih',
}
const STATUS_ACTION: Record<StockStatus, string> = {
  ok: 'stok aman, lanjut pantau',
  low: 'siapkan transfer atau pemesanan ulang',
  critical: 'butuh transfer atau PO segera',
  stockout: 'stok habis, segera isi',
  overstock: 'pertimbangkan redistribusi',
}
const PRIORITY: Record<StockStatus, number> = { stockout: 0, critical: 1, low: 2, ok: 3, overstock: 4 }
const ATTENTION: StockStatus[] = ['stockout', 'critical', 'low']
const WAREHOUSE_NAME = 'Gudang Pusat'

const isKnownStatus = (status: string): status is StockStatus => STATUS_ORDER.includes(status as StockStatus)
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)

type BranchSummary = {
  name: string
  total: number
  counts: Record<StockStatus, number>
  attention: number
  health: number
}
type CellLocation = { key: string; label: string; qty: number; status: StockStatus }
type CellView = {
  key: string
  branch: string
  product: string
  sku?: string
  qty: number
  onOrder: number
  rop: number
  status: StockStatus
  daysLeft?: number
  gap: number
  locations: CellLocation[]
}

function emptyCounts(): Record<StockStatus, number> {
  return { ok: 0, low: 0, critical: 0, stockout: 0, overstock: 0 }
}

function buildSummaries(
  items: InventoryItem[],
  rank: Record<string, number>,
  healthByName: Record<string, number>,
): BranchSummary[] {
  const map = new Map<string, BranchSummary>()
  for (const item of items) {
    if (!isKnownStatus(item.status)) continue
    const row = map.get(item.branch) ?? {
      name: item.branch,
      total: 0,
      counts: emptyCounts(),
      attention: 0,
      health: 0,
    }
    row.total += 1
    row.counts[item.status] += 1
    if (ATTENTION.includes(item.status)) row.attention += 1
    map.set(item.branch, row)
  }
  return Array.from(map.values())
    .map((row) => ({
      ...row,
      health:
        healthByName[row.name] ??
        Math.round(
          (row.counts.ok * 100 + row.counts.overstock * 85 + row.counts.low * 60 + row.counts.critical * 25) /
            Math.max(1, row.total),
        ),
    }))
    .sort((a, b) => (rank[a.name] ?? 99) - (rank[b.name] ?? 99))
}

function buildProducts(scope: InventoryItem[]) {
  const byProduct = new Map<string, { sku?: string; attentionCells: number; worst: number }>()
  for (const item of scope) {
    if (!isKnownStatus(item.status) || item.branch === WAREHOUSE_NAME) continue
    const row = byProduct.get(item.product) ?? { sku: item.sku, attentionCells: 0, worst: PRIORITY.ok }
    if (ATTENTION.includes(item.status)) row.attentionCells += 1
    row.worst = Math.min(row.worst, PRIORITY[item.status])
    if (!row.sku && item.sku) row.sku = item.sku
    byProduct.set(item.product, row)
  }
  return Array.from(byProduct.entries())
    .sort(
      ([nameA, a], [nameB, b]) =>
        b.attentionCells - a.attentionCells || a.worst - b.worst || nameA.localeCompare(nameB),
    )
    .slice(0, 6)
    .map(([product, meta]) => ({ product, sku: meta.sku }))
}

function locationLabel(item: InventoryItem) {
  if (item.locationId?.endsWith('-back')) return 'Backroom'
  if (item.locationId?.endsWith('-shelf')) return 'Rak utama'
  return item.locationId === 'loc-wh' ? 'Gudang pusat' : item.branch
}

function buildCells(items: InventoryItem[], branches: string[], products: string[]): Map<string, CellView> {
  const productSet = new Set(products)
  const dailyByKey = new Map<string, number>()
  const map = new Map<string, CellView>()
  for (const item of items) {
    if (!branches.includes(item.branch) || !productSet.has(item.product) || !isKnownStatus(item.status)) continue
    const key = `${item.branch}::${item.product}`
    const cell = map.get(key) ?? {
      key,
      branch: item.branch,
      product: item.product,
      sku: item.sku,
      qty: 0,
      onOrder: 0,
      rop: 0,
      status: 'ok' as StockStatus,
      gap: 0,
      locations: [],
    }
    cell.qty += item.onHand
    cell.onOrder += item.onOrder
    if (item.rop > cell.rop) cell.rop = item.rop
    cell.locations.push({ key: item.id, label: locationLabel(item), qty: item.onHand, status: item.status })
    if (item.daysToStockout !== undefined && item.daysToStockout > 0 && item.onHand > 0) {
      dailyByKey.set(key, (dailyByKey.get(key) ?? 0) + item.onHand / item.daysToStockout)
    }
    map.set(key, cell)
  }
  for (const cell of map.values()) {
    const rate = dailyByKey.get(cell.key)
    cell.status = aggregateStatus(cell.locations)
    cell.gap = cell.rop > 0 ? cell.rop - cell.qty : 0
    cell.daysLeft = rate ? Math.max(0, Math.round(cell.qty / rate)) : undefined
    cell.locations.sort((a, b) => PRIORITY[a.status] - PRIORITY[b.status] || b.qty - a.qty)
  }
  return map
}

function aggregateStatus(locations: CellLocation[]): StockStatus {
  return locations.reduce<StockStatus>(
    (acc, loc) => (PRIORITY[loc.status] < PRIORITY[acc] ? loc.status : acc),
    locations[0]?.status ?? 'ok',
  )
}

function describeStock(cell: CellView) {
  const qty = cell.qty.toLocaleString('id-ID')
  if (cell.status === 'overstock' && cell.rop > 0) {
    return `${cell.product} di ${cell.branch}: ${qty} unit, berlebih ${(cell.qty - cell.rop).toLocaleString('id-ID')} di atas ROP (${cell.rop}) · pertimbangkan redistribusi ke cabang yang kekurangan.`
  }
  if (cell.status === 'ok') {
    const days = cell.daysLeft !== undefined ? `, cukup ±${cell.daysLeft} hari` : ''
    return `${cell.product} di ${cell.branch}: ${qty} unit${cell.rop ? ` (ROP ${cell.rop})` : ''}, stok aman${days}.`
  }
  const deficit =
    cell.rop > 0
      ? `kurang ${Math.max(cell.gap, 0).toLocaleString('id-ID')} unit untuk mencapai ROP ${cell.rop}`
      : 'mengikuti status terburuk lokasi'
  const onOrder = cell.onOrder > 0 ? ` · sedang dipesan ${cell.onOrder.toLocaleString('id-ID')}` : ''
  return `${cell.product} di ${cell.branch}: ${qty} unit, ${deficit}${onOrder} · ${STATUS_ACTION[cell.status]}.`
}

function BranchHeatmapSkeleton() {
  return (
    <div className="cc-heatmap-skeleton" aria-busy="true" aria-label="Memuat peta stok cabang">
      <div className="cc-card-head cc-heatmap-head">
        <div>
          <h2>Peta stok cabang</h2>
          <p>Menyusun ringkasan cabang…</p>
        </div>
        <span className="cc-skel-pill" aria-hidden="true" />
      </div>

      <div className="cc-branch-grid">
        {Array.from({ length: 4 }).map((_, i) => (
          <div className="cc-branch-card is-loading" key={i}>
            <span className="cc-skel-line" style={{ width: '62%', height: 14 }} />
            <span className="cc-skel-line" style={{ width: '100%', height: 8, borderRadius: 999 }} />
            <span className="cc-skel-line" style={{ width: '80%', height: 12 }} />
          </div>
        ))}
      </div>

      <div className="cc-heatmap-scroll">
        <div className="cc-skel-matrix">
          {Array.from({ length: 4 }).map((_, r) => (
            <div className="cc-skel-matrix-row" key={r}>
              <span className="cc-skel-line" style={{ height: 36 }} />
              {Array.from({ length: 6 }).map((__, c) => (
                <span className="cc-skel-tile" key={c} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function BranchHeatmap({
  branch,
  items = [],
  branchOrder = [],
  branchHealth = [],
  loading = false,
  onViewInventory,
}: {
  branch: string
  items?: InventoryItem[]
  branchOrder?: string[]
  branchHealth?: Array<{ name: string; health: number }>
  loading?: boolean
  onViewInventory: (status?: StockStatus | 'all', product?: string) => void
}) {
  return (
    <BranchHeatmapView
      key={branch}
      branch={branch}
      items={items}
      branchOrder={branchOrder}
      branchHealth={branchHealth}
      loading={loading}
      onViewInventory={onViewInventory}
    />
  )
}

function BranchHeatmapView({
  branch,
  items,
  branchOrder,
  branchHealth,
  loading,
  onViewInventory,
}: {
  branch: string
  items: InventoryItem[]
  branchOrder: string[]
  branchHealth: Array<{ name: string; health: number }>
  loading: boolean
  onViewInventory: (status?: StockStatus | 'all', product?: string) => void
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [extraProducts, setExtraProducts] = useState<string[]>([])

  const rank = useMemo(() => {
    const out: Record<string, number> = {}
    branchOrder.forEach((name, index) => {
      out[name] = index
    })
    return out
  }, [branchOrder])
  const healthByName = useMemo(() => {
    const out: Record<string, number> = {}
    branchHealth.forEach((row) => {
      out[row.name] = row.health
    })
    return out
  }, [branchHealth])
  const summaries = useMemo(() => buildSummaries(items, rank, healthByName), [items, rank, healthByName])
  const scopedBranches = useMemo(
    () =>
      branch === 'Semua cabang'
        ? summaries.map((row) => row.name)
        : summaries.filter((row) => row.name === branch).map((row) => row.name),
    [summaries, branch],
  )
  const matrixBranches = useMemo(() => scopedBranches.filter((name) => name !== WAREHOUSE_NAME), [scopedBranches])
  const scopeItems = useMemo(() => items.filter((item) => matrixBranches.includes(item.branch)), [items, matrixBranches])
  const topProducts = useMemo(() => buildProducts(scopeItems), [scopeItems])
  const allProducts = useMemo(() => Array.from(new Set(scopeItems.map((item) => item.product))), [scopeItems])
  const productNames = useMemo(() => {
    const listed = topProducts.map((entry) => entry.product)
    if (extraProducts.length === 0) return listed
    const rest = allProducts.filter((name) => !listed.includes(name)).sort((a, b) => a.localeCompare(b))
    return [...listed, ...extraProducts.filter((name) => rest.includes(name))]
  }, [topProducts, extraProducts, allProducts])

  const cells = useMemo(() => buildCells(scopeItems, matrixBranches, productNames), [scopeItems, matrixBranches, productNames])
  const summaryRows = useMemo(
    () =>
      scopedBranches
        .map((name) => summaries.find((row) => row.name === name))
        .filter((row): row is BranchSummary => Boolean(row)),
    [scopedBranches, summaries],
  )
  const tracked = scopedBranches.reduce(
    (acc, name) => acc + (summaries.find((row) => row.name === name)?.total ?? 0),
    0,
  )
  const attention = scopedBranches.reduce(
    (acc, name) => acc + (summaries.find((row) => row.name === name)?.attention ?? 0),
    0,
  )

  const selected = selectedKey ? cells.get(selectedKey) ?? null : null

  if (loading) {
    return <BranchHeatmapSkeleton />
  }

  const toggleExtra = () => {
    if (extraProducts.length > 0) {
      setExtraProducts([])
      return
    }
    const remaining = allProducts.filter((name) => !productNames.includes(name)).sort((a, b) => a.localeCompare(b))
    setExtraProducts(remaining.slice(0, 5))
  }
  const remainingCount = allProducts.filter((name) => !topProducts.some((entry) => entry.product === name)).length
  const expanded = extraProducts.length > 0

  return (
    <>
      <div className="cc-card-head cc-heatmap-head">
        <div>
          <h2>Peta stok cabang</h2>
          <p>Klik angka untuk rincian.</p>
        </div>
        <button type="button" className="cc-btn cc-btn-ghost" onClick={() => onViewInventory('all')}>
          Semua stok <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>

      {summaryRows.length > 1 && (
        <div className="cc-kpi-row">
          <div className="cc-kpi">
            <span>Lokasi dipantau</span>
            <b>{summaryRows.length}</b>
            <small>{tracked} posisi stok dianalisa</small>
          </div>
          <div className="cc-kpi tone-stockout">
            <span>Perlu ditindak</span>
            <b>{attention}</b>
            <small>{pct(attention, tracked)}% dari posisi dianalisa</small>
          </div>
          <div className="cc-kpi tone-ok">
            <span>Stok aman</span>
            <b>{Math.max(tracked - attention, 0)}</b>
            <small>{pct(Math.max(tracked - attention, 0), tracked)}% kondisi sehat</small>
          </div>
        </div>
      )}

      <div className="cc-branch-grid">
        {summaryRows.map((row) => (
          <div className="cc-branch-card" key={row.name}>
            <div className="cc-branch-card-head">
              <span className="cc-branch-name">
                <MapPin size={13} aria-hidden="true" />
                {row.name}
              </span>
              <b title="Skor kesehatan stok (0–100)">
                {row.health}
                <small>/100</small>
              </b>
            </div>
            <div className="cc-branch-bar" aria-hidden="true">
              {STATUS_ORDER.filter((status) => row.counts[status] > 0).map((status) => (
                <i key={status} className={`tone-${status}`} style={{ flexGrow: row.counts[status] }} />
              ))}
            </div>
            <small className="cc-branch-meta">
              {row.counts.stockout} habis · {row.counts.critical} kritis · {row.counts.low} menipis
            </small>
          </div>
        ))}
      </div>

      <div className="cc-heatmap-toolbar">
        <div className="cc-heatmap-legend" aria-label="Arti warna status">
          {STATUS_ORDER.map((status) => (
            <span key={status}>
              <i className={`tone-${status}`} aria-hidden="true" />
              {STATUS_LABEL[status]}
            </span>
          ))}
        </div>
      </div>

      <div className="cc-heatmap-scroll">
        <table className="cc-matrix">
          <colgroup>
            <col className="cc-col-branch" />
            {productNames.map((name) => (
              <col className="cc-col-product" key={name} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Lokasi</th>
              {productNames.map((name) => {
                const sku = cells.get(`${matrixBranches[0]}::${name}`)?.sku
                return (
                  <th scope="col" key={name} title={sku ? `${name} · ${sku}` : name}>
                    <span>{name}</span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {matrixBranches.map((bName) => (
              <tr key={bName}>
                <th scope="row">
                  <b>{bName}</b>
                  <small>{summaryRows.find((row) => row.name === bName)?.attention ?? 0} perlu ditindak</small>
                </th>
                {productNames.map((product) => {
                  const cell = cells.get(`${bName}::${product}`)
                  if (!cell) {
                    return (
                      <td key={`${bName}-${product}`} className="cc-matrix-empty">
                        —
                      </td>
                    )
                  }
                  return (
                    <td key={cell.key}>
                      <button
                        type="button"
                        className={`cc-tile tone-${cell.status} ${selectedKey === cell.key ? 'is-selected' : ''}`}
                        onClick={() => setSelectedKey((prev) => (prev === cell.key ? null : cell.key))}
                        aria-label={`${product} di ${bName}: ${cell.qty} unit, ${STATUS_LABEL[cell.status]}`}
                        aria-pressed={selectedKey === cell.key}
                      >
                        {cell.qty.toLocaleString('id-ID')}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="cc-heatmap-foot">
        {selected ? (
          <div className="cc-cell-detail" role="region" aria-label="Rincian sel terpilih">
            <div className="cc-cell-detail-head">
              <div>
                <span className="cc-chip tone-ok">{selected.sku || 'SKU'}</span>
                <b>
                  {selected.product} · {selected.branch}
                </b>
                <small>
                  {selected.qty.toLocaleString('id-ID')} unit total di {selected.locations.length} lokasi
                </small>
              </div>
              <span className={`cc-chip tone-${selected.status}`}>{STATUS_LABEL[selected.status]}</span>
              <button type="button" className="cc-icon-close" onClick={() => setSelectedKey(null)} aria-label="Tutup rincian">
                <X size={15} />
              </button>
            </div>
            <dl className="cc-cell-stats">
              <div>
                <dt>Total stok</dt>
                <dd>{selected.qty.toLocaleString('id-ID')} unit</dd>
              </div>
              <div>
                <dt>ROP</dt>
                <dd>{selected.rop > 0 ? `${selected.rop.toLocaleString('id-ID')} unit` : '—'}</dd>
              </div>
              <div>
                <dt>{selected.gap > 0 ? 'Selisih ke ROP' : 'Margin di atas ROP'}</dt>
                <dd className={selected.gap > 0 ? 'is-negative' : 'is-positive'}>
                  {selected.rop > 0
                    ? `${selected.gap > 0 ? '-' : '+'}${Math.abs(selected.gap).toLocaleString('id-ID')} unit`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>Perkiraan cukup</dt>
                <dd>{selected.daysLeft !== undefined ? `${selected.daysLeft} hari` : '—'}</dd>
              </div>
            </dl>
            <ul className="cc-cell-locations">
              {selected.locations.map((loc) => (
                <li key={loc.key}>
                  <span>{loc.label}</span>
                  <b>{loc.qty.toLocaleString('id-ID')} unit</b>
                  <small className={`tone-${loc.status}`}>{STATUS_LABEL[loc.status]}</small>
                </li>
              ))}
            </ul>
            <p className="cc-cell-note">{describeStock(selected)}</p>
            <div className="cc-cell-actions">
              <button
                type="button"
                className="cc-btn cc-btn-primary"
                onClick={() =>
                  onViewInventory(
                    selected.status === 'overstock'
                      ? 'overstock'
                      : selected.status === 'ok'
                        ? 'all'
                        : selected.status,
                    selected.product,
                  )
                }
              >
                Lihat di Inventory
              </button>
            </div>
          </div>
        ) : null}
        {remainingCount > 0 ? (
          <button type="button" className="cc-text-link" onClick={toggleExtra}>
            {expanded ? (
              <>
                <X size={13} aria-hidden="true" />
                Tampilkan produk prioritas saja
              </>
            ) : (
              <>
                <Plus size={13} aria-hidden="true" />
                Tampilkan {Math.min(remainingCount, 5)} produk lain ({remainingCount})
              </>
            )}
          </button>
        ) : null}
      </div>
    </>
  )
}