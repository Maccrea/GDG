import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { ArrowRight, Crown, Eye, EyeOff, LoaderCircle, Lock, Mail, WifiOff } from 'lucide-react'
import { checkHealth, login } from './api'
import { useAuthStore } from '../../stores/auth-store'
import { AgentCharacter } from '../office/components/AgentCharacter'
import type { Role } from '../../types/roles'
import './login.css'

interface RolePreset {
  role: Role
  label: string
  title: string
  person: string
  agentIndex?: 0 | 1 | 2 | 3
  color: string 
  accent: string 
  tint: string
  scope: string
  email: string
}

const DEMO_PASSWORD = 'demo1234'

const ROLES: RolePreset[] = [
  {
    role: 'ops_manager', label: 'Manajer', title: 'Manajer Operasional', person: 'Sari Kusuma',
    color: '#2563eb', accent: '#2563eb', tint: '#eaf1ff',
    scope: 'Semua cabang · Full approval & override', email: 'manajer@jagarak.id',
  },
  {
    role: 'inventory_staff', label: 'Inventory', title: 'Staf Inventory', person: 'Bagus', agentIndex: 0,
    color: '#0d9488', accent: '#0f766e', tint: '#e3f6f3',
    scope: 'Lintas cabang · Stock count & audit log', email: 'inventory@jagarak.id',
  },
  {
    role: 'warehouse_staff', label: 'Gudang', title: 'Staf Gudang', person: 'Dedi Pratama', agentIndex: 1,
    color: '#d97706', accent: '#b45309', tint: '#fdf1dc',
    scope: 'Pusat & cabang · GRN & kirim transfer', email: 'gudang@jagarak.id',
  },
  {
    role: 'procurement_staff', label: 'Procure', title: 'Staf Procurement', person: 'Maya Anggraini', agentIndex: 2,
    color: '#7c3aed', accent: '#6d28d9', tint: '#f0eafe',
    scope: 'Lintas cabang · Approval PO < Rp5 jt', email: 'procurement@jagarak.id',
  },
  {
    role: 'store_staff', label: 'Toko', title: 'Staf Toko', person: 'Agus Setiawan', agentIndex: 3,
    color: '#db2777', accent: '#be185d', tint: '#fce7f1',
    scope: 'Terkunci b-A · Terima transfer & isi rak', email: 'toko@jagarak.id',
  },
]

