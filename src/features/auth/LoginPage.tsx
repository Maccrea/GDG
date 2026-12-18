import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { checkHealth, login } from './api'
import { useAuthStore } from '../../stores/auth-store'

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const setSession = useAuthStore((state) => state.setSession)
  const useMock = import.meta.env.VITE_USE_MOCK === 'true'
  const health = useQuery({ queryKey: ['health'], queryFn: checkHealth, retry: false })
  const [email, setEmail] = useState('manajer@jagarak.id')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!email.trim() || !password) {
      toast.error('Masukkan email dan password.')
      return
    }
    setBusy(true)
    try {
      const session = await login({ email: email.trim(), password })
      setSession(session)
      const destination = (location.state as { from?: string } | null)?.from ?? '/'
      navigate(destination, { replace: true })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Login gagal.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="brand-mark">JR</div>
        <span className="section-kicker">JAGARAK · AGENTIC SCM</span>
        <h1>Selamat datang kembali</h1>
        <p>Masuk untuk memantau stok dan menyetujui rekomendasi agen.</p>
        <p role="status">
          {health.isLoading
            ? 'Memeriksa server...'
            : health.isError
              ? `Server belum dapat dijangkau: ${health.error.message}`
              : health.data
                ? `${health.data.service}: ${health.data.status}`
                : 'Status server tidak tersedia.'}
        </p>
        <label>Email<input autoComplete="username" type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label>Password<input autoComplete="current-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <button className="run-button" disabled={busy}>{busy ? 'Memeriksa...' : 'Masuk'}</button>
        <button className="text-button demo-login" type="button" onClick={() => { setEmail('manajer@jagarak.id'); setPassword(useMock ? 'demo' : ''); toast.info(useMock ? 'Akun demo siap. Klik Masuk untuk melanjutkan.' : 'Email demo diisi. Masukkan password backend untuk melanjutkan.') }}>
          Isi email demo ops_manager
        </button>
      </form>
    </main>
  )
}