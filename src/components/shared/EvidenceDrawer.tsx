import { Check, X } from 'lucide-react'

const evidence = [
  ['get_inventory_snapshot', 'Stok tersedia 18 unit · ROP 41 unit'],
  ['forecast_demand', 'Rata-rata 9 unit/hari · estimasi habis 2 hari'],
  ['get_supplier_options', 'PT Sumber Pangan · lead time 3 hari · reliabilitas 96%'],
]

export function EvidenceDrawer({ onClose }: { onClose: () => void }) {
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="evidence-drawer" onClick={(event) => event.stopPropagation()}>
        <div className="drawer-heading">
          <div><span>TRANSPARANSI KEPUTUSAN</span><h2>Kenapa rekomendasi ini?</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Tutup"><X size={16} /></button>
        </div>
        <p className="drawer-intro">Usulan dibuat dari data operasional dan perhitungan deterministik. Agen tidak menjalankan aksi permanen tanpa persetujuan.</p>
        <div className="formula-card"><span>REORDER POINT</span><b>ROP = avg daily × lead time + safety stock</b><p>9 unit/hari × 3 hari + 14 unit = <strong>41 unit</strong></p></div>
        <div className="formula-card"><span>SAFETY STOCK · SERVICE LEVEL 95%</span><b>SS = 1,65 × σ harian × √lead time</b><p>Variasi penjualan 4,9 · lead time 3 hari = <strong>14 unit</strong></p></div>
        <h3 className="evidence-title">Evidence dari tool</h3>
        {evidence.map(([tool, detail]) => <div className="evidence-row" key={tool}><Check size={14} /><span><b>{tool}</b><small>{detail}</small></span></div>)}
        <div className="supplier-score"><div><span>Skor supplier terpilih</span><b>0,87</b></div><i><span /></i><small>Harga 40% · lead time 30% · reliabilitas 20% · MOQ fit 10%</small></div>
      </aside>
    </div>
  )
}