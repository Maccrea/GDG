import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { EmptyState } from '../../components/shared/EmptyState'
import { SegmentedTabs } from '../../components/shared/SegmentedTabs'
import { formatRupiah } from '../../lib/format'
import { useUiStore } from '../../stores/ui-store'
import { getBranches, getProducts, getSuppliers } from './api'
import './master-data.css'

type DataTab = 'products' | 'branches' | 'suppliers'

function getReliabilityTone(rate: number): 'green' | 'amber' | 'red' {
  if (rate >= 0.9) return 'green'
  if (rate >= 0.75) return 'amber'
  return 'red'
}

export function MasterDataPage() {
  const globalSearch = useUiStore((state) => state.search)

  const [tab, setTab] = useState<DataTab>('products')
  const [localSearch, setLocalSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')

  const branchesQuery = useQuery({ queryKey: ['branches'], queryFn: () => getBranches() })
  const productsQuery = useQuery({ queryKey: ['products'], queryFn: () => getProducts() })
  const suppliersQuery = useQuery({ queryKey: ['suppliers'], queryFn: () => getSuppliers() })

  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data])
  const branches = useMemo(() => branchesQuery.data ?? [], [branchesQuery.data])
  const suppliers = useMemo(() => suppliersQuery.data ?? [], [suppliersQuery.data])

  const keyword = (localSearch.trim() || globalSearch.trim()).toLowerCase()

  const categories = useMemo(
    () => Array.from(new Set(products.map((item) => item.category).filter(Boolean))),
    [products],
  )

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {}
    products.forEach((item) => {
      if (!item.category) return
      map[item.category] = (map[item.category] ?? 0) + 1
    })
    return map
  }, [products])

  const filteredProducts = useMemo(
    () =>
      products.filter((item) => {
        const matchCategory = categoryFilter === 'all' || item.category === categoryFilter
        const matchKeyword =
          !keyword ||
          `${item.sku} ${item.name} ${item.category} ${item.unit}`
            .toLowerCase()
            .includes(keyword)
        return matchCategory && matchKeyword
      }),
    [products, categoryFilter, keyword],
  )

  const filteredBranches = useMemo(
    () =>
      branches.filter((item) =>
        !keyword
          ? true
          : `${item.code ?? ''} ${item.name} ${item.city}`.toLowerCase().includes(keyword),
      ),
    [branches, keyword],
  )

  const filteredSuppliers = useMemo(
    () =>
      suppliers.filter((item) =>
        !keyword
          ? true
          : `${item.code ?? ''} ${item.name} ${item.leadTimeDays} ${item.minimumOrder}`
              .toLowerCase()
              .includes(keyword),
      ),
    [suppliers, keyword],
  )

  const handleTabChange = (nextTab: DataTab) => {
    setTab(nextTab)
    setCategoryFilter('all')
  }

  return (
    <section className="md-page">
      <div className="md-card">
        <div className="md-head">
          <div>
            <h2>Master Data</h2>
            <p>Referensi cabang, produk, dan supplier yang digunakan JagaRak.</p>
          </div>

          <SegmentedTabs
            className="segmented-tabs--track md-tabs"
            ariaLabel="Kategori master data"
            value={tab}
            onChange={handleTabChange}
            items={[
              { key: 'products' as const, label: 'Produk', count: products.length },
              { key: 'branches' as const, label: 'Cabang', count: branches.length },
              { key: 'suppliers' as const, label: 'Supplier', count: suppliers.length },
            ]}
          />
        </div>

        {tab === 'products' && productsQuery.isLoading && (
          <div className="md-ratio-bar" aria-hidden="true">
            <i className="sk sk-fill" style={{ borderRadius: 999 }} />
          </div>
        )}

        {tab === 'products' &&
          !productsQuery.isLoading &&
          !productsQuery.isError &&
          categories.length > 1 && (
            <div className="md-ratio-bar" role="group" aria-label="Proporsi kategori produk">
              {categories.map((cat, idx) => {
                const count = categoryCounts[cat] ?? 0
                const dimmed = categoryFilter !== 'all' && categoryFilter !== cat
                return (
                  <button
                    key={cat}
                    type="button"
                    className={`md-ratio-seg pal-${idx % 5}${dimmed ? ' is-dimmed' : ''}`}
                    style={{ flexGrow: count }}
                    title={`${cat}: ${count} produk`}
                    aria-label={`${cat}: ${count} produk`}
                    onClick={() => setCategoryFilter((prev) => (prev === cat ? 'all' : cat))}
                  />
                )
              })}
            </div>
          )}

        <div className="md-toolbar">
          {tab === 'products' && categories.length > 0 ? (
            <SegmentedTabs
              ariaLabel="Filter kategori produk"
              value={categoryFilter}
              onChange={(cat) =>
                setCategoryFilter((prev) => (prev === cat ? 'all' : cat))
              }
              items={[
                { key: 'all', label: 'Semua', count: products.length },
                ...categories.map((cat) => ({
                  key: cat,
                  label: cat,
                  count: categoryCounts[cat] ?? 0,
                })),
              ]}
            />
          ) : (
            <span className="md-toolbar-hint">
              {tab === 'branches'
                ? 'Daftar lokasi cabang dan gudang aktif.'
                : 'Evaluasi reliabilitas, lead time, dan batas minimum order supplier.'}
            </span>
          )}

          <label className="md-search">
            <Search size={14} strokeWidth={2.2} aria-hidden="true" />
            <input
              type="search"
              value={localSearch}
              onChange={(event) => setLocalSearch(event.target.value)}
              placeholder={
                tab === 'products'
                  ? 'Cari SKU atau nama produk…'
                  : tab === 'branches'
                    ? 'Cari kode, nama, atau kota…'
                    : 'Cari kode atau nama supplier…'
              }
            />
          </label>
        </div>

        {tab === 'products' && (
          <MasterSection
            loading={productsQuery.isLoading}
            error={productsQuery.error?.message}
            title="produk"
            variant="products"
            empty={filteredProducts.length === 0}
          >
            <table className="md-table md-table--products">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Nama produk</th>
                  <th>Kategori</th>
                  <th className="col-right">Unit</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map((item, idx) => (
                  <tr key={item.sku}>
                    <td className="md-code">{item.sku}</td>
                    <td className="md-main">{item.name}</td>
                    <td data-label="Kategori">
                      <span className={`md-cat-pill pal-${idx % 5}`}>{item.category || '—'}</span>
                    </td>
                    <td className="col-right md-muted" data-label="Unit">
                      {item.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </MasterSection>
        )}

        {tab === 'branches' && (
          <MasterSection
            loading={branchesQuery.isLoading}
            error={branchesQuery.error?.message}
            title="cabang"
            variant="branches"
            empty={filteredBranches.length === 0}
          >
            <table className="md-table md-table--branches">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Nama cabang</th>
                  <th>Kota</th>
                </tr>
              </thead>
              <tbody>
                {filteredBranches.map((item) => (
                  <tr key={item.id}>
                    <td className="md-code">{item.code ?? '—'}</td>
                    <td className="md-main">{item.name}</td>
                    <td className="md-muted" data-label="Kota">
                      {item.city || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </MasterSection>
        )}

        {tab === 'suppliers' && (
          <MasterSection
            loading={suppliersQuery.isLoading}
            error={suppliersQuery.error?.message}
            title="supplier"
            variant="suppliers"
            empty={filteredSuppliers.length === 0}
          >
            <table className="md-table md-table--suppliers">
              <thead>
                <tr>
                  <th>Kode</th>
                  <th>Nama supplier</th>
                  <th className="col-rel">Reliabilitas</th>
                  <th className="col-right">Lead time</th>
                  <th className="col-right">Minimum order</th>
                </tr>
              </thead>
              <tbody>
                {filteredSuppliers.map((item) => {
                  const pct = Math.max(0, Math.min(100, Math.round(item.reliability * 100)))
                  const tone = getReliabilityTone(item.reliability)
                  return (
                    <tr key={item.id}>
                      <td className="md-code">{item.code ?? '—'}</td>
                      <td className="md-main">{item.name}</td>
                      <td className="col-rel" data-label="Reliabilitas">
                        <div className="md-rel-wrap">
                          <div className="md-rel-track">
                            <span className={`md-rel-fill tone-${tone}`} style={{ width: `${pct}%` }} />
                          </div>
                          <span className={`md-rel-label tone-${tone}`}>{pct}%</span>
                        </div>
                      </td>
                      <td className="col-right md-muted" data-label="Lead time">
                        {item.leadTimeDays > 0 ? `${item.leadTimeDays} hari` : '—'}
                      </td>
                      <td className="col-right md-num" data-label="Minimum order">
                        {item.minimumOrder && item.minimumOrder > 0 ? formatRupiah(item.minimumOrder) : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </MasterSection>
        )}
      </div>
    </section>
  )
}

function MasterSection({
  loading,
  error,
  title,
  variant,
  empty,
  children,
}: {
  loading: boolean
  error?: string
  title: string
  variant: DataTab
  empty: boolean
  children: React.ReactNode
}) {
  if (loading) {
    return (
      <div className="md-skel-list" aria-busy="true" aria-label={`Memuat ${title}`}>
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className={`md-skel-row is-${variant}`}>
            <i className="sk" style={{ width: 68, height: 12 }} />
            <i className="sk" style={{ width: `${46 + (idx % 3) * 14}%`, height: 14 }} />
            {variant === 'products' && (
              <>
                <i className="sk" style={{ width: 92, height: 22, borderRadius: 999 }} />
                <i className="sk" style={{ width: 48, height: 12, justifySelf: 'end' }} />
              </>
            )}
            {variant === 'branches' && (
              <i className="sk" style={{ width: 110, height: 12, justifySelf: 'end' }} />
            )}
            {variant === 'suppliers' && (
              <>
                <i className="sk" style={{ width: 130, height: 8, borderRadius: 999 }} />
                <i className="sk" style={{ width: 60, height: 12, justifySelf: 'end' }} />
                <i className="sk" style={{ width: 84, height: 12, justifySelf: 'end' }} />
              </>
            )}
          </div>
        ))}
      </div>
    )
  }

  if (error) {
    return (
      <div className="md-state">
        <EmptyState title={`Data ${title} gagal dimuat`} description={error} />
      </div>
    )
  }

  if (empty) {
    return (
      <div className="md-state">
        <EmptyState
          title={`Belum ada ${title}`}
          description="Coba ubah filter kategori atau kata kunci pencarian."
        />
      </div>
    )
  }

  return <div className="md-table-scroll md-table-wrap">{children}</div>
}