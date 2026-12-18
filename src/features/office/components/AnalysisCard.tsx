import { useMemo } from 'react'
import {
  BRANCHES,
  OPEN_POS,
  SKUS,
  buildRows,
  calcRop,
  type InventoryRow,
  type WidgetType,
} from '../office-data'

export function AnalysisCard({ type, oh }: { type: WidgetType; oh: number[][] }) {
  const rows = useMemo(() => buildRows(oh), [oh])

  switch (type) {
    case 'top': {
      const top = [...rows].sort((a, b) => a.d - b.d).slice(0, 5)
      return (
        <div className="office-card-inner">
          <b>Produk paling mendesak</b>
          {top.map((r) => (
            <div key={`${r.b}-${r.i}`} className={`office-score s-${r.s}`}>
              <span>
                {SKUS[r.i]} {BRANCHES[r.b].replace('Cabang ', '')}
              </span>
              <i>
                <u style={{ width: `${Math.min(100, r.d * 14 + 4)}%`, background: 'var(--st-c)' }} />
              </i>
              <b>{r.d}h</b>
            </div>
          ))}
          <small>h = hari stok masih cukup</small>
        </div>
      )
    }

    case 'br':
      return (
        <div className="office-card-inner">
          <b>Kondisi tiap cabang</b>
          {BRANCHES.map((branch, idx) => {
            const bad = rows.filter(
              (r) => r.b === idx && (r.s === 'stockout' || r.s === 'critical' || r.s === 'low'),
            ).length
            return (
              <div key={branch} className="office-score">
                <span>{branch}</span>
                <i>
                  <u
                    style={{
                      width: `${(bad / 7) * 100}%`,
                      background: bad > 2 ? 'var(--off-out)' : 'var(--off-lw)',
                    }}
                  />
                </i>
                <b>{bad}/7</b>
              </div>
            )
          })}
          <small>Produk bermasalah per cabang</small>
        </div>
      )

    case 'sug': {
      const suggestions: { target: InventoryRow; donor: InventoryRow; qty: number }[] = []
      rows
        .filter((r) => r.s === 'stockout' || r.s === 'critical' || r.s === 'low')
        .forEach((target) => {
          const rop = calcRop(target.i)
          const donor = rows
            .filter((x) => x.i === target.i && x.b !== target.b && x.v > rop * 1.8)
            .sort((a, b) => b.v - a.v)[0]
          if (donor) {
            suggestions.push({
              target,
              donor,
              qty: Math.round(Math.min(rop * 2 - target.v, donor.v - rop * 1.5)),
            })
          }
        })
      const list = suggestions.slice(0, 3)

      return (
        <div className="office-card-inner">
          <b>Usulan transfer antar cabang</b>
          {list.length ? (
            list.map((x) => (
              <div key={`${x.target.b}-${x.target.i}`} className="office-line-item">
                <span>{SKUS[x.target.i]}</span>
                <small>
                  {BRANCHES[x.donor.b]} ke {BRANCHES[x.target.b]}
                </small>
                <b>{x.qty} unit</b>
              </div>
            ))
          ) : (
            <small>Tidak ada surplus yang bisa dipindah. Perlu pesan ke supplier.</small>
          )}
        </div>
      )
    }

    case 'sup':
      return (
        <div className="office-card-inner">
          <b>Perbandingan supplier</b>
          {[
            { name: 'PT Sumber Pangan', score: 87 },
            { name: 'CV Nusa Grosir', score: 79 },
            { name: 'UD Tani Makmur', score: 71 },
          ].map((x) => (
            <div key={x.name} className="office-score">
              <span>{x.name}</span>
              <i>
                <u style={{ width: `${x.score}%` }} />
              </i>
              <b>{x.score / 100}</b>
            </div>
          ))}
          <small>Skor = 0,4 harga + 0,3 lead time + 0,2 reliabilitas + 0,1 MOQ</small>
        </div>
      )

    case 'pos':
      return (
        <div className="office-card-inner">
          <b>PO berjalan</b>
          {OPEN_POS.map((p) => (
            <div key={p.id} className="office-line-item">
              <span>{p.id}</span>
              <small>{p.sp}</small>
              <span className={`office-pill s-${p.status}`}>{p.label}</span>
            </div>
          ))}
        </div>
      )

    case 'cap':
      return (
        <div className="office-card-inner">
          <b>Kapasitas gudang pusat</b>
          <div className="office-score">
            <span>Terpakai</span>
            <i>
              <u style={{ width: '78%' }} />
            </i>
            <b>78%</b>
          </div>
          <small>7.480 dari 10.000 slot rak. Masih aman untuk PO besar.</small>
        </div>
      )

    case 'sal': {
      const sales = [62, 71, 58, 84, 90, 77, 96]
      return (
        <div className="office-card-inner">
          <b>Penjualan 7 hari terakhir</b>
          <div className="office-bars">
            {sales.map((val, idx) => (
              <i key={`${idx}-${val}`} style={{ height: `${val}%` }} />
            ))}
          </div>
          <small>Naik 12% dibanding minggu lalu. Terlaris: Mie Goreng.</small>
        </div>
      )
    }

    case 'rop-eq':
      return (
        <div className="office-eq">
          <b>9</b>
          <span>×</span>
          <b>3</b>
          <span>+</span>
          <b>14</b>
          <span>=</span>
          <em>41</em>
        </div>
      )
  }
}