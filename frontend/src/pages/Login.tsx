import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Leaf, Lock, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export function Login() {
  const { user, ready, login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (ready && user) return <Navigate to="/" replace />

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(''); setBusy(true)
    try {
      await login(email.trim(), password)
      navigate('/', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally { setBusy(false) }
  }

  return (
    <main className="login-page">
      <section className="login-visual" aria-label="Project Progeny field context">
        <div className="login-visual__content">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-primary text-on-primary"><Leaf className="h-5 w-5" aria-hidden /></span>
            <div>
              <p className="text-sm font-bold tracking-tight">PROJECT PROGENY</p>
              <p className="text-[11px] opacity-75">Smart agriculture command platform</p>
            </div>
          </div>
          <h1>Sense. Transmit. Analyse. Decide. Control.</h1>
          <p>One authenticated workspace for field telemetry, irrigation requests, crop health, weather, production records and network diagnostics.</p>
          <ul>
            <li><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> PLC safety interlocks remain outside this web application.</li>
            <li><Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Device keys and user sessions are separate credentials.</li>
            <li><Leaf className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Rule-based advisories are explained, never presented as predictions without evidence.</li>
          </ul>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="mb-6 flex items-center gap-3 md:hidden">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary text-on-primary"><Leaf className="h-5 w-5" aria-hidden /></span>
            <p className="text-sm font-bold tracking-tight">PROJECT PROGENY</p>
          </div>
          <h2 className="text-on-surface">Sign in</h2>
          <p className="mt-2 text-sm text-muted">Use an account issued for this deployment.</p>
          <form className="mt-7 space-y-5" onSubmit={submit}>
            <label className="block">
              <span className="label">Email address</span>
              <input className="input" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@farm.example" />
            </label>
            <label className="block">
              <span className="label">Password</span>
              <input className="input" type="password" required minLength={8} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            {error && <div className="rounded-2xl border border-danger/30 bg-error-container p-3 text-sm text-on-error-container" role="alert">{error}</div>}
            <button className="btn-primary w-full" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          </form>

        </div>
      </section>
    </main>
  )
}
