import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState } from '../../components/shared/EmptyState'
import { TableSkeleton } from '../../components/shared/TableSkeleton'
import { formatWibDate } from '../../lib/format'
import { useUiStore } from '../../stores/ui-store'
import { useAuthStore } from '../../stores/auth-store'
import { canDo } from '../../lib/permission'
import type { StockTransfer } from '../../types/models'
import { dispatchTransfer, getTransfers, receiveTransfer } from './api'
import { ReceiveTransferDialog } from './components/ReceiveTransferDialog'
import {
  TRANSFER_STATUS_META,
  TRANSFER_STATUS_ORDER,
  getTransferSummary,
  getTransferTotalUnits,
  normalizeTransferStatus,
  sortTransfers,
  type TransferStatusKey,
} from './transfers-utils'
import './transfers.css'

type StatusFilter = 'all' | TransferStatusKey

export function TransfersPage() {
  const queryClient = useQueryClient()
  const storeBranch = useUiStore((state) => state.branch)
  const search = useUiStore((state) => state.search)
  const role = useAuthStore((state) => state.user?.role)
  const canReceiveTransfer = canDo(role, 'transfer:receive')
  const canDispatchTransfer = canDo(role, 'transfer:dispatch')

  const [branchFilter, setBranchFilter] = useState(storeBranch)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [selected, setSelected] = useState<StockTransfer | null>(null)

  useEffect(() => {
    setBranchFilter(storeBranch)
  }, [storeBranch])

  const query = useQuery({ queryKey: ['transfers'], queryFn: () => getTransfers() })

  const mutation = useMutation({
    mutationFn: (id: string) => receiveTransfer(id),
    onSuccess: async (_result, id) => {
      toast.success(`Penerimaan transfer ${id} dicatat.`)
      setSelected(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['transfers'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
      ])
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : 'Transfer gagal diperbarui.'),
  })

  const dispatchMutation = useMutation({
    mutationFn: (id: string) => dispatchTransfer(id),
    onSuccess: async (_result, id) => {
      toast.success(`Transfer ${id} dikirim (dalam perjalanan).`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['transfers'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
        queryClient.invalidateQueries({ queryKey: ['me-tasks'] }),
      ])
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : 'Pengiriman transfer gagal.'),
  })

  const allRows = useMemo(() => query.data ?? [], [query.data])
  const keyword = search.trim().toLowerCase()

  const branches = useMemo(
    () =>
      Array.from(
        new Set(
          allRows
            .flatMap((row) => [row.toBranch, row.fromBranch])
            .filter(Boolean),
        ),
      ).sort((a, b) => a.localeCompare(b, 'id')),
    [allRows],
  )

  const branchAndSearchRows = useMemo(
    () =>
      allRows
        .filter(
          (row) =>
            branchFilter === 'Semua cabang' ||
            row.toBranch === branchFilter ||
            row.fromBranch === branchFilter,
        )
        .filter((row) => {
          if (!keyword) return true
          const itemsText = row.items.map((item) => `${item.product} ${item.sku}`).join(' ')
          return `${row.id} ${row.fromBranch} ${row.toBranch} ${row.status} ${itemsText}`
            .toLowerCase()
            .includes(keyword)
        }),
    [allRows, branchFilter, keyword],
  )

  const statusCounts = useMemo(() => {
    const counts: Record<TransferStatusKey, number> = {
      in_transit: 0,
      packed: 0,
      picking: 0,
      approved: 0,
      proposed: 0,
      received: 0,
      cancelled: 0,
    }
    branchAndSearchRows.forEach((row) => {
      counts[normalizeTransferStatus(row.status)] += 1
    })
    return counts
  }, [branchAndSearchRows])

  const rows = useMemo(() => {
    const filtered =
      statusFilter === 'all'
        ? branchAndSearchRows
        : branchAndSearchRows.filter(
            (row) => normalizeTransferStatus(row.status) === statusFilter,
          )
    return sortTransfers(filtered)
  }, [branchAndSearchRows, statusFilter])

  const availableStatuses = TRANSFER_STATUS_ORDER.filter((key) => statusCounts[key] > 0)
  const totalUnits = useMemo(
    () => rows.reduce((sum, row) => sum + getTransferTotalUnits(row), 0),
    [rows],
  )

  const toggleStatus = (key: TransferStatusKey) => {
    setStatusFilter((prev) => (prev === key ? 'all' : key))
  }

  return (
    <section className="trf-page">
      <div className="trf-card">
        <div className="trf-head">
          <div>
            <h2>Transfer gudang ke cabang</h2>
            <p>Staf Gudang mengirim transfer; Staf Toko mengonfirmasi barang tiba sehingga stok cabang bertambah.</p>
          </div>
          {!query.isLoading && !query.isError && rows.length > 0 && (
            <span className="trf-summary-badge">
              {rows.length} pengiriman · <b>{totalUnits} unit</b>
            </span>
          )}
        </div>

        {/* Bar proporsi status — setara Inventory & Pengadaan */}
        {!query.isLoading && !query.isError && branchAndSearchRows.length > 0 && (
          <div className="trf-ratio-bar" role="group" aria-label="Proporsi status transfer">
            {availableStatuses.map((key) => {
              const count = statusCounts[key]
              const meta = TRANSFER_STATUS_META[key]
              const dimmed = statusFilter !== 'all' && statusFilter !== key
              return (
                <button
                  key={key}
                  type="button"
                  className={`trf-ratio-seg st-${key}${dimmed ? ' is-dimmed' : ''}`}
                  style={{ flexGrow: count }}
                  title={`${meta.label}: ${count} transfer`}
                  aria-label={`${meta.label}: ${count} transfer`}
                  onClick={() => toggleStatus(key)}
                />
              )
            })}
          </div>
        )}

        {/* Filter pill status + dropdown cabang */}
        <div className="trf-filters" role="tablist" aria-label="Filter status transfer">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'all'}
            className={`trf-filter-pill${statusFilter === 'all' ? ' is-active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            Semua <span>{branchAndSearchRows.length}</span>
          </button>

          {availableStatuses.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={statusFilter === key}
              className={`trf-filter-pill${statusFilter === key ? ' is-active' : ''}`}
              onClick={() => toggleStatus(key)}
            >
              {TRANSFER_STATUS_META[key].label} <span>{statusCounts[key]}</span>
            </button>
          ))}

          <label className="trf-branch-select" aria-label="Filter cabang">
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

        {query.isLoading && (
          <div className="trf-state">
            <TableSkeleton rows={4} />
          </div>
        )}

        {query.isError && (
          <div className="trf-state">
            <EmptyState title="Transfer gagal dimuat" description={query.error.message} />
          </div>
        )}

        {!query.isLoading && !query.isError && rows.length === 0 && (
          <div className="trf-state">
            <EmptyState
              title="Belum ada transfer"
              description="Ubah filter status, kata pencarian, atau pilih cabang lain."
            />
          </div>
        )}

        {!query.isLoading && !query.isError && rows.length > 0 && (
          <div className="trf-table-scroll">
            <table className="trf-table">
              <thead>
                <tr>
                  <th>Referensi</th>
                  <th>Barang</th>
                  <th>Estimasi</th>
                  <th className="col-status">Status</th>
                  <th className="col-action" aria-label="Aksi" />
                </tr>
              </thead>
              <tbody>
                {rows.map((transfer) => {
                  const statusKey = normalizeTransferStatus(transfer.status)
                  const meta = TRANSFER_STATUS_META[statusKey]
                  const summary = getTransferSummary(transfer)

                  return (
                    <tr key={transfer.id}>
                      <td className="trf-cell-main">
                        <b>{transfer.id}</b>
                        <small>
                          {transfer.fromBranch} ke {transfer.toBranch}
                        </small>
                      </td>
                      <td className="trf-cell-item">
                        <b>{summary.title}</b>
                        <small>{summary.meta}</small>
                      </td>
                      <td className="trf-cell-muted">
                        {transfer.expectedAt ? formatWibDate(transfer.expectedAt) : '—'}
                      </td>
                      <td className="col-status">
                        <span className={`trf-pill tone-${meta.tone}`}>{meta.label}</span>
                      </td>
                      <td className="col-action">
                        {meta.canReceive && (
                          <button
                            type="button"
                            className="trf-row-btn"
                            disabled={!canReceiveTransfer}
                            onClick={() => {
                              if (!canReceiveTransfer) {
                                toast.info('Konfirmasi penerimaan transfer dilakukan Staf Toko (store_staff).')
                                return
                              }
                              setSelected(transfer)
                            }}
                          >
                            Konfirmasi diterima
                          </button>
                        )}
                        {meta.canDispatch && (
                          <button
                            type="button"
                            className="trf-row-btn"
                            disabled={!canDispatchTransfer || dispatchMutation.isPending}
                            onClick={() => {
                              if (!canDispatchTransfer) {
                                toast.info('Pengiriman transfer dilakukan Staf Gudang (warehouse_staff).')
                                return
                              }
                              dispatchMutation.mutate(transfer.id)
                            }}
                          >
                            Kirim transfer
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ReceiveTransferDialog
        transfer={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
        pending={mutation.isPending}
        onConfirm={() => selected && mutation.mutate(selected.id)}
      />
    </section>
  )
}