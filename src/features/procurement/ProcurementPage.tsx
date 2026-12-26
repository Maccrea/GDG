import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { formatRupiah } from '../../lib/format'
import { useUiStore } from '../../stores/ui-store'
import { useAuthStore } from '../../stores/auth-store'
import { canDo } from '../../lib/permission'
import type { PurchaseOrder } from '../../types/models'
import { getPurchaseOrder, getPurchaseOrders, getPurchaseRequisitions, receiveGoods } from './api'
import { GoodsReceiptDialog } from './components/GoodsReceiptDialog'
import { PoTable } from './components/PoTable'
import { PrTable } from './components/PrTable'
import {
  PO_STATUS_META,
  PO_STATUS_ORDER,
  normalizePoStatus,
  sortPurchaseOrders,
  type PoStatusKey,
} from './procurement-utils'
import './procurement.css'

type ActiveTab = 'po' | 'pr'
type PoFilter = 'all' | PoStatusKey

export function ProcurementPage() {
  const queryClient = useQueryClient()
  const search = useUiStore((state) => state.search)
  const role = useAuthStore((state) => state.user?.role)
  const canReceivePo = canDo(role, 'po:receive')

  const [tab, setTab] = useState<ActiveTab>('po')
  const [supplierFilter, setSupplierFilter] = useState('all')
  const [poFilter, setPoFilter] = useState<PoFilter>('all')
  const [receivingOrder, setReceivingOrder] = useState<PurchaseOrder | null>(null)

  const ordersQuery = useQuery({ queryKey: ['purchase-orders'], queryFn: () => getPurchaseOrders() })
  const reqQuery = useQuery({
    queryKey: ['purchase-requisitions'],
    queryFn: () => getPurchaseRequisitions(),
  })

  const receiptMutation = useMutation({
    mutationFn: receiveGoods,
    onSuccess: async (result, variables) => {
      toast.success(
        result.discrepancy?.approval_id
          ? `Penerimaan ${variables.purchaseOrderId} tersimpan; selisih menunggu persetujuan.`
          : `Penerimaan barang untuk ${variables.purchaseOrderId} tersimpan.`,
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
      toast.info('Pencatatan penerimaan barang PO dilakukan Staf Gudang (warehouse_staff).')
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
        .filter((item) =>
          !keyword
            ? true
            : `${item.id} ${item.supplier} ${item.deliveryLocation} ${item.status}`
                .toLowerCase()
                .includes(keyword),
        ),
    [allOrders, supplierFilter, keyword],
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
  const visibleTotal = useMemo(
    () => {
      if (tab === 'po') return visibleOrders.reduce((sum, item) => sum + item.total, 0)
      if (!filteredReqs.length || filteredReqs.some((item) => item.total === undefined)) return undefined
      return filteredReqs.reduce((sum, item) => sum + (item.total ?? 0), 0)
    },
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

        {/* Filter pill status + dropdown supplier + total nilai ringkas */}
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

              <label className="proc-supplier-select" aria-label="Filter supplier">
                <select
                  value={supplierFilter}
                  onChange={(event) => setSupplierFilter(event.target.value)}
                >
                  <option value="all">Semua supplier</option>
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
              </label>
            </div>
          )}

          {visibleTotal !== undefined &&
            ((tab === 'po' && !ordersQuery.isLoading && !ordersQuery.isError) ||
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
            onReceive={(order) => void openReceiptDialog(order)}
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