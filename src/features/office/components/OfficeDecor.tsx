import { useEffect, useState } from 'react'

const BOOKS: [string, number, number][][] = [
  [['#e5735a', 6, 24], ['#4f8bf0', 5, 20], ['#f2c14e', 7, 26], ['#58b38a', 5, 22], ['#9b7be8', 6, 18]],
  [['#4f8bf0', 7, 24], ['#e5735a', 5, 28], ['#58b38a', 6, 20], ['#f2c14e', 5, 25], ['#9b7be8', 7, 22]],
  [['#f2c14e', 6, 22], ['#9b7be8', 6, 26], ['#e5735a', 5, 18], ['#4f8bf0', 7, 24]],
]
const SHELF_BOTTOMS = [38, 70, 102]

function Bookshelf() {
  return (
    <svg viewBox="0 0 60 110" aria-hidden="true">
      <rect x="2" y="2" width="56" height="106" rx="5" fill="var(--off-shelf)" />
      <rect x="7" y="7" width="46" height="96" rx="2" fill="var(--off-shelf-in)" />
      {BOOKS.map((row, r) => {
        const bottom = SHELF_BOTTOMS[r]
        let x = 10
        return (
          <g key={r}>
            {row.map(([fill, w, h], i) => {
              const el = <rect key={i} x={x} y={bottom - h} width={w} height={h} rx="1" fill={fill} />
              x += w + 1.5
              return el
            })}
            <rect x="7" y={bottom} width="46" height="3" fill="var(--off-shelf)" />
          </g>
        )
      })}
    </svg>
  )
}

function TallPlant() {
  return (
    <svg viewBox="0 0 70 130" aria-hidden="true">
      <g stroke="var(--off-trunk)" strokeWidth="3" strokeLinecap="round" fill="none">
        <path d="M35 90V48" />
        <path d="M35 76 18 58M35 68l19-20M35 58 24 36" />
      </g>
      <ellipse cx="35" cy="26" rx="17" ry="22" fill="var(--off-leaf)" />
      <ellipse cx="17" cy="48" rx="13" ry="17" fill="var(--off-leaf2)" transform="rotate(-25 17 48)" />
      <ellipse cx="55" cy="40" rx="13" ry="17" fill="var(--off-leaf2)" transform="rotate(25 55 40)" />
      <ellipse cx="23" cy="30" rx="10" ry="16" fill="var(--off-leaf)" transform="rotate(-15 23 30)" />
      <ellipse cx="47" cy="30" rx="10" ry="16" fill="var(--off-leaf)" transform="rotate(15 47 30)" />
      <path d="M18 90h34l-4 36a4 4 0 0 1-4 3H26a4 4 0 0 1-4-3z" fill="var(--off-pot)" />
      <rect x="15" y="85" width="40" height="8" rx="4" fill="var(--off-pot2)" />
    </svg>
  )
}

function Bush() {
  return (
    <svg viewBox="0 0 80 70" aria-hidden="true">
      <ellipse cx="40" cy="26" rx="12" ry="22" fill="var(--off-leaf)" />
      <ellipse cx="22" cy="34" rx="10" ry="18" fill="var(--off-leaf2)" transform="rotate(-35 22 34)" />
      <ellipse cx="58" cy="34" rx="10" ry="18" fill="var(--off-leaf2)" transform="rotate(35 58 34)" />
      <ellipse cx="30" cy="30" rx="9" ry="17" fill="var(--off-leaf)" transform="rotate(-15 30 30)" />
      <ellipse cx="50" cy="30" rx="9" ry="17" fill="var(--off-leaf)" transform="rotate(15 50 30)" />
      <path d="M24 46h32l-3 20a3 3 0 0 1-3 2H30a3 3 0 0 1-3-2z" fill="var(--off-pot)" />
      <rect x="21" y="42" width="38" height="7" rx="3.5" fill="var(--off-pot2)" />
    </svg>
  )
}

function WaterCooler() {
  return (
    <svg viewBox="0 0 44 110" aria-hidden="true">
      <ellipse cx="22" cy="14" rx="13" ry="6" fill="var(--off-glass)" opacity=".9" />
      <rect x="9" y="14" width="26" height="30" rx="6" fill="var(--off-glass)" opacity=".75" />
      <rect x="6" y="44" width="32" height="56" rx="6" fill="#e9eef7" />
      <rect x="12" y="54" width="20" height="16" rx="3" fill="#cdd6e6" />
      <rect x="16" y="60" width="4" height="6" fill="#4f8bf0" />
      <rect x="24" y="60" width="4" height="6" fill="#e5735a" />
      <rect x="8" y="100" width="28" height="6" rx="3" fill="#b8c3d8" />
    </svg>
  )
}

export function OfficeDecor() {
  return (
    <>
      <div className="office-decor od-shelf"><Bookshelf /></div>
      <div className="office-decor od-cooler"><WaterCooler /></div>
      <div className="office-decor od-plant-l"><TallPlant /></div>
      <div className="office-decor od-plant-r"><TallPlant /></div>
      <div className="office-decor od-bush"><Bush /></div>
    </>
  )
}

export function WallPoster() {
  return (
    <svg className="office-poster" viewBox="0 0 34 44" aria-hidden="true">
      <rect x="1.5" y="1.5" width="31" height="41" rx="3" fill="var(--off-surface)" stroke="var(--off-border)" strokeWidth="2.5" />
      <rect x="7" y="26" width="5" height="10" rx="1.5" fill="var(--off-accent)" opacity=".5" />
      <rect x="14.5" y="19" width="5" height="17" rx="1.5" fill="var(--off-accent)" opacity=".75" />
      <rect x="22" y="12" width="5" height="24" rx="1.5" fill="var(--off-accent)" />
    </svg>
  )
}

export function WallClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000)
    return () => window.clearInterval(id)
  }, [])
  const hour = (now.getHours() % 12) + now.getMinutes() / 60
  const label = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  return (
    <svg className="office-clock" viewBox="0 0 40 40" role="img" aria-label={`Jam ${label}`}>
      <circle cx="20" cy="20" r="18" fill="var(--off-surface)" stroke="var(--off-border)" strokeWidth="2.5" />
      {[0, 90, 180, 270].map((a) => (
        <circle key={a} cx="20" cy="5.5" r="1" fill="var(--off-muted)" transform={`rotate(${a} 20 20)`} />
      ))}
      <g stroke="var(--off-ink)" strokeLinecap="round">
        <line x1="20" y1="20" x2="20" y2="11" strokeWidth="2.6" transform={`rotate(${hour * 30} 20 20)`} />
        <line x1="20" y1="20" x2="20" y2="7.5" strokeWidth="1.8" transform={`rotate(${now.getMinutes() * 6} 20 20)`} />
      </g>
      <circle cx="20" cy="20" r="1.8" fill="var(--off-accent)" />
    </svg>
  )
}