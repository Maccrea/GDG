import { Check, X } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '../../../components/ui/sheet'
import { formatWibDate } from '../../../lib/format'
import type { AgentRun } from '../../../types/agent'
import { getRun } from '../api'
import { RUN_STATUS_META, normalizeRunStatus } from '../history-utils'

export function RunDetailSheet({
  run,
  open,
  onOpenChange,
}: {
  run: AgentRun | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const detailQuery = useQuery({
    queryKey: ['run', run?.id],
    queryFn: async () => {
      if (!run) throw new Error('Run tidak ditemukan.')
      return (await getRun(run.id)).data
    },
    enabled: open && Boolean(run),
  })
  const currentRun = detailQuery.data ?? run
  const statusKey = currentRun ? normalizeRunStatus(currentRun.status) : 'completed'
  const meta = RUN_STATUS_META[statusKey]

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="his-sheet" showCloseButton={false}>
        <SheetHeader className="his-sheet-header">
          <span className="his-sheet-eyebrow">DETAIL RUN</span>
          <SheetTitle className="his-sheet-title">{currentRun?.goal || 'Detail run'}</SheetTitle>
          <SheetDescription className="his-sheet-description">
            Rangkuman dan jejak eksekusi agen.
          </SheetDescription>
          {currentRun && (
            <span className={`his-status-pill tone-${meta.tone}`}>{meta.label}</span>
          )}
        </SheetHeader>
        <SheetClose className="his-sheet-close" aria-label="Tutup detail run">
          <X size={20} />
        </SheetClose>

        {currentRun && (
          <div className="his-sheet-body">
            <div className="his-sheet-meta">
              <div>
                <small>Dimulai</small>
                <b>{formatWibDate(currentRun.startedAt)}</b>
              </div>
              <div>
                <small>Trigger</small>
                <b>{currentRun.trigger || '—'}</b>
              </div>
              <div>
                <small>Langkah</small>
                <b>{detailQuery.isLoading ? 'Memuat…' : `${currentRun.steps.length} tahap`}</b>
              </div>
            </div>

            <div className="his-sheet-section">
              <span className="his-section-label">Jejak eksekusi agen</span>
              {detailQuery.isError ? (
                <p className="his-sheet-empty">{detailQuery.error.message}</p>
              ) : detailQuery.isLoading ? (
                <p className="his-sheet-empty">Memuat jejak eksekusi…</p>
              ) : currentRun.steps.length > 0 ? (
                <ol className="his-steps">
                  {currentRun.steps.map((step, index) => (
                    <li key={`${step.tool}-${index}`} className="his-step-item">
                      <span className="his-step-node">
                        {statusKey === 'completed' ? (
                          <Check size={11} strokeWidth={2.8} />
                        ) : (
                          index + 1
                        )}
                      </span>
                      <div className="his-step-card">
                        <div className="his-step-top">
                          <b>{step.tool}</b>
                          <small>{step.duration}</small>
                        </div>
                        <p>{step.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="his-sheet-empty">Backend belum menyediakan rincian langkah untuk run ini.</p>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}