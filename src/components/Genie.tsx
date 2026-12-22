'use client'

import { useEffect, useRef, useState } from 'react'
import CartPanel, { type Cart } from '../components/CartPanel'

type User = { id: string; email: string; name: string | null; address: string; city: string; diet: string; allergens: string[]; budget: number | null }
type Item =
  | { kind: 'user'; text: string }
  | { kind: 'agent'; text: string }
  | { kind: 'trace'; name: string; detail: string; status: 'call' | 'ok' | 'err' }

type OrderStatus = { order_id: string; status: string; eta_minutes?: number; next_status?: { status: string; in_seconds: number } | null }

const SUGGESTIONS = [
  'order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian',
  'something nice',
  'order 10 paneer biryanis for the office',
]

export default function Genie({ initialUser }: { initialUser: User }) {
  const [user] = useState(initialUser)
  const [items, setItems] = useState<Item[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [cart, setCart] = useState<Cart | null>(null)
  const [order, setOrder] = useState<OrderStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const [speakReplies, setSpeakReplies] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)
  const history = useRef<{ role: 'user' | 'model'; text: string }[]>([])

  useEffect(() => {
    fetch('/api/cart').then((r) => r.json()).then(setCart).catch(() => {})
  }, [])

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' })
  }, [items])

  // Live order tracking: the simulator moves the order on a clock, the stream
  // pushes each change into the chat.
  useEffect(() => {
    if (!order?.order_id) return
    const es = new EventSource(`/api/orders/${order.order_id}/stream`)
    es.addEventListener('status', (ev) => {
      const data = JSON.parse((ev as MessageEvent).data)
      setOrder((prev) => ({ ...(prev as OrderStatus), ...data }))
      if (data.status === 'DELIVERED' || data.status === 'CANCELLED') es.close()
    })
    es.onerror = () => es.close()
    return () => es.close()
  }, [order?.order_id])

  /** Voice in: the browser's own recogniser, Indian English, so ordering can be spoken. */
  function listen() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) {
      setError('This browser has no speech recognition. Chrome and Edge do.')
      return
    }
    const rec = new SR()
    rec.lang = 'en-IN'
    rec.interimResults = true
    rec.continuous = false
    rec.onresult = (event: any) => {
      const text = Array.from(event.results)
        .map((r: any) => r[0].transcript)
        .join(' ')
      setInput(text)
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    setListening(true)
    rec.start()
  }

  /** Voice out: read the reply back, so the whole loop can be hands free. */
  function speak(text: string) {
    if (!speakReplies || !text) return
    try {
      const utterance = new SpeechSynthesisUtterance(text.slice(0, 600))
      utterance.lang = 'en-IN'
      window.speechSynthesis.speak(utterance)
    } catch {
      /* speech is a bonus, never a blocker */
    }
  }

  async function send(text: string) {
    if (!text.trim() || busy) return
    setError(null)
    setBusy(true)
    setInput('')
    history.current.push({ role: 'user', text })
    setItems((prev) => [...prev, { kind: 'user', text }])

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: history.current }),
      })
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.message || 'Genie is unavailable right now')
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let reply = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const frames = buffer.split('\n\n')
        buffer = frames.pop() ?? ''
        for (const frame of frames) {
          const eventLine = frame.split('\n').find((l) => l.startsWith('event:'))
          const dataLine = frame.split('\n').find((l) => l.startsWith('data:'))
          if (!eventLine || !dataLine) continue
          const type = eventLine.slice(6).trim()
          const data = JSON.parse(dataLine.slice(5).trim())

          if (type === 'text') {
            reply += data.delta
            setItems((prev) => {
              const next = [...prev]
              const last = next[next.length - 1]
              if (last && last.kind === 'agent') next[next.length - 1] = { kind: 'agent', text: reply }
              else next.push({ kind: 'agent', text: reply })
              return next
            })
          } else if (type === 'tool_call') {
            setItems((prev) => [...prev, { kind: 'trace', name: data.name, detail: JSON.stringify(data.args ?? {}), status: 'call' }])
          } else if (type === 'tool_result') {
            setItems((prev) => [...prev, { kind: 'trace', name: data.name, detail: data.summary, status: data.ok ? 'ok' : 'err' }])
          } else if (type === 'cart') {
            setCart(data.cart)
          } else if (type === 'order') {
            const o = data.order
            if (o?.order_id) setOrder({ order_id: o.order_id, status: o.status, eta_minutes: o.eta_minutes, next_status: o.next_status })
          } else if (type === 'error') {
            setError(data.message)
          }
        }
      }
      if (reply) history.current.push({ role: 'model', text: reply })
      speak(reply)
      const cartRes = await fetch('/api/cart')
      setCart(await cartRes.json())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Genie is unavailable right now')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="shell">
      <section className="card" style={{ display: 'flex', flexDirection: 'column' }}>
        <div className="topbar">
          <div className="brand"><span className="dot" /><span>Twiggy Genie</span></div>
          <div className="row small muted">
            <span className="pill">{user.city}</span>
            <span className="pill">{user.diet}</span>
            {user.allergens.length > 0 && <span className="pill">no {user.allergens.join(', ')}</span>}
            {user.budget && <span className="pill">budget Rs {user.budget}</span>}
          </div>
        </div>

        <div className="chat">
          <div className="messages">
            {items.length === 0 && (
              <div className="stack">
                <div className="muted small">Ask for food the way you would say it out loud. Genie searches, builds the cart, shows the total and waits for your yes.</div>
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="ghost" style={{ textAlign: 'left' }} onClick={() => send(s)}>{s}</button>
                ))}
              </div>
            )}

            {items.map((item, i) =>
              item.kind === 'trace' ? (
                <div key={i} className={`trace-item ${item.status === 'call' ? 'call' : item.status === 'ok' ? 'ok' : 'err'}`}>
                  <span className="trace-name">{item.name}</span>
                  <span>{item.detail}</span>
                </div>
              ) : (
                <div key={i} className={`bubble ${item.kind === 'user' ? 'user' : 'agent'}`}>{item.text}</div>
              ),
            )}
            {busy && <div className="tiny muted">Genie is working...</div>}
            <div ref={bottom} />
          </div>

          {error && <div className="error" style={{ marginTop: 8 }}>{error}</div>}

          <div className="composer">
            <button
              className="ghost icon"
              onClick={listen}
              title={listening ? 'Listening...' : 'Order by voice'}
              aria-label="Order by voice"
              disabled={busy || listening}
            >
              {listening ? 'listening' : 'mic'}
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && send(input)}
              placeholder="Order something spicy under 300, no peanuts"
              disabled={busy}
            />
            <button onClick={() => send(input)} disabled={busy || !input.trim()}>Send</button>
          </div>
          <div className="row tiny muted" style={{ marginTop: 6 }}>
            <label className="row" style={{ gap: 6 }}>
              <input
                type="checkbox"
                checked={speakReplies}
                onChange={(e) => setSpeakReplies(e.target.checked)}
                style={{ width: 'auto' }}
              />
              Read replies aloud
            </label>
          </div>
        </div>
      </section>

      <aside className="stack">
        <CartPanel cart={cart} onChange={setCart} />

        {order && (
          <div className="card stack">
            <div className="spread">
              <h2 style={{ margin: 0 }}>Order</h2>
              <span className="pill orange">{order.status.replaceAll('_', ' ')}</span>
            </div>
            <div className="status-line">
              <span className={`status-dot ${order.status === 'DELIVERED' ? 'done' : ''}`} />
              <span className="small muted">
                {order.status === 'DELIVERED'
                  ? 'Delivered. Enjoy.'
                  : order.next_status
                    ? `Next: ${order.next_status.status.replaceAll('_', ' ')} in about ${order.next_status.in_seconds}s`
                    : 'Live'}
              </span>
            </div>
            <div className="tiny muted">Order {order.order_id.slice(0, 8)}</div>
          </div>
        )}

        <ConnectPanel />
        <ProfilePanel user={user} />
      </aside>
    </main>
  )
}

