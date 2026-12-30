import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState } from '../../components/shared/EmptyState'
import { FilterDropdown } from '../../components/shared/FilterDropdown'
import { formatWibDate } from '../../lib/format'
import { canDo } from '../../lib/permission'
import { alertRoleRequired } from '../../lib/role-alert'
import { useAuthStore } from '../../stores/auth-store'
import { useUiStore } from '../../stores/ui-store'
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

type StockTransferRow = StockTransfer & {
  backendId?: string
  createdAt?: string
  toBranchId?: string | null
}

function formatTransferRef(rawId: string): string {
  if (/^tr-\d+$/i.test(rawId)) return rawId.toUpperCase()
  const compact = rawId.replace(/-/g, '').slice(0, 6).toUpperCase()
  return `TR-${compact}`
}

function getShortBranch(locationName?: string | null): string {
  if (!locationName) return '—'
  return locationName.split(' - ')[0].trim()
}

function matchesBranchFilter(value: string | undefined, selectedBranch: string): boolean {
  if (selectedBranch === 'Semua cabang') return true
  if (!value) return false
  return value === selectedBranch || value.startsWith(`${selectedBranch} - `)
}

function TransfersTableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="trf-table-scroll trf-skeleton-wrap" aria-busy="true" aria-label="Memuat tabel transfer">
      <table className="trf-table trf-skeleton-table">
        <thead>
          <tr>
            <th>Referensi</th>
            <th>Barang</th>
            <th>Estimasi</th>
            <th className="col-status">Status</th>
            <th className="col-action">Aksi</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }).map((_, idx) => (
            <tr className="trf-skel-row" key={idx}>
              <td>
                <span className="trf-skel-bar" style={{ width: 92, height: 14 }} />
                <span className="trf-skel-bar" style={{ width: 176, height: 11, marginTop: 6 }} />
              </td>
              <td>
                <span className="trf-skel-bar" style={{ width: '72%', height: 14 }} />
                <span className="trf-skel-bar" style={{ width: '48%', height: 11, marginTop: 6 }} />
              </td>
              <td>
                <span className="trf-skel-bar" style={{ width: 94, height: 13 }} />
              </td>
              <td className="col-status">
                <span className="trf-skel-pill" style={{ width: 92, height: 24 }} />
              </td>
              <td className="col-action">
                <span className="trf-skel-pill" style={{ width: 124, height: 34, marginLeft: 'auto' }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function TransfersPage() {
  const queryClient = useQueryClient()
  const storeBranch = useUiStore((state) => state.branch)
  const search = useUiStore((state) => state.search)
  const user = useAuthStore((state) => state.user)
  const role = user?.role
  const isStoreStaff = role === 'store_staff'
  const userBranchId =
    (user as { branchId?: string | null; branch_id?: string | null } | null)?.branchId ??
    (user as { branchId?: string | null; branch_id?: string | null } | null)?.branch_id ??
    null

  const canReceiveTransfer = canDo(role, 'transfer:receive')
  const canDispatchTransfer = canDo(role, 'transfer:dispatch')

  const [branchFilter, setBranchFilter] = useState(storeBranch)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [selected, setSelected] = useState<StockTransferRow | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    setBranchFilter(storeBranch)
  }, [storeBranch])

  const query = useQuery({ queryKey: ['transfers'], queryFn: () => getTransfers() })

  const mutation = useMutation({
    mutationFn: (id: string) => receiveTransfer(id),
    onSuccess: async (_result, id) => {
      toast.success(`Penerimaan transfer ${formatTransferRef(id)} dicatat.`)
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
      toast.success(`Transfer ${formatTransferRef(id)} dikirim (dalam perjalanan).`)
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

  const allRows = useMemo(() => (query.data ?? []) as StockTransferRow[], [query.data])
  const loadingTransfers = query.isLoading
  const errorTransfers = query.error
  const keyword = search.trim().toLowerCase()

  const branches = useMemo(() => {
    const names = allRows
      .flatMap((row) => [getShortBranch(row.toBranch), getShortBranch(row.fromBranch)])
      .filter((name) => name && name !== '—' && name.toLowerCase() !== 'gudang pusat')
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b, 'id'))
  }, [allRows])

  const branchAndSearchRows = useMemo(
    () =>
      allRows
        .filter((row) => {
          if (isStoreStaff) return true
          return (
            matchesBranchFilter(row.toBranch, branchFilter) ||
            matchesBranchFilter(row.fromBranch, branchFilter)
          )
        })
        .filter((row) => {
          if (!keyword) return true
          const shortRef = formatTransferRef(row.id)
          const itemsText = row.items.map((item) => `${item.product} ${item.sku}`).join(' ')
          return `${row.id} ${shortRef} ${row.fromBranch} ${row.toBranch} ${row.status} ${itemsText}`
            .toLowerCase()
            .includes(keyword)
        }),
    [allRows, branchFilter, isStoreStaff, keyword],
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
    return sortTransfers(filtered) as StockTransferRow[]
  }, [branchAndSearchRows, statusFilter])

  const availableStatuses = TRANSFER_STATUS_ORDER.filter((key) => statusCounts[key] > 0)
  const totalUnits = useMemo(
    () => rows.reduce((sum, row) => sum + getTransferTotalUnits(row), 0),
    [rows],
  )
  const hasAnyEta = useMemo(() => rows.some((row) => Boolean(row.expectedAt)), [rows])

  const toggleStatus = (key: TransferStatusKey) => {
    setStatusFilter((prev) => (prev === key ? 'all' : key))
  }

  async function handleCopyId(id: string) {
    try {
      await navigator.clipboard.writeText(id)
      setCopiedId(id)
      toast.success(`ID disalin: ${formatTransferRef(id)}`)
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current))
      }, 1500)
    } catch {
      toast.error('Gagal menyalin ID transfer.')
    }
  }

  return (
    <section className="trf-page">
      <div className="trf-card">
        <div className="trf-head">
          <div>
            <h2>Transfer gudang ke cabang</h2>
            <p>
              Staf Gudang mengirim transfer; Staf Toko cabang tujuan mengonfirmasi barang tiba
              sehingga stok cabang bertambah.
            </p>
          </div>
          {!loadingTransfers && !errorTransfers && rows.length > 0 && (
            <span className="trf-summary-badge">
              {rows.length} pengiriman · <b>{totalUnits} unit</b>
            </span>
          )}
        </div>

        {!loadingTransfers && !errorTransfers && branchAndSearchRows.length > 0 && (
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

          {!isStoreStaff && (
            <FilterDropdown
              value={branchFilter}
              options={[
                { value: 'Semua cabang', label: 'Semua cabang' },
                ...branches.map((branchName) => ({ value: branchName, label: branchName })),
              ]}
              onChange={setBranchFilter}
              ariaLabel="Filter cabang"
            />
          )}
        </div>

        {loadingTransfers && <TransfersTableSkeleton rows={4} />}

        {errorTransfers && (
          <div className="trf-state">
            <EmptyState title="Transfer gagal dimuat" description={errorTransfers.message} />
          </div>
        )}

        {!loadingTransfers && !errorTransfers && rows.length === 0 && (
          <div className="trf-state">
            <EmptyState
              title="Belum ada transfer"
              description={
                isStoreStaff
                  ? 'Belum ada transfer masuk untuk cabang Anda saat ini.'
                  : 'Ubah filter status, kata pencarian, atau pilih cabang lain.'
              }
            />
          </div>
        )}

        {!loadingTransfers && !errorTransfers && rows.length > 0 && (
          <div className="trf-table-scroll">
            <table className="trf-table">
              <thead>
                <tr>
                  <th>Referensi</th>
                  <th>Barang</th>
                  <th>{hasAnyEta ? 'Estimasi' : 'Dibuat'}</th>
                  <th className="col-status">Status</th>
                  <th className="col-action">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((transfer) => {
                  const statusKey = normalizeTransferStatus(transfer.status)
                  const meta = TRANSFER_STATUS_META[statusKey]
                  const summary = getTransferSummary(transfer)
                  const shortRef = formatTransferRef(transfer.id)
                  const targetBranch = getShortBranch(transfer.toBranch)
                  const displayDate = transfer.expectedAt ?? transfer.createdAt
                  const targetId = transfer.backendId ?? transfer.id

                  const isBranchAllowed =
                    !userBranchId || !transfer.toBranchId || userBranchId === transfer.toBranchId
                  const allowReceive = canReceiveTransfer && isBranchAllowed
                  const isDispatchingThis =
                    dispatchMutation.isPending && dispatchMutation.variables === targetId

                  return (
                    <tr key={targetId}>
                      <td className="trf-cell-main">
                        <div className="trf-ref-row">
                          <b className="trf-ref-code" title={transfer.id}>
                            {shortRef}
                          </b>
                          <button
                            type="button"
                            className="trf-ref-copy"
                            title={`Salin ID lengkap (${transfer.id})`}
                            aria-label={`Salin ID ${shortRef}`}
                            onClick={() => void handleCopyId(transfer.id)}
                          >
                            {copiedId === transfer.id ? (
                              <Check size={12} strokeWidth={2.4} />
                            ) : (
                              <Copy size={12} strokeWidth={2} />
                            )}
                          </button>
                        </div>
                        <small>
                          {transfer.fromBranch} → {transfer.toBranch}
                        </small>
                      </td>
                      <td className="trf-cell-item">
                        <b>{summary.title}</b>
                        <small>{summary.meta}</small>
                      </td>
                      <td className="trf-cell-muted">
                        {displayDate ? formatWibDate(displayDate) : '—'}
                        {hasAnyEta && !transfer.expectedAt && transfer.createdAt && (
                          <small className="trf-date-sub">Dibuat</small>
                        )}
                      </td>
                      <td className="col-status">
                        <span className={`trf-pill tone-${meta.tone}`}>{meta.label}</span>
                      </td>
                      <td className="col-action">
                        {meta.canReceive ? (
                          allowReceive ? (
                            <button
                              type="button"
                              className="trf-row-btn"
                              disabled={mutation.isPending}
                              onClick={() => setSelected(transfer)}
                            >
                              Konfirmasi diterima
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="trf-action-hint is-role-locked"
                              aria-disabled="true"
                              title={`Hanya Staf Toko (${targetBranch}) yang bisa mengonfirmasi penerimaan transfer ini.`}
                              onClick={() =>
                                alertRoleRequired(['store_staff'], {
                                  action: 'transfer:receive',
                                  message: `Konfirmasi penerimaan hanya dapat dilakukan Staf Toko cabang tujuan (${targetBranch}).`,
                                })
                              }
                            >
                              <b>Menunggu Staf Toko</b>
                              <small>{targetBranch}</small>
                            </button>
                          )
                        ) : meta.canDispatch ? (
                          canDispatchTransfer ? (
                            <button
                              type="button"
                              className="trf-row-btn"
                              disabled={isDispatchingThis}
                              onClick={() => dispatchMutation.mutate(targetId)}
                            >
                              {isDispatchingThis ? 'Mengirim…' : 'Kirim transfer'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="trf-action-hint is-role-locked"
                              aria-disabled="true"
                              title="Hanya Staf Gudang (warehouse_staff) yang bisa mengirim transfer ini."
                              onClick={() =>
                                alertRoleRequired(['warehouse_staff'], {
                                  action: 'transfer:dispatch',
                                  message: 'Pengiriman transfer hanya dapat dilakukan Staf Gudang.',
                                })
                              }
                            >
                              <b>Menunggu Staf Gudang</b>
                              <small>Gudang Pusat</small>
                            </button>
                          )
                        ) : statusKey === 'received' ? (
                          <span className="trf-action-hint is-done">Selesai</span>
                        ) : (
                          <span className="trf-action-hint">—</span>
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
        onConfirm={() =>
          selected && mutation.mutate(selected.backendId ?? selected.id)
        }
      />
    </section>
  )
}