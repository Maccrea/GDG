export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="table-skeleton" aria-label="Memuat data" aria-busy="true">
      {Array.from({ length: rows }, (_, index) => (
        <div className="table-skeleton-row" key={index}>
          <span /><span /><span /><span />
        </div>
      ))}
    </div>
  )
}