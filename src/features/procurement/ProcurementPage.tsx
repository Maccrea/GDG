import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FilterDropdown } from '../../components/shared/FilterDropdown'
import { SegmentedTabs } from '../../components/shared/SegmentedTabs'
import { formatRupiah } from '../../lib/format'
import { canDo } from '../../lib/permission'
import { useAuthStore } from '../../stores/auth-store'
import { useUiStore } from '../../stores/ui-store'
import type { PurchaseOrder } from '../../types/models'
import { getPurchaseOrder, getPurchaseOrders, getPurchaseRequisitions, receiveGoods } from './api'
import { GoodsReceiptDialog } from './components/GoodsReceiptDialog'
import { PoTable } from './components/PoTable'
import { PrTable, type PrEnrichment } from './components/PrTable'
import {
  PO_STATUS_META,
  PO_STATUS_ORDER,
  formatLocation,
  formatPoRef,
  formatPrRef,
  getPrStatusMeta,
  normalizePoStatus,
  sortPurchaseOrders,
  type PoStatusKey,
  type PurchaseOrderWithMeta,
} from './procurement-utils'
import './procurement.css'

type ActiveTab = 'po' | 'pr'
type PoFilter = 'all' | PoStatusKey

type OrderWithPrRef = PurchaseOrderWithMeta & {
  prId?: string
  pr_id?: string
}

