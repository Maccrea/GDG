import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import {
  ArrowRight,
  ChevronDown,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react'
import { checkHealth, login } from './api'
import { useAuthStore } from '../../stores/auth-store'
import { AgentCharacter } from '../office/components/AgentCharacter'
import type { Role } from '../../types/roles'
import './login.css'

interface RolePreset {
  role: Role
  title: string
  person: string
  agent: string
  agentIndex?: 0 | 1 | 2 | 3
  color: string
  accent: string
  tint: string
  bubble: string
  scope: string
  branchTag?: string
  email: string
  password: string
}

const ROLES: RolePreset[] = [
  {
    role: 'ops_manager',
    title: 'Manajer Operasional',
    person: 'Sari Kusuma',
    agent: 'AI Manager',
    color: '#2563eb',
    accent: '#2563eb',
    tint: '#eff6ff',
    bubble: 'Brief udah siap—cek PO ≥ Rp5 jt & tutup run.',
    scope: 'Semua cabang · Full approval & override',
    email: 'manajer@jagarak.id',
    password: 'demo1234',
  },
  {
    role: 'inventory_staff',
    title: 'Staf Inventory',
    person: 'Bagus',
    agent: 'Ino',
    agentIndex: 0,
    color: '#0d9488',
    accent: '#0d9488',
    tint: '#f0fdfa',
    bubble: 'Rak aman, tinggal cocokin angka stok fisik.',
    scope: 'Lintas cabang · Stock count & audit log',
    email: 'inventory@jagarak.id',
    password: 'demo1234',
  },
  {
    role: 'warehouse_staff',
    title: 'Staf Gudang',
    person: 'Dedi Pratama',
    agent: 'Wiro',
    agentIndex: 1,
    color: '#d97706',
    accent: '#d97706',
    tint: '#fffbeb',
    bubble: 'Barang datang siap dicek, transfer jalan.',
    scope: 'Pusat & cabang · GRN & kirim transfer',
    email: 'gudang@jagarak.id',
    password: 'demo1234',
  },
  {
    role: 'procurement_staff',
    title: 'Staf Procurement',
    person: 'Maya Anggraini',
    agent: 'Prima',
    agentIndex: 2,
    color: '#7c3aed',
    accent: '#7c3aed',
    tint: '#f5f3ff',
    bubble: 'PO di bawah Rp5 jt bisa langsung ku-review.',
    scope: 'Lintas cabang · Approval PO < Rp5 jt',
    email: 'procurement@jagarak.id',
    password: 'demo1234',
  },
  {
    role: 'store_staff',
    title: 'Staf Toko',
    person: 'Agus Setiawan',
    agent: 'Tari',
    agentIndex: 3,
    color: '#db2777',
    accent: '#db2777',
    tint: '#fdf2f8',
    bubble: 'Nunggu kiriman b-A buat beresin isi rak.',
    scope: 'Terkunci b-A · Terima transfer & isi rak',
    branchTag: 'b-A',
    email: 'toko@jagarak.id',
    password: 'demo1234',
  },
]

const DEMO_PASSWORD = 'demo1234'

function RoleAvatar({ item, size = 'row' }: { item: RolePreset; size?: 'hero' | 'mini' | 'row' }) {
  if (item.agentIndex === undefined) {
    return (
      <span className={`jr-mgr-avatar is-${size}`} aria-hidden="true">
        <Crown size={size === 'hero' ? 34 : 18} strokeWidth={2.2} />
      </span>
    )
  }
  return (
    <span className={`jr-char-frame is-${size}`} aria-hidden="true">
      <AgentCharacter index={item.agentIndex} color={item.color} variant="header" />
    </span>
  )
}

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const session = useAuthStore((s) => s.session)
  const setSession = useAuthStore((s) => s.setSession)
  const useMock = import.meta.env.VITE_USE_MOCK === 'true'
  // Health check tidak boleh membuat halaman terlihat "macet": timeout pendek + polling saat putus.
  const health = useQuery({
    queryKey: ['health'],
    queryFn: checkHealth,
    retry: false,
    refetchInterval: (query) => (query.state.status === 'error' ? 10_000 : 60_000),
    staleTime: 30_000,
  })

  const [selected, setSelected] = useState<RolePreset>(ROLES[0])
  const [email, setEmail] = useState(ROLES[0].email)
  // Mode nyata: password demo tidak diisi otomatis; user cukup ketik password (akun demo sudah terisi emailnya).
  const [password, setPassword] = useState('')
  const [manualOpen, setManualOpen] = useState(!useMock)
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [nudge, setNudge] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  const destination = (location.state as { from?: string } | null)?.from ?? '/'

  // Tampilkan pesan yang jelas bila user terjebak mencoba masuk saat backend tak terjangkau.
  const offline = health.isError
  const checking = health.isLoading
  const statusLabel = offline
    ? 'Backend terputus · coba lagi'
    : checking
      ? 'Menghubungkan…'
      : `Terhubung ke backend${health.data?.version ? ` v${health.data.version}` : ''}`

  function pickRole(item: RolePreset) {
    setSelected(item)
    setEmail(item.email)
    setError(null)
    if (useMock) setPassword(item.password)
  }

  async function runLogin(targetEmail: string, targetPassword: string) {
    const trimmedEmail = targetEmail.trim()
    if (!trimmedEmail || !targetPassword) {
      const message = !trimmedEmail
        ? 'Email belum diisi.'
        : 'Password belum diisi — untuk demo isinya demo1234.'
      setError(message)
      setManualOpen(true)
      setNudge(true)
      window.setTimeout(() => setNudge(false), 420)
      if (!targetPassword) passwordRef.current?.focus()
      else emailRef.current?.focus()
      return
    }
    setError(null)
    setBusy(true)
    try {
      const session = await login({ email: trimmedEmail, password: targetPassword })
      setSession(session)
      navigate(destination, { replace: true })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login gagal.'
      setError(message)
      toast.error(message)
    } finally {
      setBusy(false)
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    void runLogin(email, password)
  }

  // Saat autofill browser mengisi email/password, pastikan state ikut sinkron.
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
  }, [manualOpen])

  // Sudah punya sesi → jangan tampilkan form login lagi, langsung masuk ke ruang kerja.
  // (Di bawah semua hook supaya urutan hook selalu sama.)
  if (session?.token) return <Navigate to={destination} replace />

  return (
    <main
      className="jr-login-bg"
      style={
        {
          '--accent': selected.accent,
          '--tint': selected.tint,
        } as React.CSSProperties
      }
    >
      <div className="jr-login-shell">
        <aside className="jr-login-stage">
          <div className="jr-login-brand">
            <span className="jr-login-mark" aria-hidden="true">J</span>
            <div>
              <strong>JagaRak</strong>
              <button
                type="button"
                className={`jr-login-status ${offline ? 'is-off' : checking ? 'is-checking' : 'is-on'}`}
                onClick={() => void health.refetch()}
                title={
                  offline
                    ? 'Backend tidak terhubung — klik untuk coba lagi'
                    : checking
                      ? 'Memeriksa koneksi ke backend…'
                      : 'Terhubung ke backend — klik untuk periksa ulang'
                }
                aria-live="polite"
              >
                {checking && <LoaderCircle size={11} className="jr-spin" aria-hidden="true" />}
                {offline && <WifiOff size={11} aria-hidden="true" />}
                {statusLabel}
              </button>
            </div>
          </div>

          <div className="jr-login-hero" key={selected.role}>
            <button
              type="button"
              className="jr-hero-avatar-btn"
              onClick={() => void runLogin(email, password)}
              title={`Masuk sebagai ${selected.title}`}
              aria-label={`Masuk sebagai ${selected.title}`}
            >
              <RoleAvatar item={selected} size="hero" />
            </button>
            <div className="jr-hero-bubble">
              <b>{selected.agent}</b> · “{selected.bubble}”
            </div>
            <small className="jr-hero-scope">{selected.scope}</small>
          </div>

          <div className="jr-cast-dock" role="group" aria-label="Pilih cepat tim">
            {ROLES.map((item) => (
              <button
                key={item.role}
                type="button"
                className={`jr-cast-btn${selected.role === item.role ? ' is-active' : ''}`}
                onClick={() => pickRole(item)}
                title={`${item.title} (${item.agent})`}
              >
                <RoleAvatar item={item} size="mini" />
                <span>{item.agent.replace(' Manager', '')}</span>
              </button>
            ))}
          </div>
        </aside>

        <section className={`jr-login-card${nudge ? ' is-shake' : ''}`}>
          <header className="jr-login-head">
            <div>
              <h1>Masuk sebagai</h1>
              <p>Pilih peran demo buat cek batas aksesnya.</p>
            </div>
            <button
              type="button"
              className="jr-manual-btn"
              onClick={() => setManualOpen((v) => !v)}
              aria-expanded={manualOpen}
              aria-controls="jr-login-form"
            >
              <KeyRound size={13} aria-hidden="true" />
              Manual
              <ChevronDown size={13} className={manualOpen ? 'is-open' : undefined} aria-hidden="true" />
            </button>
          </header>

          <div className="jr-role-stack" role="radiogroup" aria-label="Pilih peran">
            {ROLES.map((item) => {
              const active = selected.role === item.role
              return (
                <button
                  key={item.role}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`jr-role-item${active ? ' is-active' : ''}`}
                  style={{ '--row-accent': item.accent, '--row-tint': item.tint } as React.CSSProperties}
                  onClick={() => pickRole(item)}
                >
                  <RoleAvatar item={item} size="row" />
                  <span className="jr-role-info">
                    <span>
                      <b>{item.title}</b>
                      {item.branchTag && <i>{item.branchTag}</i>}
                    </span>
                    <small>{item.person} · {item.agent}</small>
                  </span>
                  <span className="jr-role-state">{active ? 'Dipilih' : 'Pilih'}</span>
                </button>
              )
            })}
          </div>

          <form id="jr-login-form" className="jr-login-form" onSubmit={handleSubmit} noValidate>
            {manualOpen && (
              <div className="jr-manual-box">
                <label className="jr-field">
                  <Mail size={15} aria-hidden="true" />
                  <input
                    ref={emailRef}
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(null) }}
                    placeholder="email@jagarak.id"
                    aria-label="Email"
                    autoComplete="username"
                  />
                </label>
                <label className="jr-field">
                  <Lock size={15} aria-hidden="true" />
                  <input
                    ref={passwordRef}
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(null) }}
                    placeholder={`Password (demo: ${DEMO_PASSWORD})`}
                    aria-label="Password"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </label>
                <button
                  type="button"
                  className="jr-fill-demo"
                  onClick={() => {
                    setPassword(useMock ? selected.password : DEMO_PASSWORD)
                    setError(null)
                    passwordRef.current?.focus()
                  }}
                >
                  Isi password demo
                </button>
              </div>
            )}

            {error && (
              <p className="jr-login-error" role="alert">
                <ShieldAlert size={14} aria-hidden="true" />
                <span>{error}</span>
              </p>
            )}

            {offline && (
              <p className="jr-login-offline" role="status">
                <WifiOff size={14} aria-hidden="true" />
                <span>Backend belum bisa dihubungi — login mungkin gagal sampai koneksi pulih.</span>
                <button type="button" onClick={() => void health.refetch()} disabled={health.isFetching}>
                  <RefreshCw size={12} className={health.isFetching ? 'jr-spin' : undefined} aria-hidden="true" />
                  {health.isFetching ? 'Memeriksa…' : 'Coba lagi'}
                </button>
              </p>
            )}

            <button type="submit" className="jr-submit-btn" disabled={busy}>
              {busy ? (
                <>
                  <LoaderCircle className="jr-spin" size={16} aria-hidden="true" />
                  Membuka ruang kerja…
                </>
              ) : (
                <>
                  Masuk sebagai {selected.title}
                  <ArrowRight size={16} aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}
