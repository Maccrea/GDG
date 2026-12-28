import { useEffect } from 'react'
import { Check, X } from 'lucide-react'

const evidence = [
  ['get_inventory_snapshot', 'Stok tersedia 18 unit · ROP 41 unit'],
  ['forecast_demand', 'Rata-rata 9 unit/hari · estimasi habis 2 hari'],
  ['get_supplier_options', 'PT Sumber Pangan · lead time 3 hari · reliabilitas 96%'],
]

export function EvidenceDrawer({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="inv-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <aside
        className="inv-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="evidence-drawer-title"
      >
        <div className="inv-drawer-head">
          <div>
            <span className="inv-kicker">Transparansi keputusan</span>
            <h2 id="evidence-drawer-title">Kenapa rekomendasi ini?</h2>
            <p className="inv-drawer-sub">
              Perhitungan deterministik · Agen tidak eksekusi permanen tanpa persetujuan.
            </p>
          </div>
          <button
            type="button"
            className="inv-close-btn"
            onClick={onClose}
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>

        <div className="inv-drawer-status-row">
          <span className="inv-pill tone-blue">Skor supplier 0,87</span>
          <span className="inv-drawer-days">Service level 95%</span>
        </div>

        <div className="inv-drawer-metrics">
          <div>
            <small>Stok tersedia</small>
            <b>18 unit</b>
          </div>
          <div>
            <small>Reorder point</small>
            <b>41 unit</b>
          </div>
          <div>
            <small>Safety stock</small>
            <b>14 unit</b>
          </div>
          <div>
            <small>Estimasi habis</small>
            <b>±2 hari</b>
          </div>
        </div>

        <div className="inv-drawer-level">
          <div className="inv-level-track">
            <span className="inv-level-fill tone-blue" style={{ width: '87%' }} />
          </div>
          <small>
            Skor supplier: Harga 40% · lead time 30% · reliabilitas 20% · MOQ fit 10%.
          </small>
        </div>

        <div className="inv-drawer-body">
          <div className="inv-formula-card">
            <span className="inv-kicker">Reorder Point</span>
            <b>ROP = avg daily × lead time + safety stock</b>
            <p>
              9 unit/hari × 3 hari + 14 unit = <strong>41 unit</strong>
            </p>
          </div>

          <div className="inv-formula-card">
            <span className="inv-kicker">Safety Stock · Service Level 95%</span>
            <b>SS = 1,65 × σ harian × √lead time</b>
            <p>
              Variasi penjualan 4,9 · lead time 3 hari = <strong>14 unit</strong>
            </p>
          </div>

          <div className="inv-section-block">
            <span className="inv-kicker">Evidence dari tool</span>
            <ul className="inv-evidence-list">
              {evidence.map(([tool, detail]) => (
                <li className="inv-evidence-row" key={tool}>
                  <span className="inv-evidence-icon">
                    <Check size={13} strokeWidth={2.5} />
                  </span>
                  <span>
                    <b>{tool}</b>
                    <small>{detail}</small>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>
    </div>
  )
}