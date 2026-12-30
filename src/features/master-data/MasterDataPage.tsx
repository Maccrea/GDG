  import { useMemo, useState } from 'react'
  import { useQuery } from '@tanstack/react-query'
  import { Search } from 'lucide-react'
  import { EmptyState } from '../../components/shared/EmptyState'
  import { TableSkeleton } from '../../components/shared/TableSkeleton'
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

            <div className="md-tabs" role="tablist" aria-label="Kategori master data">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'products'}
                className={`md-tab${tab === 'products' ? ' is-active' : ''}`}
                onClick={() => handleTabChange('products')}
              >
                Produk <span>{products.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'branches'}
                className={`md-tab${tab === 'branches' ? ' is-active' : ''}`}
                onClick={() => handleTabChange('branches')}
              >
                Cabang <span>{branches.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'suppliers'}
                className={`md-tab${tab === 'suppliers' ? ' is-active' : ''}`}
                onClick={() => handleTabChange('suppliers')}
              >
                Supplier <span>{suppliers.length}</span>
              </button>
            </div>
          </div>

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
              <div className="md-filter-group" role="tablist" aria-label="Filter kategori produk">
                <button
                  type="button"
                  role="tab"
                  aria-selected={categoryFilter === 'all'}
                  className={`md-filter-pill${categoryFilter === 'all' ? ' is-active' : ''}`}
                  onClick={() => setCategoryFilter('all')}
                >
                  Semua <span>{products.length}</span>
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={categoryFilter === cat}
                    className={`md-filter-pill${categoryFilter === cat ? ' is-active' : ''}`}
                    onClick={() => setCategoryFilter((prev) => (prev === cat ? 'all' : cat))}
                  >
                    {cat} <span>{categoryCounts[cat] ?? 0}</span>
                  </button>
                ))}
              </div>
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
              empty={filteredProducts.length === 0}
            >
              <table className="md-table">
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
                      <td>
                        <span className={`md-cat-pill pal-${idx % 5}`}>{item.category || '—'}</span>
                      </td>
                      <td className="col-right md-muted">{item.unit}</td>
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
              empty={filteredBranches.length === 0}
            >
              <table className="md-table">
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
                      <td className="md-muted">{item.city || '—'}</td>                  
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
              empty={filteredSuppliers.length === 0}
            >
              <table className="md-table">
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
                        <td className="col-rel">
                          <div className="md-rel-wrap">
                            <div className="md-rel-track">
                              <span className={`md-rel-fill tone-${tone}`} style={{ width: `${pct}%` }} />
                            </div>
                            <span className={`md-rel-label tone-${tone}`}>{pct}%</span>
                          </div>
                        </td>
                        <td className="col-right md-muted">
                          {item.leadTimeDays > 0 ? `${item.leadTimeDays} hari` : '—'}
                        </td>
                        <td className="col-right md-num">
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
    empty,
    children,
  }: {
    loading: boolean
    error?: string
    title: string
    empty: boolean
    children: React.ReactNode
  }) {
    if (loading) {
      return (
        <div className="md-state">
          <TableSkeleton rows={5} />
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

    return <div className="md-table-scroll">{children}</div>
  }