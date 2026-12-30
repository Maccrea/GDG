import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FilterDropdown } from '../../components/shared/FilterDropdown'
import { EmptyState } from '../../components/shared/EmptyState'
import { useUiStore } from '../../stores/ui-store'
import type { InventoryItem } from '../../types/models'
import { getAllInventory } from './api'
import { InventoryDetailSheet } from './components/InventoryDetailSheet'
import {
  ROP_MARKER_PERCENT,
  STATUS_META,
  STATUS_ORDER,
  getDaysLeft,
  getStockFillPercent,
  normalizeStatus,
  sortInventoryRows,
  type StockStatusKey,
} from './inventory-utils'
import './inventory.css'

type FilterStatus = 'all' | StockStatusKey

function InventoryTableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="inv-table-scroll inv-skeleton-wrap" aria-busy="true" aria-label="Memuat tabel stok">
      <table className="inv-table inv-skeleton-table">
        <thead>
          <tr>
            <th>Produk</th>
            <th>Cabang</th>
            <th className="col-level">Level stok</th>
            <th>Cukup untuk</th>
            <th className="col-status">Status</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }).map((_, idx) => (
            <tr className="inv-skel-row" key={idx}>
              <td>
                <span className="inv-skel-bar" style={{ width: '74%', height: 14 }} />
                <span className="inv-skel-pill" style={{ width: 78, height: 18, marginTop: 6 }} />
              </td>
              <td>
                <span className="inv-skel-bar" style={{ width: 92, height: 13 }} />
              </td>
              <td className="col-level">
                <div className="inv-level">
                  <span className="inv-skel-bar" style={{ flex: 1, height: 8, borderRadius: 999 }} />
                  <span className="inv-skel-bar" style={{ width: 32, height: 13 }} />
                </div>
              </td>
              <td>
                <span className="inv-skel-bar" style={{ width: 58, height: 13 }} />
              </td>
              <td className="col-status">
                <span className="inv-skel-pill" style={{ width: 72, height: 24 }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function InventoryPage() {
  const storeBranch = useUiStore((state) => state.branch)
  const search = useUiStore((state) => state.search)
  const [branchFilter, setBranchFilter] = useState(storeBranch)
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all')
  const [selected, setSelected] = useState<InventoryItem | null>(null)

  useEffect(() => {
    setBranchFilter(storeBranch)
  }, [storeBranch])

  const query = useQuery({ queryKey: ['inventory'], queryFn: () => getAllInventory() })
  const allItems = useMemo(() => query.data?.data ?? [], [query.data])

  const branches = useMemo(
    () => Array.from(new Set(allItems.map((item) => item.branch))).sort((a, b) => a.localeCompare(b, 'id')),
    [allItems],
  )

  // Kategori retail (umum retail): Makanan, Minuman, Bahan Pokok, Perawatan Rumah, dll.
  const categories = useMemo(
    () => Array.from(new Set(allItems.map((item) => item.category).filter(Boolean) as string[])).sort((a, b) =>
      a.localeCompare(b, 'id'),
    ),
    [allItems],
  )

  const branchAndSearchRows = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    return allItems
      .filter((item) => branchFilter === 'Semua cabang' || item.branch === branchFilter)
      .filter((item) => categoryFilter === 'all' || item.category === categoryFilter)
      .filter((item) =>
        !keyword
          ? true
          : `${item.product} ${item.sku} ${item.branch} ${item.category ?? ''}`.toLowerCase().includes(keyword),
      )
  }, [allItems, branchFilter, categoryFilter, search])

  const counts = useMemo(() => {
    const result: Record<StockStatusKey, number> = {
      stockout: 0,
      critical: 0,
      overstock: 0,
      ok: 0,
    }
    branchAndSearchRows.forEach((item) => {
      result[normalizeStatus(item.status)] += 1
    })
    return result
  }, [branchAndSearchRows])

  const rows = useMemo(() => {
    const filtered =
      statusFilter === 'all'
        ? branchAndSearchRows
        : branchAndSearchRows.filter((item) => normalizeStatus(item.status) === statusFilter)
    return sortInventoryRows(filtered)
  }, [branchAndSearchRows, statusFilter])

  const totalCount = branchAndSearchRows.length

  const toggleStatus = (key: StockStatusKey) => {
    setStatusFilter((prev) => (prev === key ? 'all' : key))
  }

  return (
    <section className="inv-page">
      <div className="inv-card">
        <div className="inv-head">
          <h2>Stok semua cabang</h2>
          <p>
            Garis hitam pada batang menandai batas pesan ulang (ROP). Klik baris untuk melihat
            hitungannya.
          </p>
        </div>

        {/* Bar proporsi status */}
        {!query.isLoading && !query.isError && totalCount > 0 && (
          <div className="inv-meter" role="group" aria-label="Proporsi status stok">
            {STATUS_ORDER.map((key) => {
              const count = counts[key]
              if (count === 0) return null
              const meta = STATUS_META[key]
              const dimmed = statusFilter !== 'all' && statusFilter !== key
              return (
                <button
                  key={key}
                  type="button"
                  className={`inv-meter-seg ${meta.className}${dimmed ? ' is-dimmed' : ''}`}
                  style={{ flexGrow: count }}
                  title={`${meta.label}: ${count} item`}
                  aria-label={`${meta.label}: ${count} item`}
                  onClick={() => toggleStatus(key)}
                />
              )
            })}
          </div>
        )}

        {/* Filter pill status + dropdown cabang */}
        <div className="inv-filters" role="tablist" aria-label="Filter status stok" data-tour="inv-filters">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'all'}
            className={`inv-filter-pill${statusFilter === 'all' ? ' is-active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            Semua <span>{totalCount}</span>
          </button>

          {STATUS_ORDER.map((key) => {
            const meta = STATUS_META[key]
            const active = statusFilter === key
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                className={`inv-filter-pill${active ? ' is-active' : ''}`}
                onClick={() => setStatusFilter(key)}
              >
                {meta.label} <span>{counts[key]}</span>
              </button>
            )
          })}

          <FilterDropdown
            value={branchFilter}
            options={[
              { value: 'Semua cabang', label: 'Semua cabang' },
              ...branches.map((branchName) => ({ value: branchName, label: branchName })),
            ]}
            onChange={setBranchFilter}
            ariaLabel="Filter cabang"
          />

          {categories.length > 0 && (
            <FilterDropdown
              value={categoryFilter}
              options={[
                { value: 'all', label: 'Semua kategori' },
                ...categories.map((category) => ({ value: category, label: category })),
              ]}
              onChange={setCategoryFilter}
              ariaLabel="Filter kategori produk"
            />
          )}
        </div>

        {query.isLoading && <InventoryTableSkeleton rows={6} />}

        {query.isError && (
          <div className="inv-state">
            <EmptyState title="Stok gagal dimuat" description={query.error.message} />
          </div>
        )}

        {!query.isLoading && !query.isError && rows.length === 0 && (
          <div className="inv-state">
            <EmptyState
              title="Produk tidak ditemukan"
              description="Ubah filter status, kata pencarian, atau pilih cabang lain."
            />
          </div>
        )}

        {!query.isLoading && !query.isError && rows.length > 0 && (
          <div className="inv-table-scroll" data-tour="inv-table">
            <table className="inv-table">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th>Cabang</th>
                  <th className="col-level">Level stok</th>
                  <th>Cukup untuk</th>
                  <th className="col-status">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((item) => {
                  const statusKey = normalizeStatus(item.status)
                  const meta = STATUS_META[statusKey]
                  const fillPercent = getStockFillPercent(item.onHand, item.rop)
                  const daysLeft = getDaysLeft(item)

                  return (
                    <tr
                      key={item.id}
                      tabIndex={0}
                      onClick={() => setSelected(item)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setSelected(item)
                        }
                      }}
                    >
                      <td className="inv-product">
                        <span className="inv-product-name">{item.product}</span>
                        {item.category && <span className="inv-category-tag">{item.category}</span>}
                      </td>
                      <td className="inv-branch">{item.branch}</td>
                      <td className="col-level">
                        <div className="inv-level">
                          <div
                            className="inv-level-track"
                            aria-label={`Stok ${item.onHand} dari batas pesan ulang ${item.rop}`}
                          >
                            {item.onHand > 0 && (
                              <span
                                className={`inv-level-fill ${meta.className}`}
                                style={{ width: `${fillPercent}%` }}
                              />
                            )}
                            <span
                              className="inv-level-rop"
                              style={{ left: `${ROP_MARKER_PERCENT}%` }}
                              title={`Batas ROP: ${item.rop}`}
                            />
                          </div>
                          <span className="inv-qty">{item.onHand}</span>
                        </div>
                      </td>
                      <td className="inv-days">
                        {daysLeft !== null ? `${daysLeft} hari` : '—'}
                      </td>
                      <td className="col-status">
                        <span className={`inv-pill ${meta.className}`}>{meta.label}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && <InventoryDetailSheet item={selected} onClose={() => setSelected(null)} />}
    </section>
  )
}