function Shelf({ side }: { side: 'left' | 'right' }) {
  return (
    <svg className={`jr-shelf is-${side}`} viewBox="0 0 300 520" aria-hidden="true">
      {[150, 310, 470].map((y) => (
        <rect key={y} className="jr-plank" x="10" y={y} width="280" height="6" rx="3" />
      ))}
      <rect className="jr-box" x="30" y="80" width="80" height="70" rx="10" />
      <rect className="jr-box is-tint" x="122" y="100" width="60" height="50" rx="10" />
      <rect className="jr-box is-accent" x="196" y="230" width="76" height="80" rx="10" />
      <rect className="jr-box" x="40" y="254" width="100" height="56" rx="10" />
      <rect className="jr-box is-tint" x="70" y="390" width="70" height="80" rx="10" />
      <rect className="jr-box" x="152" y="412" width="100" height="58" rx="10" />
    </svg>
  )
}

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const session = useAuthStore((s) => s.session)
  const setSession = useAuthStore((s) => s.setSession)
  const useMock = import.meta.env.VITE_USE_MOCK === 'true'
  const health = useQuery({
    queryKey: ['health'],
    queryFn: checkHealth,
    retry: false,
    refetchInterval: (query) => (query.state.status === 'error' ? 10_000 : 60_000),
    staleTime: 30_000,
  })

  const [index, setIndex] = useState(0)
  const [email, setEmail] = useState(ROLES[0].email)
  const [password, setPassword] = useState(useMock ? DEMO_PASSWORD : '')
  const [showPassword, setShowPassword] = useState(false)
  const [capsLock, setCapsLock] = useState(false)
  const [busy, setBusy] = useState(false)
  const [nudge, setNudge] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const roleRefs = useRef<(HTMLButtonElement | null)[]>([])

  const selected = ROLES[index]
  const destination = (location.state as { from?: string } | null)?.from ?? '/'

  function pickRole(next: number) {
    setIndex(next)
    setEmail(ROLES[next].email)
    setError(null)
    if (useMock) setPassword(DEMO_PASSWORD)
  }

  function handleRoleKeys(e: KeyboardEvent) {
    const step = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (index + step + ROLES.length) % ROLES.length
    pickRole(next)
    roleRefs.current[next]?.focus()
  }

  function shake() {
    setNudge(true)
    window.setTimeout(() => setNudge(false), 420)
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const trimmed = email.trim()
    if (!trimmed || !password) {
      setError(!trimmed ? 'Email belum diisi.' : 'Password belum diisi.')
      shake()
      ;(!trimmed ? emailRef : passwordRef).current?.focus()
      return
    }
    setError(null)
    setBusy(true)
    try {
      setSession(await login({ email: trimmed, password }))
      navigate(destination, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal.')
      shake()
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    const emailInput = emailRef.current
    const passwordInput = passwordRef.current
    if (!emailInput || !passwordInput) return
    function sync() {
      if (emailInput?.value) setEmail(emailInput.value)
      if (passwordInput?.value) setPassword(passwordInput.value)
    }
    emailInput.addEventListener('change', sync)
    passwordInput.addEventListener('change', sync)
    return () => {
      emailInput.removeEventListener('change', sync)
      passwordInput.removeEventListener('change', sync)
    }
  }, [])

  if (session?.token) return <Navigate to={destination} replace />

  return (
    <main
      className="jr-login"
      style={{ '--accent': selected.accent, '--tint': selected.tint, '--i': index } as CSSProperties}
    >
      <Shelf side="left" />
      <Shelf side="right" />

      <section className={`jr-card${nudge ? ' is-shake' : ''}`}>
        <header className="jr-head">
          <span className="jr-mark" aria-hidden="true">J</span>
          <h1>JagaRak</h1>
        </header>

        <div className="jr-roles" role="radiogroup" aria-label="Pilih peran" onKeyDown={handleRoleKeys}>
          <span className="jr-pill" aria-hidden="true" />
          {ROLES.map((item, i) => (
            <button
              key={item.role}
              ref={(el) => { roleRefs.current[i] = el }}
              type="button"
              role="radio"
              aria-checked={i === index}
              aria-label={item.title}
              tabIndex={i === index ? 0 : -1}
              className="jr-role"
              style={{ '--own-tint': item.tint, '--own': item.accent } as CSSProperties}
              disabled={busy}
              onClick={(e) => {
                pickRole(i)
                if (e.detail > 0 && window.matchMedia('(pointer: fine)').matches) passwordRef.current?.focus()
              }}
            >
              <span className="jr-face" aria-hidden="true">
                {item.agentIndex === undefined ? (
                  <Crown size={22} strokeWidth={2.2} />
                ) : (
                  <AgentCharacter index={item.agentIndex} color={item.color} variant="header" />
                )}
              </span>
              <span className="jr-role-label">{item.label}</span>
            </button>
          ))}
        </div>

        <p className="jr-who" key={selected.role} aria-live="polite">
          <strong>{selected.person}</strong>
          <span>{selected.scope}</span>
        </p>

        <form className="jr-form" onSubmit={handleSubmit} noValidate>
          <label className="jr-field">
            <Mail size={18} aria-hidden="true" />
            <input
              ref={emailRef}
              type="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError(null) }}
              placeholder="Email"
              aria-label="Email"
              autoComplete="username"
            />
          </label>

          <label className="jr-field">
            <Lock size={18} aria-hidden="true" />
            <input
              ref={passwordRef}
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(null) }}
              onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
              onBlur={() => setCapsLock(false)}
              placeholder="Password"
              aria-label="Password"
              autoComplete="current-password"
            />
            <button
              type="button"
              className="jr-eye"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </label>

          <div className="jr-under">
            <span className="jr-msg" role="alert">{error ?? (capsLock ? 'Caps Lock aktif' : '')}</span>
            <button
              type="button"
              className="jr-link"
              onClick={() => {
                setPassword(DEMO_PASSWORD)
                setError(null)
                passwordRef.current?.focus()
              }}
            >
              Isi password demo
            </button>
          </div>

          <button type="submit" className="jr-submit" disabled={busy}>
            {busy ? (
              <><LoaderCircle className="jr-spin" size={18} aria-hidden="true" /> Masuk…</>
            ) : (
              <>Masuk <ArrowRight size={18} aria-hidden="true" /></>
            )}
          </button>
        </form>

        {health.isError && (
          <button type="button" className="jr-offline" onClick={() => void health.refetch()} disabled={health.isFetching}>
            <WifiOff size={14} aria-hidden="true" />
            {health.isFetching ? 'Memeriksa…' : 'Server terputus · Coba lagi'}
          </button>
        )}
      </section>
    </main>
  )
}