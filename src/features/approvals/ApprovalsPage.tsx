import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { toast } from 'sonner'
import type { Approval } from '../../types/models'
import { approve, getApprovals, modifyApproval, rejectApproval } from './api'
import { ApprovalCard } from './components/ApprovalCard'
import { EmptyState } from '../../components/shared/EmptyState'
import { TableSkeleton } from '../../components/shared/TableSkeleton'
import { useUiStore } from '../../stores/ui-store'
import { useAuthStore } from '../../stores/auth-store'
import { canDo } from '../../lib/permission'
import { alertRoleRequired } from '../../lib/role-alert'
import './approvals.css'

type FilterKey = 'all' | 'po' | 'transfer' | 'adjustment'

export function ApprovalsPage({
  approvals: suppliedApprovals,
  onDecision: suppliedDecision,
  onEvidence,
  compact = false,
}: {
  approvals?: Approval[]
  onDecision?: (id: string, decision: Approval['status'], note?: string, payload?: Record<string, unknown>) => void
  onEvidence?: () => void
  compact?: boolean
}) {
  const [filter, setFilter] = useState<FilterKey>('all')
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ['approvals'],
    queryFn: () => getApprovals(),
    enabled: suppliedApprovals === undefined,
  })
  const evidenceToggle = useUiStore((state) => state.setEvidenceOpen)
  const role = useAuthStore((state) => state.user?.role)
  const canDecideApproval = canDo(role, 'approval:decide')

  const mutation = useMutation({
    mutationFn: async ({
      id,
      decision,
      note,
      payload,
    }: {
      id: string
      decision: Approval['status']
      note?: string
      payload?: Record<string, unknown>
    }) => {
      if (decision === 'approved') return approve(id)
      if (decision === 'modified') return modifyApproval(id, note ?? '', payload)
      if (decision === 'rejected') return rejectApproval(id, note ?? '')
      throw new Error('Keputusan tidak valid.')
    },
    onSuccess: async (_result, variables) => {
      toast.success(
        variables.decision === 'approved'
          ? 'Usulan disetujui.'
          : variables.decision === 'modified'
            ? 'Usulan diperbarui dan dikirim.'
            : 'Usulan ditolak.',
      )
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['approvals'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['purchase-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['purchase-requisitions'] }),
        queryClient.invalidateQueries({ queryKey: ['transfers'] }),
        queryClient.invalidateQueries({ queryKey: ['audit-logs'] }),
      ])
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : 'Keputusan tidak berhasil disimpan.'),
  })

  const approvals = suppliedApprovals ?? query.data ?? []
  const decide =
    canDecideApproval
      ? suppliedDecision ??
        ((id: string, decision: Approval['status'], note?: string, payload?: Record<string, unknown>) => {
          if (decision === 'rejected' && !note?.trim()) {
            toast.error('Alasan penolakan wajib diisi.')
            return
          }
          mutation.mutate({ id, decision, note, payload })
        })
      : () => alertRoleRequired(['ops_manager', 'procurement_staff'], { action: 'approval:decide' })
  const showEvidence = onEvidence ?? (() => evidenceToggle(true))

  const pending = approvals.filter((item) => item.status === 'pending')
  const poCount = pending.filter((item) => item.type === 'purchase_order').length
  const transferCount = pending.filter((item) => item.type === 'stock_transfer').length
  const adjustmentCount = pending.filter((item) => item.type === 'stock_adjustment').length
  const filtered =
    filter === 'all'
      ? pending
      : filter === 'po'
        ? pending.filter((item) => item.type === 'purchase_order')
        : filter === 'transfer'
          ? pending.filter((item) => item.type === 'stock_transfer')
          : pending.filter((item) => item.type === 'stock_adjustment')
  const visible = compact ? pending.slice(0, 2) : filtered

  return (
    <section className={`ap-page ${compact ? 'ap-page--compact' : ''}`} id="approval-queue">
      {!compact && !query.isLoading && !query.isError && pending.length > 1 && (
        <div className="ap-toolbar">
          <span className="ap-toolbar-count">{pending.length} usulan menunggu keputusan</span>
          {[poCount, transferCount, adjustmentCount].filter((count) => count > 0).length > 1 && (
            <div className="ap-filters" role="tablist" aria-label="Filter jenis usulan">
              {(
                [
                  ['all', `Semua (${pending.length})`],
                  ['po', `PO (${poCount})`],
                  ['transfer', `Transfer (${transferCount})`],
                  ['adjustment', `Penyesuaian stok (${adjustmentCount})`],
                ] as const
              ).filter(([key]) =>
                key === 'all' ||
                (key === 'po' && poCount > 0) ||
                (key === 'transfer' && transferCount > 0) ||
                (key === 'adjustment' && adjustmentCount > 0),
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  className={`ap-filter-pill ${filter === key ? 'is-active' : ''}`}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!canDecideApproval && !compact && pending.length > 0 && (
        <button
          type="button"
          className="ap-role-note is-role-locked"
          aria-disabled="true"
          onClick={() => alertRoleRequired(['ops_manager', 'procurement_staff'], { action: 'approval:decide' })}
        >
          Hanya Manajer Operasional atau Staf Procurement yang dapat memutuskan Setuju, Ubah, atau Tolak.
        </button>
      )}

      {query.isLoading && !suppliedApprovals && <TableSkeleton rows={2} />}

      {query.isError && !suppliedApprovals && (
        <EmptyState title="Persetujuan gagal dimuat" description={query.error.message} />
      )}

      {!query.isLoading && !query.isError && pending.length === 0 && (
        <div className="ap-empty">
          <span className="ap-empty-icon" aria-hidden="true">
            <Check size={18} strokeWidth={2.5} />
          </span>
          <div>
            <b>Semua sudah ditinjau</b>
            <p>Jalankan analisis di Beranda untuk rekomendasi baru.</p>
          </div>
        </div>
      )}

      {!query.isLoading && !query.isError && pending.length > 0 && visible.length === 0 && (
        <div className="ap-empty">
          <div>
            <b>Tidak ada usulan pada kategori ini</b>
            <p>Coba ganti filter untuk melihat usulan lainnya.</p>
          </div>
          <button
            type="button"
            className="ap-btn ap-btn--outline ap-btn--end"
            onClick={() => setFilter('all')}
          >
            Tampilkan semua
          </button>
        </div>
      )}

      {!query.isLoading && !query.isError && visible.length > 0 && (
        <div className="ap-list">
          {visible.map((approval) => (
            <ApprovalCard
              key={approval.id}
              approval={approval}
              disabled={!canDecideApproval || (mutation.isPending && mutation.variables?.id === approval.id)}
              onDecision={decide}
              onEvidence={showEvidence}
            />
          ))}
        </div>
      )}
    </section>
  )
}