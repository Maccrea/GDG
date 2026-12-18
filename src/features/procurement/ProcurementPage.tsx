import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { formatRupiah } from '../../lib/format'
import { useUiStore } from '../../stores/ui-store'
import type { PurchaseOrder } from '../../types/models'
import { getPurchaseOrders, getPurchaseRequisitions, receiveGoods } from './api'
import { GoodsReceiptDialog } from './components/GoodsReceiptDialog'
import { PoTable } from './components/PoTable'
import { PrTable } from './components/PrTable'
import {
  PO_STATUS_META,
  PO_STATUS_ORDER,
  getRemainingQuantity,
  normalizePoStatus,
  sortPurchaseOrders,
  type PoStatusKey,
} from './procurement-utils'
import './procurement.css'

type ActiveTab = 'po' | 'pr'
type PoFilter = 'all' | PoStatusKey

export function ProcurementPage() {
  const queryClient = useQueryClient()
  const storeBranch = useUiStore((state) => state.branch)
  const search = useUiStore((state) => state.search)

  const [tab, setTab] = useState<ActiveTab>('po')
  const [branchFilter, setBranchFilter] = useState(storeBranch)
  const [poFilter, setPoFilter] = useState<PoFilter>('all')
  const [receivingOrder, setReceivingOrder] = useState<PurchaseOrder | null>(null)

  useEffect(() => {
    setBranchFilter(storeBranch)
  }, [storeBranch])

  const ordersQuery = useQuery({ queryKey: ['purchase-orders'], queryFn: () => getPurchaseOrders() })
  const reqQuery = useQuery({
    queryKey: ['purchase-requisitions'],
    queryFn: () => getPurchaseRequisitions(),
  })

  const receiptMutation = useMutation({
    mutationFn: (input: {
      purchaseOrderId: string
      quantity: number
      condition: 'good' | 'damaged' | 'partial'
    }) => receiveGoods(input),
    onSuccess: async (_result, variables) => {
      toast.success(`Penerimaan barang untuk ${variables.purchaseOrderId} tersimpan.`)
      setReceivingOrder(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['purchase-order', variables.purchaseOrderId] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
      ])
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : 'Penerimaan gagal disimpan.'),
  })

  const allOrders = useMemo(() => ordersQuery.data ?? [], [ordersQuery.data])
  const allReqs = useMemo(() => reqQuery.data ?? [], [reqQuery.data])
  const keyword = search.trim().toLowerCase()

  const branches = useMemo(
    () =>
      Array.from(new Set(allOrders.map((item) => item.branch).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b, 'id'),
      ),
    [allOrders],
  )

  const baseOrders = useMemo(
    () =>
      allOrders
        .filter((item) => branchFilter === 'Semua cabang' || item.branch === branchFilter)
        .filter((item) =>
          !keyword
            ? true
            : `${item.id} ${item.supplier} ${item.branch} ${item.status}`
                .toLowerCase()
                .includes(keyword),
        ),
    [allOrders, branchFilter, keyword],
  )

  const filteredReqs = useMemo(
    () =>
      allReqs.filter((item) =>
        !keyword
          ? true
          : `${item.id} ${item.supplier} ${item.status}`.toLowerCase().includes(keyword),
      ),
    [allReqs, keyword],
  )

  const statusCounts = useMemo(() => {
    const counts: Record<PoStatusKey, number> = {
      draft: 0,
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
  const visibleTotal = useMemo(
    () =>
      tab === 'po'
        ? visibleOrders.reduce((sum, item) => sum + (item.total || 0), 0)
        : filteredReqs.reduce((sum, item) => sum + (item.total || 0), 0),
    [tab, visibleOrders, filteredReqs],
  )

  const toggleStatus = (key: PoStatusKey) => {
    setPoFilter((prev) => (prev === key ? 'all' : key))
  }

  return (
    <section className="proc-page">
      <div className="proc-card">
        <div className="proc-head">
          <div>
            <h2>Pengadaan</h2>
            <p>
              {tab === 'po'
                ? 'Dari usulan agen sampai barang tiba. Saat status “Dalam pengiriman”, tekan Terima barang.'
                : 'Daftar draft pengadaan yang direkomendasikan agen sebelum menjadi purchase order.'}
            </p>
          </div>

          <div className="proc-tabs" role="tablist" aria-label="Jenis dokumen pengadaan">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'po'}
              className={`proc-tab${tab === 'po' ? ' is-active' : ''}`}
              onClick={() => setTab('po')}
            >
              Purchase Order <span>{baseOrders.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'pr'}
              className={`proc-tab${tab === 'pr' ? ' is-active' : ''}`}
              onClick={() => setTab('pr')}
            >
              Requisition <span>{filteredReqs.length}</span>
            </button>
          </div>
        </div>

        {/* Bar proporsi status — setara dengan bar status di Inventory */}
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
                  onClick={() => toggleStatus(key)}
                />
              )
            })}
          </div>
        )}

        {/* Filter pill status + dropdown cabang + total nilai ringkas */}
        <div className="proc-filters">
          {tab === 'po' && (
            <div className="proc-filter-group" role="tablist" aria-label="Filter status PO">
              <button
                type="button"
                role="tab"
                aria-selected={poFilter === 'all'}
                className={`proc-filter-pill${poFilter === 'all' ? ' is-active' : ''}`}
                onClick={() => setPoFilter('all')}
              >
                Semua <span>{baseOrders.length}</span>
              </button>

              {availableStatuses.map((key) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={poFilter === key}
                  className={`proc-filter-pill${poFilter === key ? ' is-active' : ''}`}
                  onClick={() => toggleStatus(key)}
                >
                  {PO_STATUS_META[key].label} <span>{statusCounts[key]}</span>
                </button>
              ))}

              <label className="proc-branch-select" aria-label="Filter cabang">
                <select
                  value={branchFilter}
                  onChange={(event) => setBranchFilter(event.target.value)}
                >
                  <option value="Semua cabang">Semua cabang</option>
                  {branches.map((branchName) => (
                    <option key={branchName} value={branchName}>
                      {branchName}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
              </label>
            </div>
          )}

          {((tab === 'po' && !ordersQuery.isLoading && !ordersQuery.isError) ||
            (tab === 'pr' && !reqQuery.isLoading && !reqQuery.isError)) && (
            <span className="proc-total-summary">
              Total nilai <b>{formatRupiah(visibleTotal)}</b>
            </span>
          )}
        </div>

        {tab === 'po' ? (
          <PoTable
            items={visibleOrders}
            loading={ordersQuery.isLoading}
            error={ordersQuery.error?.message}
            onReceive={(order) => setReceivingOrder(order)}
          />
        ) : (
          <PrTable
            items={filteredReqs}
            loading={reqQuery.isLoading}
            error={reqQuery.error?.message}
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
        remainingQty={receivingOrder ? getRemainingQuantity(receivingOrder) : undefined}
        pending={receiptMutation.isPending}
        onSubmit={(quantity, condition) => {
          if (!receivingOrder) return
          receiptMutation.mutate({
            purchaseOrderId: receivingOrder.id,
            quantity,
            condition,
          })
        }}
      />
    </section>
  )
}