/** Shows the MCP endpoint and mints a bearer token, so a real client can connect. */
function ConnectPanel() {
  const [token, setToken] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The origin only exists in the browser. Reading it during render would make
  // the server and client markup disagree and break hydration, so it is set
  // after mount.
  const [mcpUrl, setMcpUrl] = useState('/mcp')
  useEffect(() => setMcpUrl(`${window.location.origin}/mcp`), [])

  async function mint() {
    setBusy(true)
    const res = await fetch('/api/auth/token', { method: 'POST' })
    const data = await res.json()
    if (res.ok) setToken(data.token)
    setBusy(false)
  }

  return (
    <details className="card">
      <summary className="small" style={{ cursor: 'pointer' }}>Connect your own assistant (MCP)</summary>
      <div className="stack" style={{ marginTop: 10 }}>
        <div className="tiny muted">Remote MCP server, Streamable HTTP, one bearer token per user.</div>
        <div className="code">{`{
  "mcpServers": {
    "twiggy": {
      "type": "http",
      "url": "${mcpUrl}",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}`}</div>
        <button className="ghost" onClick={mint} disabled={busy}>{busy ? 'Minting...' : 'Create a token'}</button>
        {token && <div className="code">{token}</div>}
      </div>
    </details>
  )
}

/** Diet, allergens and budget: the inputs every guardrail reads. */
function ProfilePanel({ user }: { user: User }) {
  const [diet, setDiet] = useState(user.diet)
  const [allergens, setAllergens] = useState(user.allergens.join(', '))
  const [budget, setBudget] = useState(user.budget ? String(user.budget) : '')
  const [saved, setSaved] = useState(false)

  async function save() {
    setSaved(false)
    const res = await fetch('/api/profile', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        diet,
        allergens: allergens.split(',').map((a) => a.trim()).filter(Boolean),
        budget: budget ? Number(budget) : null,
      }),
    })
    if (res.ok) setSaved(true)
  }

  return (
    <details className="card">
      <summary className="small" style={{ cursor: 'pointer' }}>Profile</summary>
      <div className="stack" style={{ marginTop: 10 }}>
        <label className="stack" style={{ gap: 4 }}>
          <span className="tiny muted">Diet</span>
          <select value={diet} onChange={(e) => setDiet(e.target.value)}>
            <option value="veg">veg</option>
            <option value="eggetarian">eggetarian</option>
            <option value="nonveg">non-veg</option>
            <option value="jain">Jain</option>
          </select>
        </label>
        <label className="stack" style={{ gap: 4 }}>
          <span className="tiny muted">Allergens</span>
          <input value={allergens} onChange={(e) => setAllergens(e.target.value)} placeholder="peanut, dairy" />
        </label>
        <label className="stack" style={{ gap: 4 }}>
          <span className="tiny muted">Budget (Rs)</span>
          <input value={budget} onChange={(e) => setBudget(e.target.value)} inputMode="numeric" />
        </label>
        <button className="ghost" onClick={save}>Save</button>
        {saved && <div className="ok">Saved. Refresh to see it in the header.</div>}
      </div>
    </details>
  )
}
