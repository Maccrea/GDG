const SKIN = ['#F2C9A5', '#C98E64', '#E8B98F', '#F6D3B3']
const HAIR = ['#2a2420', '#4b2e1c', '#1c1c28', '#3a2418']
const HIJAB = '#FFF1E3'

export function AgentCharacter({
  index,
  color,
  variant = 'desk',
}: {
  index: number
  color: string
  variant?: 'desk' | 'header'
}) {
  const sk = SKIN[index] ?? SKIN[0]
  const hr = HAIR[index] ?? HAIR[0]
  const isHeader = variant === 'header'

  return (
    <svg
      viewBox={isHeader ? '8 4 84 84' : '0 0 100 124'}
      className={`office-char ${isHeader ? 'office-char-header' : ''}`}
      aria-hidden="true"
    >
      {index === 2 && <ellipse cx="50" cy="48" rx="30" ry="34" fill={HIJAB} />}

      <g className="office-arm l">
        <rect x="10" y="72" width="16" height="38" rx="8" fill={color} />
        <circle cx="18" cy="112" r="8" fill={sk} />
      </g>
      <g className="office-arm r">
        <rect x="74" y="72" width="16" height="38" rx="8" fill={color} />
        <circle cx="82" cy="112" r="8" fill={sk} />
      </g>

      <rect x="20" y="66" width="60" height="58" rx="26" fill={color} />
      <rect x="42" y="64" width="16" height="10" rx="5" fill={sk} />
      <path d="M40 68l10 12 10-12" fill="#fff" opacity={0.85} />
      <circle cx="50" cy="44" r="23" fill={sk} />

      {index === 0 && <path d="M27 40a23 23 0 0146 0c-10-9-34-10-46 0z" fill={hr} />}
      {index === 1 && (
        <g fill={hr}>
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
          fill={hr}
        />
      )}

      <circle cx="36" cy="52" r="4" fill="#FF7A8A" opacity={0.35} />
      <circle cx="64" cy="52" r="4" fill="#FF7A8A" opacity={0.35} />
      <g className="office-eye">
        <ellipse cx="41" cy="44" rx="2.6" ry="3.2" fill="#222" />
        <ellipse cx="59" cy="44" rx="2.6" ry="3.2" fill="#222" />
      </g>
      <path
        className="office-mouth"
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