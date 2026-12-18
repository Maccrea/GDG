import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { EmptyState } from '../../../components/shared/EmptyState'
import { TableSkeleton } from '../../../components/shared/TableSkeleton'
import { getDailySales } from '../api'

const PERIODS = [7, 14, 28, 90]

export function SalesDailyTab({ productId, branchId }: { productId?: string; branchId?: string }) {
  const [days, setDays] = useState(28)
  const query = useQuery({
    queryKey: ['sales-daily', days, productId, branchId],
    queryFn: () => getDailySales(days, productId, branchId),
  })
  const points = query.data?.data ?? []

  return (
    <section className="inv-tab-panel">
      <div className="inv-tab-toolbar">
        <b>Penjualan harian</b>
        <select
          className="inv-period-select"
          value={days}
          onChange={(event) => setDays(Number(event.target.value))}
          aria-label="Rentang hari penjualan"
        >
          {PERIODS.map((period) => (
            <option key={period} value={period}>
              {period} hari
            </option>
          ))}
        </select>
      </div>

      {query.isLoading && <TableSkeleton rows={2} />}

      {query.isError && (
        <EmptyState title="Data penjualan gagal dimuat" description={query.error.message} />
      )}

      {!query.isLoading && !query.isError && points.length === 0 && (
        <EmptyState
          title="Belum ada data penjualan"
          description="Riwayat penjualan harian akan muncul di sini."
        />
      )}

      {!query.isLoading && !query.isError && points.length > 0 && (
        <div className="inv-chart-wrap">
          <ResponsiveContainer width="100%" height={210}>
            <BarChart data={points} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5ecf4" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#667085' }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: 'rgba(26, 115, 232, 0.08)' }}
                contentStyle={{
                  borderRadius: 12,
                  border: '1px solid #e5ecf4',
                  fontSize: 12,
                }}
              />
              <Bar dataKey="quantity" fill="#1a73e8" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}