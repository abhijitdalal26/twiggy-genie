'use client'

import { useState } from 'react'

export type CartItem = { item_id: string; dish_id: string; name: string; qty: number; unit_price: number; line_total: number; veg_type: string }
export type Cart = {
  cart_id: string
  restaurant: { restaurant_id: string; name: string; is_open: boolean; eta_minutes: number } | null
  items: CartItem[]
  item_count: number
  subtotal: number
  delivery_fee: number
  tax: number
  total: number
  notes: string[]
}

/**
 * The live cart.
 *
 * It re-renders from the server's cart after every tool call, so the customer
 * sees the server's truth, not the model's description of it. Checkout goes
 * through the same preview -> confirmation -> place path Genie uses, which is
 * why the button asks for a second, explicit yes.
 */
export default function CartPanel({ cart, onChange }: { cart: Cart | null; onChange: (c: Cart) => void }) {
  const [preview, setPreview] = useState<{ confirmation_id: string | null; total: number; question: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function setQty(itemId: string, qty: number) {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/cart', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ item_id: itemId, qty }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || 'Could not update the cart')
      onChange(data)
      setPreview(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the cart')
    } finally {
      setBusy(false)
    }
  }

  async function startCheckout() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/orders/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || 'Could not preview the order')
      setPreview({ confirmation_id: data.confirmation_id, total: data.cart?.total ?? 0, question: data.question })
      if (data.cart) onChange(data.cart)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not preview the order')
    } finally {
      setBusy(false)
    }
  }

  async function placeOrder() {
    if (!preview?.confirmation_id) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirmation_id: preview.confirmation_id }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.message || 'Could not place the order')
      setPreview(null)
      const cartRes = await fetch('/api/cart')
      onChange(await cartRes.json())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not place the order')
    } finally {
      setBusy(false)
    }
  }

  const empty = !cart || cart.items.length === 0

  return (
    <div className="card stack" style={{ height: 'fit-content' }}>
      <div className="spread">
        <h2 style={{ margin: 0 }}>Cart</h2>
        {cart?.restaurant && <span className="pill">{cart.restaurant.name}</span>}
      </div>

      {empty && <div className="muted small">Nothing yet. Ask Genie for something.</div>}

      {cart && cart.items.length > 0 && (
        <>
          {cart.items.map((item) => (
            <div className="cart-item" key={item.item_id}>
              <div>
                <div className="small">{item.name}</div>
                <div className="tiny muted">Rs {item.unit_price} each</div>
              </div>
              <div className="qty">
                <button onClick={() => setQty(item.item_id, item.qty - 1)} disabled={busy}>-</button>
                <span className="small">{item.qty}</span>
                <button onClick={() => setQty(item.item_id, item.qty + 1)} disabled={busy}>+</button>
              </div>
            </div>
          ))}

          <div className="stack" style={{ gap: 4 }}>
            <div className="spread small muted"><span>Subtotal</span><span>Rs {cart.subtotal}</span></div>
            <div className="spread small muted"><span>Delivery</span><span>{cart.delivery_fee === 0 ? 'Free' : `Rs ${cart.delivery_fee}`}</span></div>
            <div className="spread small muted"><span>Taxes</span><span>Rs {cart.tax}</span></div>
            <div className="spread"><span className="total">Rs {cart.total}</span>{cart.restaurant && <span className="pill orange">{cart.restaurant.eta_minutes} min</span>}</div>
          </div>

          {cart.notes.filter((n) => !n.toLowerCase().includes('empty')).map((n) => (
            <div className="error" key={n}>{n}</div>
          ))}

          {!preview && (
            <button onClick={startCheckout} disabled={busy || (cart.restaurant ? !cart.restaurant.is_open : false)}>
              {busy ? 'Checking...' : 'Review and place'}
            </button>
          )}

          {preview && (
            <div className="stack" style={{ gap: 8 }}>
              <div className="small">{preview.question ?? `Total Rs ${preview.total}. Place this order?`}</div>
              {preview.confirmation_id ? (
                <div className="row">
                  <button onClick={placeOrder} disabled={busy}>{busy ? 'Placing...' : 'Yes, place it'}</button>
                  <button className="ghost" onClick={() => setPreview(null)} disabled={busy}>Cancel</button>
                </div>
              ) : (
                <button className="ghost" onClick={() => setPreview(null)}>Close</button>
              )}
            </div>
          )}
        </>
      )}

      {error && <div className="error">{error}</div>}
    </div>
  )
}
