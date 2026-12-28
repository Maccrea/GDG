import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState } from '../../../components/shared/EmptyState'
import { TableSkeleton } from '../../../components/shared/TableSkeleton'
import { formatRupiah, formatWibDate } from '../../../lib/format'
import type { PurchaseRequisition } from '../../../types/models'
import { formatPrRef, getPrStatusMeta } from '../procurement-utils'

const PAGE_SIZE = 10

export type PrEnrichment = {
  supplier?: string
  poId?: string
  total?: number
}

type PrRow = {
  key: string
  primary: PurchaseRequisition
  duplicateCount: number
  supplier?: string
  poId?: string
  total?: number
}

function getDateKey(iso?: string): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date)
}

export function PrTable({
  items,
  loading,
  error,
  enrichmentMap = {},
  groupSimilar = true,
  canOpenApprovals = false,
}: {
  items: PurchaseRequisition[]
  loading: boolean
  error?: string
  enrichmentMap?: Record<string, PrEnrichment>
  groupSimilar?: boolean
  canOpenApprovals?: boolean
}) {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const rows = useMemo<PrRow[]>(() => {
    const sorted = [...items].sort((a, b) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : Number.NaN
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : Number.NaN
      const validA = Number.isFinite(timeA)
      const validB = Number.isFinite(timeB)
      if (validA && validB && timeA !== timeB) return timeB - timeA
      if (validA !== validB) return validA ? -1 : 1
      return formatPrRef(a.id).localeCompare(formatPrRef(b.id), 'id')
    })

    if (!groupSimilar) {
      return sorted.map((item) => {
        const extra = enrichmentMap[item.id]
        return {
          key: item.id,
          primary: item,
          duplicateCount: 1,
          supplier: item.supplier?.trim() || extra?.supplier,
          poId: extra?.poId,
          total: item.total ?? extra?.total,
        }
      })
    }

    const grouped = new Map<string, PrRow>()
    sorted.forEach((item) => {
      const extra = enrichmentMap[item.id]
      const supplier = item.supplier?.trim() || extra?.supplier
      const signature = [
        item.status.trim().toLowerCase(),
        (item.reason ?? '').trim().toLowerCase(),
        supplier ?? '',
        extra?.poId ?? '',
        getDateKey(item.createdAt),
      ].join('|')

      const existing = grouped.get(signature)
      if (existing) {
        existing.duplicateCount += 1
        return
      }

      grouped.set(signature, {
        key: signature || item.id,
        primary: item,
        duplicateCount: 1,
        supplier,
        poId: extra?.poId,
        total: item.total ?? extra?.total,
      })
    })

    return Array.from(grouped.values())
  }, [items, enrichmentMap, groupSimilar])

  const hasValues = useMemo(() => rows.some((row) => row.total != null), [rows])
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const startIdx = (safePage - 1) * PAGE_SIZE
  const visibleRows = rows.slice(startIdx, startIdx + PAGE_SIZE)

  async function handleCopyId(rawId: string, shortRef: string) {
    try {
      await navigator.clipboard.writeText(rawId)
      setCopiedId(rawId)
      toast.success(`ID disalin: ${shortRef}`)
      window.setTimeout(() => {
        setCopiedId((current) => (current === rawId ? null : current))
      }, 1500)
    } catch {
      toast.error('Gagal menyalin ID requisition.')
    }
  }

  if (loading) {
    return (
      <div className="proc-state">
        <TableSkeleton rows={5} />
      </div>
    )
  }

  if (error) {
    return (
      <div className="proc-state">
        <EmptyState title="Purchase requisition gagal dimuat" description={error} />
      </div>
    )
  }

  if (!rows.length) {
    return (
      <div className="proc-state">
        <EmptyState
          title="Belum ada purchase requisition"
          description="Draft rekomendasi dari agen Prima akan muncul di sini."
        />
      </div>
    )
  }

  const collapsedCount = items.length - rows.length

  return (
    <div className="proc-pr-wrap">
      {groupSimilar && collapsedCount > 0 && (
        <div className="proc-pr-note">
          Menampilkan <b>{rows.length}</b> kelompok dari <b>{items.length}</b> requisition —{' '}
          {collapsedCount} pengajuan serupa digabung (sama produk, status, dan tanggal).
        </div>
      )}

      <div className="proc-table-scroll">
        <table className={`proc-table proc-table--static proc-table--pr${hasValues ? ' has-values' : ''}`}>
          <thead>
            <tr>
              <th className="col-pr-ref">Referensi</th>
              <th className="col-pr-supplier">Supplier</th>
              <th className="col-pr-date">Tanggal</th>
              {hasValues && <th className="col-num">Nilai</th>}
              <th className="col-status">Status</th>
              <th className="col-pr-action">Tindak lanjut</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((row) => {
              const item = row.primary
              const meta = getPrStatusMeta(item.status)
              const shortRef = formatPrRef(item.id)
              const isCopied = copiedId === item.id
              const isConverted = item.status.trim().toLowerCase() === 'converted' || Boolean(row.poId)
              const subText = [
                item.reason?.trim() || null,
                item.itemCount !== undefined ? `${item.itemCount} produk` : null,
              ]
                .filter(Boolean)
                .join(' · ')

              return (
                <tr key={row.key}>
                  <td className="proc-cell-main col-pr-ref">
                    <div className="proc-ref-row">
                      <b className="proc-ref-code" title={item.id}>
                        {shortRef}
                      </b>
                      {row.duplicateCount > 1 && (
                        <span
                          className="proc-dup-badge"
                          title={`${row.duplicateCount} pengajuan serupa di tanggal yang sama`}
                        >
                          ×{row.duplicateCount}
                        </span>
                      )}
                      <button
                        type="button"
                        className={`proc-ref-copy${isCopied ? ' is-copied' : ''}`}
                        title={`Salin ID lengkap (${item.id})`}
                        aria-label={`Salin ID ${shortRef}`}
                        onClick={() => void handleCopyId(item.id, shortRef)}
                      >
                        {isCopied ? (
                          <Check size={12} strokeWidth={2.4} />
                        ) : (
                          <Copy size={12} strokeWidth={2} />
                        )}
                      </button>
                    </div>
                    {subText && (
                      <small className="proc-pr-reason" title={subText}>
                        {subText}
                      </small>
                    )}
                  </td>

                  <td className="col-pr-supplier">
                    {row.supplier ? (
                      <span className="proc-pr-supplier-name" title={row.supplier}>
                        {row.supplier}
                      </span>
                    ) : (
                      <span
                        className="proc-pr-supplier-pending"
                        title="Supplier terbaik dihitung otomatis oleh agen Prima lewat skor harga, lead time, reliabilitas, dan MOQ."
                      >
                        {isConverted ? 'Tercatat di PO' : 'Dipilih di Persetujuan'}
                      </span>
                    )}
                  </td>

                  <td className="proc-cell-muted col-pr-date">
                    {item.createdAt ? formatWibDate(item.createdAt) : '—'}
                  </td>

                  {hasValues && (
                    <td className="col-num proc-cell-total">
                      {row.total == null ? '—' : formatRupiah(row.total)}
                    </td>
                  )}

                  <td className="col-status">
                    <span className={`proc-pill tone-${meta.tone}`}>{meta.label}</span>
                  </td>

                  <td className="col-pr-action">
                    {row.poId ? (
                      <button
                        type="button"
                        className="proc-pr-link"
                        onClick={() => navigate(`/procurement/pos/${row.poId}`)}
                      >
                        Lihat PO <ArrowUpRight size={13} />
                      </button>
                    ) : !isConverted && canOpenApprovals ? (
                      <button
                        type="button"
                        className="proc-pr-link"
                        onClick={() => navigate('/approvals')}
                      >
                        Persetujuan <ArrowUpRight size={13} />
                      </button>
                    ) : (
                      <span className="proc-cell-muted">—</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="proc-pagination" aria-label="Navigasi halaman requisition">
          <span className="proc-pagination-info">
            Menampilkan <b>{startIdx + 1}</b>–<b>{Math.min(startIdx + PAGE_SIZE, rows.length)}</b> dari{' '}
            <b>{rows.length}</b> baris
          </span>
          <div className="proc-pagination-actions">
            <button
              type="button"
              className="proc-page-btn"
              disabled={safePage <= 1}
              aria-label="Halaman sebelumnya"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={14} /> Sebelumnya
            </button>
            <span className="proc-page-num">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              className="proc-page-btn"
              disabled={safePage >= totalPages}
              aria-label="Halaman berikutnya"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Berikutnya <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}