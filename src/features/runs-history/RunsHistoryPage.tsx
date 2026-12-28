import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { ChevronRight } from 'lucide-react'
import { EmptyState } from '../../components/shared/EmptyState'
import { TableSkeleton } from '../../components/shared/TableSkeleton'
import { formatWibDate } from '../../lib/format'
import { useUiStore } from '../../stores/ui-store'
import type { AgentRun } from '../../types/agent'
import { getRuns } from './api'
import { RunDetailSheet } from './components/RunDetailSheet'
import {
  RUN_STATUS_META,
  RUN_STATUS_ORDER,
  normalizeRunStatus,
  shortId,
  summarizeRunFlow,
  type RunStatusKey,
} from './history-utils'
import './history.css'

type StatusFilter = 'all' | RunStatusKey

export function RunsHistoryPage() {
  const navigate = useNavigate()
  const search = useUiStore((state) => state.search)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [selected, setSelected] = useState<AgentRun | null>(null)

  const query = useQuery({ queryKey: ['runs'], queryFn: () => getRuns() })
  const allRuns = useMemo(() => query.data ?? [], [query.data])
  const keyword = search.trim().toLowerCase()

  const searchedRuns = useMemo(
    () =>
      allRuns.filter((run) =>
        !keyword
          ? true
          : `${run.id} ${run.goal} ${run.trigger} ${run.status}`.toLowerCase().includes(keyword),
      ),
    [allRuns, keyword],
  )

  const counts = useMemo(() => {
    const result: Record<RunStatusKey, number> = {
      running: 0,
      completed: 0,
      pending: 0,
      failed: 0,
    }
    searchedRuns.forEach((run) => {
      result[normalizeRunStatus(run.status)] += 1
    })
    return result
  }, [searchedRuns])

  const runs = useMemo(
    () =>
      statusFilter === 'all'
        ? searchedRuns
        : searchedRuns.filter((run) => normalizeRunStatus(run.status) === statusFilter),
    [searchedRuns, statusFilter],
  )

  const availableStatuses = RUN_STATUS_ORDER.filter((key) => counts[key] > 0)

  const toggleStatus = (key: RunStatusKey) => {
    setStatusFilter((prev) => (prev === key ? 'all' : key))
  }

  return (
    <section className="his-page">
      <div className="his-card">
        <div className="his-head">
          <div>
            <h2>Riwayat dan audit</h2>
            <p>Tinjau kembali analisis dan langkah eksekusi agen sebelumnya.</p>
          </div>

          <div className="his-switch" role="tablist" aria-label="Tampilan riwayat">
            <button
              type="button"
              role="tab"
              aria-selected="false"
              className="his-switch-btn"
              onClick={() => navigate('/audit-logs')}
            >
              Audit log
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="true"
              className="his-switch-btn is-active"
            >
              Riwayat run
            </button>
          </div>
        </div>

        {!query.isLoading && !query.isError && searchedRuns.length > 0 && (
          <div className="his-ratio-bar" role="group" aria-label="Proporsi status run">
            {availableStatuses.map((key) => {
              const meta = RUN_STATUS_META[key]
              const dimmed = statusFilter !== 'all' && statusFilter !== key
              return (
                <button
                  key={key}
                  type="button"
                  className={`his-ratio-seg st-${key}${dimmed ? ' is-dimmed' : ''}`}
                  style={{ flexGrow: counts[key] }}
                  title={`${meta.label}: ${counts[key]} run`}
                  aria-label={`${meta.label}: ${counts[key]} run`}
                  onClick={() => toggleStatus(key)}
                />
              )
            })}
          </div>
        )}

        {!query.isLoading && !query.isError && searchedRuns.length > 0 && (
          <div className="his-filters" role="tablist" aria-label="Filter status run">
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'all'}
              className={`his-filter-pill${statusFilter === 'all' ? ' is-active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              Semua <span>{searchedRuns.length}</span>
            </button>
            {availableStatuses.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={statusFilter === key}
                className={`his-filter-pill${statusFilter === key ? ' is-active' : ''}`}
                onClick={() => toggleStatus(key)}
              >
                {RUN_STATUS_META[key].label} <span>{counts[key]}</span>
              </button>
            ))}
          </div>
        )}

        {query.isLoading && (
          <div className="his-state">
            <TableSkeleton rows={4} />
          </div>
        )}

        {query.isError && (
          <div className="his-state">
            <EmptyState title="Riwayat gagal dimuat" description={query.error.message} />
          </div>
        )}

        {!query.isLoading && !query.isError && runs.length === 0 && (
          <div className="his-state">
            <EmptyState
              title="Belum ada riwayat run"
              description="Jalankan agen dari Beranda atau Kantor AI untuk memulai."
            />
          </div>
        )}

        {!query.isLoading && !query.isError && runs.length > 0 && (
          <div className="his-table-scroll">
            <table className="his-table">
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Trigger</th>
                  <th>Mulai</th>
                  <th className="col-status">Status</th>
                  <th className="col-action" aria-label="Aksi" />
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => {
                  const statusKey = normalizeRunStatus(run.status)
                  const meta = RUN_STATUS_META[statusKey]
                  const flow = summarizeRunFlow(run)

                  return (
                    <tr
                      key={run.id}
                      tabIndex={0}
                      onClick={() => setSelected(run)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          setSelected(run)
                        }
                      }}
                    >
                      <td className="his-cell-main">
                        <b>{run.goal || 'Run tanpa deskripsi'}</b>
                        <small className="his-cell-meta" title={flow.snapshotId ?? ''}>
                          {flow.snapshotId
                            ? `snapshot ${shortId(flow.snapshotId)}`
                            : 'snapshot belum tersedia'}
                          {flow.divisionCount ? ` · ${flow.divisionCount} divisi paralel` : ''}
                          {flow.auditClosed ? ' · audit ditutup' : ''}
                          {flow.telegramStatus ? ` · Telegram ${flow.telegramStatus}` : ''}
                        </small>
                      </td>
                      <td className="his-cell-muted">{run.trigger}</td>
                      <td className="his-cell-muted">{formatWibDate(run.startedAt)}</td>
                      <td className="col-status">
                        <span className={`his-status-pill tone-${meta.tone}`}>{meta.label}</span>
                      </td>
                      <td className="col-action">
                        <span className="his-row-link">
                          Detail <ChevronRight size={15} />
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <RunDetailSheet
        run={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
      />
    </section>
  )
}