function ProcurementTableSkeleton({ tab, rows = 5 }: { tab: ActiveTab; rows?: number }) {
  return (
    <div className="proc-table-scroll proc-skeleton-wrap" aria-busy="true" aria-label="Memuat data pengadaan">
      <table
        className={`proc-table proc-skeleton-table ${tab === 'pr' ? 'proc-table--pr' : 'has-action-btn'}`}
      >
        <thead>
          {tab === 'po' ? (
            <tr>
              <th className="col-order">PO &amp; Supplier</th>
              <th className="col-loc">Tujuan</th>
              <th className="col-progress">Progres</th>
              <th className="col-num">Total</th>
              <th className="col-status">Status</th>
              <th className="col-action">Aksi</th>
            </tr>
          ) : (
            <tr>
              <th className="col-pr-ref">Requisition</th>
              <th className="col-pr-supplier">Supplier</th>
              <th className="col-pr-date">Tanggal</th>
              <th className="col-num">Nilai</th>
              <th className="col-status">Status</th>
              <th className="col-pr-action">Tindak lanjut</th>
            </tr>
          )}
        </thead>
        <tbody>
          {Array.from({ length: rows }).map((_, idx) =>
            tab === 'po' ? (
              <tr className="proc-skel-row" key={idx}>
                <td className="proc-cell-main">
                  <span className="proc-skel-bar" style={{ width: '58%', height: 14 }} />
                  <span className="proc-skel-bar" style={{ width: '82%', height: 11, marginTop: 6 }} />
                </td>
                <td className="col-loc">
                  <span className="proc-skel-bar" style={{ width: '76%', height: 13 }} />
                </td>
                <td className="col-progress">
                  <span className="proc-skel-bar" style={{ width: '88%', height: 8, borderRadius: 999 }} />
                </td>
                <td className="col-num">
                  <span className="proc-skel-bar" style={{ width: 76, height: 13, marginLeft: 'auto' }} />
                </td>
                <td className="col-status">
                  <span className="proc-skel-pill" style={{ width: 84, height: 24 }} />
                </td>
                <td className="col-action">
                  <span className="proc-skel-pill" style={{ width: 86, height: 30, marginLeft: 'auto' }} />
                </td>
              </tr>
            ) : (
              <tr className="proc-skel-row" key={idx}>
                <td className="proc-cell-main">
                  <span className="proc-skel-bar" style={{ width: '48%', height: 14 }} />
                  <span className="proc-skel-bar" style={{ width: '86%', height: 11, marginTop: 6 }} />
                </td>
                <td className="col-pr-supplier">
                  <span className="proc-skel-bar" style={{ width: '74%', height: 13 }} />
                </td>
                <td className="col-pr-date">
                  <span className="proc-skel-bar" style={{ width: 78, height: 12 }} />
                </td>
                <td className="col-num">
                  <span className="proc-skel-bar" style={{ width: 76, height: 13, marginLeft: 'auto' }} />
                </td>
                <td className="col-status">
                  <span className="proc-skel-pill" style={{ width: 84, height: 24 }} />
                </td>
                <td className="col-pr-action">
                  <span className="proc-skel-pill" style={{ width: 92, height: 28, marginLeft: 'auto' }} />
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  )
}

export function ProcurementPage() {
  const queryClient = useQueryClient()
  const search = useUiStore((state) => state.search)
  const role = useAuthStore((state) => state.user?.role)
  const canReceivePo = canDo(role, 'po:receive')
  const canOpenApprovals = role === 'ops_manager' || role === 'procurement_staff'

  const [tab, setTab] = useState<ActiveTab>('po')
  const [supplierFilter, setSupplierFilter] = useState('all')
  const [poFilter, setPoFilter] = useState<PoFilter>('all')
  const [prStatusFilter, setPrStatusFilter] = useState('all')
  const [groupSimilarPr, setGroupSimilarPr] = useState(true)
  const [receivingOrder, setReceivingOrder] = useState<PurchaseOrder | null>(null)

  const ordersQuery = useQuery({ queryKey: ['purchase-orders'], queryFn: () => getPurchaseOrders() })
  const reqQuery = useQuery({
    queryKey: ['purchase-requisitions'],
    queryFn: () => getPurchaseRequisitions(),
  })

  const receiptMutation = useMutation({
    mutationFn: receiveGoods,
    onSuccess: async (result, variables) => {
      const ref = formatPoRef(variables.purchaseOrderId)
      toast.success(
        result.discrepancy?.approval_id
          ? `Penerimaan ${ref} tersimpan; selisih menunggu persetujuan.`
          : `Penerimaan barang untuk ${ref} tersimpan.`,
      )
      setReceivingOrder(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['purchase-order', variables.purchaseOrderId] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['approvals'] }),
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
      ])
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : 'Penerimaan gagal disimpan.'),
  })

  const openReceiptDialog = async (order: PurchaseOrder) => {
    if (!canReceivePo) {
      toast.info('Pencatatan penerimaan barang PO dilakukan oleh Staf Gudang.')
      return
    }
    try {
      const detail = await queryClient.fetchQuery({
        queryKey: ['purchase-order', order.id],
        queryFn: () => getPurchaseOrder(order.id),
      })
      if (!detail.data.items.length) {
        throw new Error('Detail item PO belum tersedia; penerimaan tidak dapat dicatat.')
      }
      setReceivingOrder(detail.data)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Detail PO gagal dimuat.')
    }
  }

  const allOrders = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data])
  const allReqs = useMemo(() => reqQuery.data ?? [], [reqQuery.data])
  const keyword = search.trim().toLowerCase()

  const prEnrichmentMap = useMemo(() => {
    const map: Record<string, PrEnrichment> = {}
    ;(allOrders as OrderWithPrRef[]).forEach((order) => {
      const linkedPrId = order.requisitionId ?? order.prId ?? order.pr_id
      if (!linkedPrId) return
      map[linkedPrId] = {
        supplier: order.supplier,
        poId: order.id,
        total: order.total,
      }
    })
    return map
  }, [allOrders])

  const suppliers = useMemo(() => {
    const options = new Map<string, string>()
    allOrders.forEach((order) => options.set(order.supplierId || order.supplier, order.supplier))
    return Array.from(options, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name, 'id'),
    )
  }, [allOrders])

  const baseOrders = useMemo(
    () =>
      allOrders
        .filter(
          (item) =>
            supplierFilter === 'all' || (item.supplierId || item.supplier) === supplierFilter,
        )
        .filter((item) => {
          if (!keyword) return true
          const metaItem = item as PurchaseOrderWithMeta
          const locationText = formatLocation(item.deliveryLocation, metaItem.deliveryLocationName)
          const itemText = item.items.map((line) => `${line.product} ${line.sku}`).join(' ')
          return `${item.id} ${formatPoRef(item.id)} ${item.supplier} ${item.deliveryLocation} ${locationText} ${itemText} ${item.status}`
            .toLowerCase()
            .includes(keyword)
        }),
    [allOrders, supplierFilter, keyword],
  )

  const baseReqs = useMemo(
    () =>
      allReqs.filter((item) => {
        if (!keyword) return true
        const linked = prEnrichmentMap[item.id]
        return `${item.id} ${formatPrRef(item.id)} ${item.supplier ?? ''} ${linked?.supplier ?? ''} ${item.reason ?? ''} ${item.status}`
          .toLowerCase()
          .includes(keyword)
      }),
    [allReqs, keyword, prEnrichmentMap],
  )

  const prStatusOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; tone: string; count: number }>()
    baseReqs.forEach((item) => {
      const key = item.status.trim().toLowerCase()
      const current = map.get(key)
      if (current) {
        current.count += 1
      } else {
        const meta = getPrStatusMeta(item.status)
        map.set(key, { key, label: meta.label, tone: meta.tone, count: 1 })
      }
    })
    return Array.from(map.values())
  }, [baseReqs])

  const activePrStatus =
    prStatusFilter === 'all' || prStatusOptions.some((opt) => opt.key === prStatusFilter)
      ? prStatusFilter
      : 'all'

  const filteredReqs = useMemo(() => {
    if (activePrStatus === 'all') return baseReqs
    return baseReqs.filter((item) => item.status.trim().toLowerCase() === activePrStatus)
  }, [baseReqs, activePrStatus])

  const statusCounts = useMemo(() => {
    const counts: Record<PoStatusKey, number> = {
      draft: 0,
      pending_approval: 0,
      approved: 0,
      sent: 0,
      confirmed: 0,
      shipped: 0,
      partial: 0,
      received: 0,
      cancelled: 0,
    }
    baseOrders.forEach((order) => {
      counts[normalizePoStatus(order.status)] += 1
    })
    return counts
  }, [baseOrders])

  const visibleOrders = useMemo(() => {
    const filtered =
      poFilter === 'all'
        ? baseOrders
        : baseOrders.filter((order) => normalizePoStatus(order.status) === poFilter)
    return sortPurchaseOrders(filtered)
  }, [baseOrders, poFilter])

  const availableStatuses = PO_STATUS_ORDER.filter((key) => statusCounts[key] > 0)
  const visiblePoTotal = useMemo(
    () => visibleOrders.reduce((sum, item) => sum + item.total, 0),
    [visibleOrders],
  )

  const togglePoStatus = (key: PoStatusKey) => {
    setPoFilter((prev) => (prev === key ? 'all' : key))
  }

  const togglePrStatus = (key: string) => {
    setPrStatusFilter((prev) => (prev === key ? 'all' : key))
  }

  const isCurrentTabLoading = tab === 'po' ? ordersQuery.isLoading : reqQuery.isLoading

  return (
    <section className="proc-page">
      <div className="proc-card">
        <div className="proc-head">
          <div>
            <h2>{tab === 'po' ? 'Daftar Purchase Order' : 'Daftar Requisition'}</h2>
            <p>
              {tab === 'po'
                ? canReceivePo
                  ? 'Pantau progres dari usulan agen hingga barang tiba. Saat status “Dalam pengiriman”, tekan Terima barang.'
                  : 'Pantau progres dari usulan agen hingga barang diterima di gudang.'
                : 'Pengajuan pengadaan dari agen Prima. Supplier terbaik dipilih otomatis lewat skor saat masuk Persetujuan.'}
            </p>
          </div>

          <SegmentedTabs
            className="segmented-tabs--track proc-tabs"
            ariaLabel="Jenis dokumen pengadaan"
            value={tab}
            onChange={setTab}
            items={[
              { key: 'po', label: 'Purchase Order', count: baseOrders.length },
              { key: 'pr', label: 'Requisition', count: baseReqs.length },
            ]}
          />
        </div>

        {isCurrentTabLoading && (
          <div className="proc-ratio-bar" aria-hidden="true">
            <span className="proc-skel-pill" style={{ width: '100%', height: '100%' }} />
          </div>
        )}

        {tab === 'po' && !ordersQuery.isLoading && !ordersQuery.isError && baseOrders.length > 0 && (
          <div className="proc-ratio-bar" role="group" aria-label="Proporsi status purchase order">
            {availableStatuses.map((key) => {
              const count = statusCounts[key]
              const meta = PO_STATUS_META[key]
              const dimmed = poFilter !== 'all' && poFilter !== key
              return (
                <button
                  key={key}
                  type="button"
                  className={`proc-ratio-seg st-${key}${dimmed ? ' is-dimmed' : ''}`}
                  style={{ flexGrow: count }}
                  title={`${meta.label}: ${count} PO`}
                  aria-label={`${meta.label}: ${count} PO`}
                  onClick={() => togglePoStatus(key)}
                />
              )
            })}
          </div>
        )}

        {tab === 'pr' && !reqQuery.isLoading && !reqQuery.isError && baseReqs.length > 0 && (
          <div className="proc-ratio-bar" role="group" aria-label="Proporsi status requisition">
            {prStatusOptions.map((opt) => {
              const dimmed = activePrStatus !== 'all' && activePrStatus !== opt.key
              return (
                <button
                  key={opt.key}
                  type="button"
                  className={`proc-ratio-seg pr-tone-${opt.tone}${dimmed ? ' is-dimmed' : ''}`}
                  style={{ flexGrow: opt.count }}
                  title={`${opt.label}: ${opt.count} requisition`}
                  aria-label={`${opt.label}: ${opt.count} requisition`}
                  onClick={() => togglePrStatus(opt.key)}
                />
              )
            })}
          </div>
        )}

        <div className="proc-filters">
          {tab === 'po' ? (
            <>
              <div className="proc-filter-group">
                <SegmentedTabs
                  ariaLabel="Filter status PO"
                  value={poFilter}
                  onChange={(key) => (key === 'all' ? setPoFilter('all') : togglePoStatus(key))}
                  items={[
                    { key: 'all' as const, label: 'Semua', count: baseOrders.length },
                    ...availableStatuses.map((key) => ({
                      key,
                      label: PO_STATUS_META[key].label,
                      count: statusCounts[key],
                    })),
                  ]}
                />

                <div className="proc-filter-selects">
                  <FilterDropdown
                    value={supplierFilter}
                    options={[
                      { value: 'all', label: 'Semua supplier' },
                      ...suppliers.map((supplier) => ({ value: supplier.id, label: supplier.name })),
                    ]}
                    onChange={setSupplierFilter}
                    ariaLabel="Filter supplier"
                    menuFullWidth
                  />
                </div>
              </div>

              {!ordersQuery.isLoading && !ordersQuery.isError && (
                <span className="proc-total-summary">
                  Total nilai <b>{formatRupiah(visiblePoTotal)}</b>
                </span>
              )}
            </>
          ) : (
            <>
              <div className="proc-filter-group">
                <SegmentedTabs
                  ariaLabel="Filter status requisition"
                  value={activePrStatus}
                  onChange={(key) => (key === 'all' ? setPrStatusFilter('all') : togglePrStatus(key))}
                  items={[
                    { key: 'all' as const, label: 'Semua', count: baseReqs.length },
                    ...prStatusOptions.map((opt) => ({
                      key: opt.key,
                      label: opt.label,
                      count: opt.count,
                    })),
                  ]}
                />
              </div>

              {!reqQuery.isLoading && !reqQuery.isError && filteredReqs.length > 0 && (
                <button
                  type="button"
                  className={`proc-group-toggle${groupSimilarPr ? ' is-active' : ''}`}
                  aria-pressed={groupSimilarPr}
                  onClick={() => setGroupSimilarPr((prev) => !prev)}
                >
                  {groupSimilarPr ? 'Mode ringkas aktif' : 'Ringkas serupa'}
                </button>
              )}
            </>
          )}
        </div>

        {isCurrentTabLoading ? (
          <ProcurementTableSkeleton tab={tab} rows={5} />
        ) : tab === 'po' ? (
          <PoTable
            items={visibleOrders}
            loading={false}
            error={ordersQuery.error?.message}
            canReceive={canReceivePo}
            onReceive={(order) => void openReceiptDialog(order)}
          />
        ) : (
          <PrTable
            items={filteredReqs}
            loading={false}
            error={reqQuery.error?.message}
            enrichmentMap={prEnrichmentMap}
            groupSimilar={groupSimilarPr}
            canOpenApprovals={canOpenApprovals}
          />
        )}
      </div>

      <GoodsReceiptDialog
        open={Boolean(receivingOrder)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setReceivingOrder(null)
        }}
        orderId={receivingOrder?.id}
        supplier={receivingOrder?.supplier}
        pending={receiptMutation.isPending}
        onSubmit={(items, notes) => {
          if (!receivingOrder) return
          receiptMutation.mutate({
            purchaseOrderId: receivingOrder.id,
            items,
            notes,
          })
        }}
      />
    </section>
  )
}