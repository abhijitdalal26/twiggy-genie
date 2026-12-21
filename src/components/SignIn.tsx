'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

/** Sign in or create an account. The demo account is seeded on first request. */
export default function SignIn({ demoEmail, demoPassword }: { demoEmail: string; demoPassword: string }) {
  const router = useRouter()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState(demoEmail)
  const [password, setPassword] = useState(demoPassword)
  const [name, setName] = useState('')
  const [city, setCity] = useState('Bengaluru')
  const [diet, setDiet] = useState('veg')
  const [allergens, setAllergens] = useState('peanut')
  const [budget, setBudget] = useState('600')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(path: string, body: unknown) {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || data.error || 'Something went wrong')
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card stack">
      <div className="brand"><span className="dot" /><span>Twiggy Genie</span></div>
      <p className="muted small" style={{ margin: 0 }}>
        Order food by talking to an assistant. Genie runs on the same MCP tools any outside assistant uses.
      </p>

      <div className="row" style={{ gap: 6 }}>
        <button className={mode === 'login' ? '' : 'ghost'} onClick={() => setMode('login')}>Sign in</button>
        <button className={mode === 'signup' ? '' : 'ghost'} onClick={() => setMode('signup')}>Create account</button>
      </div>

      <label className="stack" style={{ gap: 4 }}>
        <span className="tiny muted">Email</span>
        <input value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
      </label>
      <label className="stack" style={{ gap: 4 }}>
        <span className="tiny muted">Password</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>

      {mode === 'signup' && (
        <>
          <label className="stack" style={{ gap: 4 }}>
            <span className="tiny muted">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="stack" style={{ gap: 4 }}>
            <span className="tiny muted">City</span>
            <select value={city} onChange={(e) => setCity(e.target.value)}>
              {['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'].map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <div className="row">
            <label className="stack" style={{ gap: 4, flex: 1 }}>
              <span className="tiny muted">Diet</span>
              <select value={diet} onChange={(e) => setDiet(e.target.value)}>
                <option value="veg">veg</option>
                <option value="eggetarian">eggetarian</option>
                <option value="nonveg">non-veg</option>
                <option value="jain">Jain</option>
              </select>
            </label>
            <label className="stack" style={{ gap: 4, flex: 1 }}>
              <span className="tiny muted">Allergens</span>
              <input value={allergens} onChange={(e) => setAllergens(e.target.value)} placeholder="peanut, dairy" />
            </label>
          </div>
          <label className="stack" style={{ gap: 4 }}>
            <span className="tiny muted">Usual budget (Rs)</span>
            <input value={budget} onChange={(e) => setBudget(e.target.value)} inputMode="numeric" />
          </label>
        </>
      )}

      {error && <div className="error">{error}</div>}

      <button
        disabled={busy}
        onClick={() =>
          mode === 'login'
            ? submit('/api/auth/login', { email, password })
            : submit('/api/auth/signup', {
                email,
                password,
                name,
                city,
                diet,
                allergens: allergens.split(',').map((a) => a.trim()).filter(Boolean),
                budget: Number(budget) || undefined,
              })
        }
      >
        {busy ? 'One moment...' : mode === 'login' ? 'Sign in' : 'Create account'}
      </button>

      <div className="tiny muted">
        Demo login {demoEmail} / {demoPassword}: diet veg, peanut allergy, Rs 600 budget, so the guardrails are easy to see.
      </div>
    </div>
  )
}
