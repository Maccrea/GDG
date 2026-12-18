import { useQuery } from '@tanstack/react-query'
import { EmptyState } from '../../../components/shared/EmptyState'
import { TableSkeleton } from '../../../components/shared/TableSkeleton'
import { formatWibDate } from '../../../lib/format'
import { getStockMovements } from '../api'

export function StockMovementsTab({
  productId,
  locationId,
}: {
  productId?: string
  locationId?: string
}) {
  const query = useQuery({
    queryKey: ['stock-movements', productId, locationId],
    queryFn: () => getStockMovements({ productId, locationId }),
  })
  if (query.isLoading) return <TableSkeleton rows={3} />
  if (query.isError) {
    return <EmptyState title="Mutasi gagal dimuat" description={query.error.message} />
  }

  const movements = query.data?.data ?? []
  if (!movements.length) {
    return (
      <EmptyState
        title="Belum ada pergerakan stok"
        description="Mutasi barang akan dicatat di sini."
      />
    )
  }

  return (
    <div className="inv-table-scroll">
      <table className="inv-mini-table">
        <thead>
          <tr>
            <th>Tanggal</th>
            <th>Tipe</th>
            <th className="col-num">Jumlah</th>
            <th>Referensi</th>
            <th>Catatan</th>
          </tr>
        </thead>
        <tbody>
          {movements.map((item) => (
            <tr key={item.id}>
              <td>{formatWibDate(item.date)}</td>
              <td>{item.type}</td>
              <td className="col-num">{item.quantity}</td>
              <td>{item.reference}</td>
              <td>{item.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}