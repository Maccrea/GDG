import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Send, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState } from '../../components/shared/EmptyState'
import { FilterDropdown } from '../../components/shared/FilterDropdown'
import { getRuns } from '../runs-history/api'
import { getBriefByRun, getBriefItem, sendBriefSummary } from './api'
import { groupBriefByCategory, readBriefPlan, type BriefPlanView } from './brief-utils'
import { useAuthStore } from '../../stores/auth-store'
import { useUiStore } from '../../stores/ui-store'
import { canDo } from '../../lib/permission'
import { formatRupiah } from '../../lib/format'
import type { BriefItem } from '../../types/agent'
import './brief.css'

const PLAN_TONE: Record<BriefPlanView['kind'], string> = {
  transfer: 'tone-transfer',
  purchase_order: 'tone-po',
  shelf: 'tone-shelf',
  adjustment: '',
  unknown: '',
}

function planSummary(plan: BriefPlanView): string {
  const parts: string[] = [plan.label]
  if (plan.qty !== undefined) parts.push(`${plan.qty} unit`)
  if (plan.kind === 'transfer' && (plan.fromName || plan.toName)) {
    parts.push(`${plan.fromName ?? '?'} → ${plan.toName ?? '?'}`)
  }
  if (plan.kind === 'purchase_order' && plan.supplierName) parts.push(plan.supplierName)
  if (plan.cost !== undefined && plan.cost > 0) parts.push(formatRupiah(plan.cost))
  if (plan.leadTimeDays !== undefined) parts.push(`lead time ${plan.leadTimeDays} hari`)
  return parts.join(' · ')
}

