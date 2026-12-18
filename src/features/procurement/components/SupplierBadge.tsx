const PALETTES = [
  { bg: '#e8f1ff', ink: '#1d4ed8' },
  { bg: '#e3f5ec', ink: '#15803d' },
  { bg: '#fff1e2', ink: '#c2410c' },
  { bg: '#f1eafe', ink: '#6d28d9' },
  { bg: '#fdeaf0', ink: '#be123c' },
  { bg: '#e4f4f7', ink: '#0f766e' },
] as const

function getInitials(name: string) {
  const cleaned = name.replace(/^(PT|CV|UD|PD|TB)\.?\s+/i, '').trim()
  const words = cleaned.split(/\s+/).filter(Boolean)
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase()
  return (words[0] ?? name).slice(0, 2).toUpperCase()
}

function getPaletteIndex(name: string) {
  let hash = 0
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  }
  return hash % PALETTES.length
}

export function SupplierBadge({
  name,
  size = 'md',
}: {
  name: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const palette = PALETTES[getPaletteIndex(name)]
  return (
    <span
      className={`proc-avatar proc-avatar--${size}`}
      style={{ background: palette.bg, color: palette.ink }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </span>
  )
}