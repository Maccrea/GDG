import { useMemo } from 'react'

type Props = {
  goal: string
  onGoalChange: (value: string) => void
  running: boolean
  onRun: () => void
  onCancel: () => void
  pendingCount: number
  onReview: () => void
}

const AI_COLORS = ['#2E9E6B', '#3B7DDD', '#E5732B', '#8A5CE0']
const SKIN = ['#F2C9A5', '#C98E64', '#E8B98F', '#F6D3B3']
const HAIR = ['#2a2420', '#4b2e1c', '#1c1c28', '#3a2418']
const HIJAB = '#FFF1E3'

function getGreeting() {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(new Date()),
  )
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Selamat siang'
  if (hour < 18) return 'Selamat sore'
  return 'Selamat malam'
}

function HeroAvatar({ index, color }: { index: number; color: string }) {
  const skin = SKIN[index] ?? SKIN[0]
  const hair = HAIR[index] ?? HAIR[0]

  return (
    <svg viewBox="10 4 80 78" className="hero-avatar-svg" aria-hidden="true">
      {index === 2 && <ellipse cx="50" cy="48" rx="30" ry="34" fill={HIJAB} />}
      <rect x="20" y="66" width="60" height="58" rx="26" fill={color} />
      <rect x="42" y="64" width="16" height="10" rx="5" fill={skin} />
      <path d="M40 68l10 12 10-12" fill="#fff" opacity={0.9} />
      <circle cx="50" cy="44" r="23" fill={skin} />
      {index === 0 && <path d="M27 40a23 23 0 0146 0c-10-9-34-10-46 0z" fill={hair} />}
      {index === 1 && (
        <g fill={hair}>
          <circle cx="32" cy="24" r="9" />
          <circle cx="50" cy="18" r="11" />
          <circle cx="68" cy="24" r="9" />
        </g>
      )}
      {index === 2 && (
        <path d="M26 41a24 24 0 0148 0c-8-5-15-11-24-11s-16 6-24 11z" fill={HIJAB} />
      )}
      {index === 3 && (
        <path
          d="M24 56V38a26 26 0 0152 0v18c-5 0-6-10-6-17-10-3-30-3-40 0 0 7-1 17-6 17z"
          fill={hair}
        />
      )}
      <circle cx="36" cy="52" r="4" fill="#FF7A8A" opacity={0.35} />
      <circle cx="64" cy="52" r="4" fill="#FF7A8A" opacity={0.35} />
      <ellipse cx="41" cy="44" rx="2.6" ry="3.2" fill="#222" />
      <ellipse cx="59" cy="44" rx="2.6" ry="3.2" fill="#222" />
      <path
        d="M43 54q7 6 14 0"
        stroke="#7a3b2e"
        fill="none"
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      {index === 3 && (
        <g fill="none" stroke="#222" strokeWidth={1.8}>
          <circle cx="41" cy="44" r="7" />
          <circle cx="59" cy="44" r="7" />
          <path d="M48 44h4" />
        </g>
      )}
    </svg>
  )
}

export function AgentRunBar({
  goal,
  onGoalChange,
  running,
  onRun,
  onCancel,
  pendingCount,
  onReview,
}: Props) {
  const greeting = useMemo(() => getGreeting(), [])
  const hasPending = pendingCount > 0

  return (
    <section className="hero-panel">
      <div className="hero-main">
        <div className="run-copy">
          <span className="greeting">{greeting}, Manajer</span>
          <h2>
            {hasPending
              ? `Ada ${pendingCount} usulan yang menunggu keputusanmu`
              : 'Semua stok terpantau dengan baik'}
          </h2>
          <p>
            {hasPending
              ? 'PO sudah disiapkan. Periksa dulu, lalu setujui, ubah, atau tolak.'
              : 'Agen siap menganalisis kebutuhan stok semua cabang.'}
          </p>
        </div>

        <div className="hero-team" aria-label="Tim AI JagaRak">
          {AI_COLORS.map((color, index) => (
            <span className="hero-avatar" key={color}>
              <HeroAvatar index={index} color={color} />
            </span>
          ))}
        </div>
      </div>

      <div className="run-controls hero-controls">
        <label className="goal-input">
          <input
            aria-label="Tujuan agen"
            placeholder="Cek stok kritis semua cabang dan usulkan PO terbaik"
            value={goal}
            onChange={(event) => onGoalChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !running && goal.trim()) onRun()
            }}
          />
        </label>

        {running ? (
          <>
            <button type="button" className="run-button running-button" disabled>
              <i className="button-spinner" aria-hidden="true" />
              Menganalisis…
            </button>
            <button type="button" className="cancel-button" onClick={onCancel}>
              Batalkan
            </button>
          </>
        ) : (
          <button
            type="button"
            className="run-button"
            disabled={!goal.trim()}
            onClick={onRun}
          >
            Mulai analisis
          </button>
        )}
      </div>

      {hasPending && (
        <div className="hero-review-row">
          <button type="button" className="review-button" onClick={onReview}>
            Tinjau usulan
          </button>
        </div>
      )}
    </section>
  )
}