export function BriefPage() {
  const user = useAuthStore((state) => state.user)
  const activeRunId = useUiStore((state) => state.activeRunId)
  const canSendTelegram = canDo(user?.role, 'telegram:send')
  const [selectedRunId, setSelectedRunId] = useState<string | null>(activeRunId)
  const [openItemId, setOpenItemId] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (activeRunId) setSelectedRunId(activeRunId)
  }, [activeRunId])

  const runsQuery = useQuery({ queryKey: ['runs'], queryFn: () => getRuns({ limit: 30 }) })
  const runs = useMemo(() => runsQuery.data ?? [], [runsQuery.data])
  const effectiveRunId = useMemo(() => {
    if (selectedRunId) return selectedRunId
    return runs.find((run) => run.brief)?.id ?? runs[0]?.id ?? null
  }, [runs, selectedRunId])

  const briefQuery = useQuery({
    queryKey: ['brief', effectiveRunId],
    queryFn: () => getBriefByRun(effectiveRunId as string),
    enabled: Boolean(effectiveRunId),
  })
  const brief = briefQuery.data

  const itemDetailQuery = useQuery({
    queryKey: ['brief-item', openItemId],
    queryFn: () => getBriefItem(openItemId as string),
    enabled: Boolean(openItemId),
  })

  const briefItems = useMemo(() => brief?.items ?? [], [brief?.items])
  const grouped = useMemo(() => groupBriefByCategory(briefItems), [briefItems])
  const conflictCount = briefItems.filter((item) => item.conflict).length
  const isLoadingBrief = runsQuery.isLoading || (Boolean(effectiveRunId) && briefQuery.isLoading)

  const handleSendTelegram = async () => {
    if (!effectiveRunId) return
    setSending(true)
    try {
      const result = await sendBriefSummary(effectiveRunId)
      if (result.status === 'failed') {
        toast.error('Ringkasan Brief gagal dikirim ke Telegram.')
      } else {
        toast.success('Ringkasan Brief dikirim ke Telegram.')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal mengirim Brief ke Telegram.')
    } finally {
      setSending(false)
    }
  }

  const renderItemDetail = (item: BriefItem) => {
    if (openItemId !== item.id) return null
    const remote = itemDetailQuery.data ?? item
    const plan = readBriefPlan(remote.plan)
    const evidence = remote.evidence ?? item.evidence ?? []
    return (
      <div className="brief-evidence">
        <b>Rencana aksi</b>
        <span>{planSummary(plan)}</span>
        {remote.conflictNote && (
          <>
            <b>Catatan konflik</b>
            <span>{remote.conflictNote}</span>
          </>
        )}
        <b>Evidence</b>
        {evidence.length === 0 ? (
          <span>Belum ada bukti pendukung.</span>
        ) : (
          <ul className="brief-evidence-list">
            {evidence.map((entry, index) => (
              <li className="brief-evidence-item" key={`${remote.id}-ev-${index}`}>
                {entry.tool && <code className="brief-evidence-tool">{entry.tool}</code>}
                <span className="brief-evidence-summary">
                  {entry.summary || 'Bukti dari tool tercatat.'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  return (
    <section className="brief-page">
      <div className="brief-head">
        <div>
          <h2>Brief Manager</h2>
          <p>
            Ringkasan hasil sintesis AI Manager per kategori produk &amp; cabang: rencana aksi, konflik
            kebutuhan pasokan, dan evidence pendukung.
          </p>
        </div>
        <div className="brief-actions">
          <FilterDropdown
            value={effectiveRunId ?? ''}
            options={
              runs.length === 0
                ? [{ value: '', label: runsQuery.isLoading ? 'Memuat run…' : 'Belum ada run' }]
                : runs.map((run) => ({
                    value: run.id,
                    label: `${run.goal.slice(0, 48) || run.id} · ${run.status}`,
                  }))
            }
            onChange={(runId) => {
              setSelectedRunId(runId || null)
              setOpenItemId(null)
            }}
            ariaLabel="Pilih run"
            variant="brief"
            menuFullWidth
          />
          {canSendTelegram && effectiveRunId && (
            <button
              type="button"
              className="brief-btn is-primary"
              disabled={sending}
              onClick={() => void handleSendTelegram()}
            >
              {sending ? <Loader2 size={14} className="brief-spin" /> : <Send size={14} />}
              Kirim ringkasan ke Telegram
            </button>
          )}
        </div>
      </div>

      {isLoadingBrief && (
        <>
          <div className="brief-card brief-skel" aria-busy="true" aria-label="Memuat ringkasan brief">
            <i className="sk sk-title" />
            <i className="sk sk-line w-80" />
            <i className="sk sk-line w-60" />
            <div className="brief-skel-box" />
          </div>
          <div className="brief-card brief-skel" aria-busy="true" aria-label="Memuat rekomendasi kategori">
            <i className="sk sk-title w-40" />
            <i className="sk sk-line w-65" />
            <div className="brief-skel-cat" />
            <div className="brief-skel-item" />
            <div className="brief-skel-item" />
            <div className="brief-skel-item" />
          </div>
        </>
      )}

      {!isLoadingBrief && !effectiveRunId && (
        <div className="brief-card">
          <EmptyState
            title="Belum ada Brief"
            description="Jalankan analisis dari Beranda (Manajer Operasional) agar AI Manager menyusun Brief."
          />
        </div>
      )}

      {!isLoadingBrief && effectiveRunId && briefQuery.isError && (
        <div className="brief-card">
          <EmptyState title="Brief gagal dimuat" description={briefQuery.error.message} />
        </div>
      )}

      {!isLoadingBrief && effectiveRunId && brief && (
        <>
          <div className="brief-card">
            <h3>{brief.title || 'Brief analisis'}</h3>
            <p>
              {brief.summary ||
                `${brief.items?.length ?? 0} item rekomendasi dari ${grouped.length} kategori produk.`}
              {conflictCount > 0 ? ` · ${conflictCount} item memuat konflik.` : ''}
            </p>
            {brief.conflicts.length > 0 ? (
              <ul className="brief-conflict-list">
                {brief.conflicts.map((conflict) => (
                  <li key={conflict.id}>
                    <b>{conflict.title}</b>
                    {conflict.detail}
                    {conflict.resolution && <em> Resolusi: {conflict.resolution}</em>}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Tidak ada konflik antar divisi pada run ini.</p>
            )}
          </div>

          <div className="brief-card">
            <h3>Rekomendasi per kategori</h3>
            <p>
              Mitigasi hierarkis: isi ulang rak dari backroom → transfer antar cabang/gudang → usul PO
              supplier.
            </p>
            {grouped.length === 0 ? (
              <EmptyState title="Brief kosong" description="AI Manager belum menghasilkan item untuk run ini." />
            ) : (
              grouped.map(({ category, items }) => (
                <div className="brief-category" key={category}>
                  <div className="brief-category-head">
                    <span>{category}</span>
                    <small>{items.length} item</small>
                  </div>
                  <ul className="brief-item-list">
                    {items.map((item) => {
                      const plan = readBriefPlan(item.plan)
                      const open = openItemId === item.id
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            className="brief-item"
                            aria-expanded={open}
                            onClick={() => setOpenItemId(open ? null : item.id)}
                          >
                            <span className="brief-item-copy">
                              <b>{item.productName ?? 'Produk'}</b>
                              <small>
                                {item.branchName ?? 'Semua cabang'} · {planSummary(plan)}
                              </small>
                            </span>
                            <span className="brief-item-tags">
                              <span className={`brief-tag ${PLAN_TONE[plan.kind]}`}>{plan.label}</span>
                              {item.conflict && <span className="brief-tag tone-conflict">Konflik</span>}
                            </span>
                          </button>
                          {open && renderItemDetail(item)}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </section>
  )
}