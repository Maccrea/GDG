import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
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
  const setSession = useAuthStore((s) => s.setSession)
  const useMock = import.meta.env.VITE_USE_MOCK === 'true'
  const health = useQuery({ queryKey: ['health'], queryFn: checkHealth, retry: false })

  const [selected, setSelected] = useState<RolePreset>(ROLES[0])
  const [email, setEmail] = useState(ROLES[0].email)
  const [password, setPassword] = useState(useMock ? ROLES[0].password : '')
  const [manualOpen, setManualOpen] = useState(!useMock)
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [nudge, setNudge] = useState(false)

  const destination = (location.state as { from?: string } | null)?.from ?? '/'

  function pickRole(item: RolePreset) {
    setSelected(item)
    setEmail(item.email)
    if (useMock) setPassword(item.password)
  }

  async function runLogin(targetEmail: string, targetPassword: string) {
    if (!targetEmail.trim() || !targetPassword) {
      toast.error('Isi email & password dulu ya.')
      setManualOpen(true)
      setNudge(true)
      window.setTimeout(() => setNudge(false), 420)
      return
    }
    setBusy(true)
    try {
      const session = await login({ email: targetEmail.trim(), password: targetPassword })
      setSession(session)
      navigate(destination, { replace: true })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Login gagal.')
    } finally {
      setBusy(false)
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    void runLogin(email, password)
  }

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
              <span className={`jr-login-status ${health.isError ? 'is-off' : 'is-on'}`}>
                {health.isLoading ? 'Cek server…' : health.isError ? 'Offline' : 'Terhubung'}
              </span>
            </div>
          </div>

          <div className="jr-login-hero" key={selected.role}>
            <button
              type="button"
              className="jr-hero-avatar-btn"
              onClick={() => void runLogin(email, password)}
              title={`Masuk sebagai ${selected.title}`}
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

          {manualOpen && (
            <form className="jr-manual-box" onSubmit={handleSubmit} noValidate>
              <label className="jr-field">
                <Mail size={15} aria-hidden="true" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@jagarak.id"
                />
              </label>
              <label className="jr-field">
                <Lock size={15} aria-hidden="true" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </label>
            </form>
          )}

          <button
            type="button"
            className="jr-submit-btn"
            disabled={busy}
            onClick={() => void runLogin(email, password)}
          >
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
        </section>
      </div>
    </main>
  )
}