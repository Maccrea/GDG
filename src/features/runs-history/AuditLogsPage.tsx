import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { EmptyState } from '../../components/shared/EmptyState'
import { TableSkeleton } from '../../components/shared/TableSkeleton'
import { formatWibDate } from '../../lib/format'
import { useUiStore } from '../../stores/ui-store'
import { getAuditLogs } from './api'
import {
  ACTOR_META,
  ACTOR_ORDER,
  classifyActor,
  formatActionText,
  formatActorLabel,
  formatAuditDetail,
  formatWibTime,
  type ActorKind,
} from './history-utils'
import './history.css'

type ActorFilter = 'all' | ActorKind

export function AuditLogsPage() {
  const navigate = useNavigate()
  const search = useUiStore((state) => state.search)
  const [actorFilter, setActorFilter] = useState<ActorFilter>('all')

  const query = useQuery({ queryKey: ['audit-logs'], queryFn: () => getAuditLogs() })
  const allRows = useMemo(() => query.data ?? [], [query.data])
  const keyword = search.trim().toLowerCase()

  const searchedRows = useMemo(
    () =>
      allRows.filter((row) =>
        !keyword
          ? true
          : `${row.actor} ${row.action} ${row.entity} ${row.entityId} ${row.detail}`
              .toLowerCase()
              .includes(keyword),
      ),
    [allRows, keyword],
  )

  const counts = useMemo(() => {
    const result: Record<ActorKind, number> = { agent: 0, manager: 0, supplier: 0 }
    searchedRows.forEach((row) => {
      result[classifyActor(row.actor)] += 1
    })
    return result
  }, [searchedRows])

  const rows = useMemo(
    () =>
      actorFilter === 'all'
        ? searchedRows
        : searchedRows.filter((row) => classifyActor(row.actor) === actorFilter),
    [searchedRows, actorFilter],
  )

  const availableActors = ACTOR_ORDER.filter((kind) => counts[kind] > 0)

  const toggleActor = (kind: ActorKind) => {
    setActorFilter((prev) => (prev === kind ? 'all' : kind))
  }

  return (
    <section className="his-page">
      <div className="his-card">
        <div className="his-head">
          <div>
            <h2>Riwayat dan audit</h2>
            <p>Semua aksi agen, manusia, dan supplier tercatat di sini.</p>
          </div>

          <div className="his-switch" role="tablist" aria-label="Tampilan riwayat">
            <button
              type="button"
              role="tab"
              aria-selected="true"
              className="his-switch-btn is-active"
            >
              Audit log
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="false"
              className="his-switch-btn"
              onClick={() => navigate('/runs')}
            >
              Riwayat run
            </button>
          </div>
        </div>

        {!query.isLoading && !query.isError && searchedRows.length > 0 && (
          <div className="his-ratio-bar" role="group" aria-label="Proporsi aktor aktivitas">
            {availableActors.map((kind) => {
              const meta = ACTOR_META[kind]
              const dimmed = actorFilter !== 'all' && actorFilter !== kind
              return (
                <button
                  key={kind}
                  type="button"
                  className={`his-ratio-seg st-${kind}${dimmed ? ' is-dimmed' : ''}`}
                  style={{ flexGrow: counts[kind] }}
                  title={`${meta.label}: ${counts[kind]} aktivitas`}
                  aria-label={`${meta.label}: ${counts[kind]} aktivitas`}
                  onClick={() => toggleActor(kind)}
                />
              )
            })}
          </div>
        )}

        {!query.isLoading && !query.isError && searchedRows.length > 0 && (
          <div className="his-filters" role="tablist" aria-label="Filter aktor">
            <button
              type="button"
              role="tab"
              aria-selected={actorFilter === 'all'}
              className={`his-filter-pill${actorFilter === 'all' ? ' is-active' : ''}`}
              onClick={() => setActorFilter('all')}
            >
              Semua <span>{searchedRows.length}</span>
            </button>
            {availableActors.map((kind) => (
              <button
                key={kind}
                type="button"
                role="tab"
                aria-selected={actorFilter === kind}
                className={`his-filter-pill${actorFilter === kind ? ' is-active' : ''}`}
                onClick={() => toggleActor(kind)}
              >
                {ACTOR_META[kind].label} <span>{counts[kind]}</span>
              </button>
            ))}
          </div>
        )}

        {query.isLoading && (
          <div className="his-state">
            <TableSkeleton rows={5} />
          </div>
        )}

        {query.isError && (
          <div className="his-state">
            <EmptyState title="Audit log gagal dimuat" description={query.error.message} />
          </div>
        )}

        {!query.isLoading && !query.isError && rows.length === 0 && (
          <div className="his-state">
            <EmptyState
              title="Belum ada aktivitas"
              description="Keputusan dan penerimaan barang akan tercatat di sini."
            />
          </div>
        )}

        {!query.isLoading && !query.isError && rows.length > 0 && (
          <ul className="his-feed" role="list">
            {rows.map((row) => {
              const kind = classifyActor(row.actor)
              const meta = ACTOR_META[kind]
              const headline = formatActionText(row.action, row.entity, row.entityId)
              const detailText = formatAuditDetail(row.detail)

              return (
                <li key={row.id} className="his-feed-row">
                  <div className="his-feed-actor">
                    <span className={`his-actor-pill tone-${meta.tone}`} title={row.actor}>
                      {formatActorLabel(row.actor)}
                    </span>
                  </div>

                  <div className="his-feed-copy">
                    <b>{headline}</b>
                    {detailText && <small>{detailText}</small>}
                  </div>

                  <time
                    className="his-feed-time"
                    dateTime={row.timestamp}
                    title={formatWibDate(row.timestamp)}
                  >
                    {formatWibTime(row.timestamp)}
                  </time>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}