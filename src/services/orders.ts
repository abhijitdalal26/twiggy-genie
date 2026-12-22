import { one, query } from '../lib/db'
import { AppError } from '../lib/errors'
import { etaMinutes, travelMinutes } from '../lib/geo'
import { canCancel, ORDER_FLOW, statusForElapsed, STATUS_AT_SECONDS, type OrderStatus } from '../lib/lifecycle'
import { cartFingerprint, consumeConfirmation } from '../services/confirmations'
import { clearCart, getCartView } from '../services/carts'
import { checkDishForUser, checkCartValue } from '../services/guardrails'
import type { Restaurant } from '../services/restaurants'
import type { User } from '../services/users'

/**
 * Orders and the status simulator.
 *
 * An order is created from a cart plus a confirmation id. After that it moves
 * through PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED on a
 * clock (lib/lifecycle.ts). Status is recomputed lazily on every read, so no
 * background worker is needed and a restart never loses the schedule: the
 * placed_at timestamp is the only input.
 */

export type OrderRow = {
  id: string
  user_id: string
  restaurant_id: string
  status: OrderStatus
  subtotal: number
  delivery_fee: number
  tax: number
  total: number
  address_line: string
  eta_minutes: number
  confirmation_id: string
  placed_at: string
  updated_at: string
  cancelled_at: string | null
}

export type OrderView = {
  order_id: string
  status: string
  placed_at: string
  eta_minutes: number
  restaurant: { restaurant_id: string; name: string } | null
  items: { dish_id: string; name: string; qty: number; unit_price: number; line_total: number }[]
  subtotal: number
  delivery_fee: number
  tax: number
  total: number
  address: string
  cancellable: boolean
  timeline: { status: string; at: string | null }[]
  next_status: { status: string; in_seconds: number } | null
}

export async function placeOrder(user: User, confirmationId: string, customerTurn?: number | null): Promise<OrderView> {
  const cart = await getCartView(user)
  if (cart.items.length === 0) throw new AppError('empty_cart', 'The cart is empty.', 400)
  if (!cart.restaurant) throw new AppError('empty_cart', 'The cart is empty.', 400)
  if (!cart.restaurant.is_open) {
    throw new AppError('restaurant_closed', `${cart.restaurant.name} is closed right now, so it cannot take this order.`, 409)
  }

  // Re-check the guardrails against the current menu and profile. A cart that
  // was legal ten minutes ago can stop being legal if the profile changed.
  const rows = await query<{ dish_id: string; name: string; veg_type: string; jain_friendly: boolean; allergens: string[]; qty: number; unit_price: number; prep_minutes: number }>(
    `SELECT ci.dish_id, d.name, d.veg_type, d.jain_friendly, d.allergens, ci.qty, ci.unit_price, d.prep_minutes
       FROM cart_items ci JOIN dishes d ON d.id = ci.dish_id WHERE ci.cart_id = $1`,
    [cart.cart_id],
  )
  for (const r of rows) {
    checkDishForUser(user, { id: r.dish_id, name: r.name, veg_type: r.veg_type, jain_friendly: r.jain_friendly, allergens: r.allergens })
  }
  const verdict = checkCartValue(user, cart.total)
  if (verdict.requiresHighValueAck || verdict.requiresBudgetAck) {
    // Defence in depth: no confirmation id can exist for this total, but if one
    // somehow did, the order still stops here.
    throw new AppError('needs_confirmation', 'This order is above the value limit and needs a fresh preview after the customer confirms.', 409)
  }

  // Burn the confirmation first: if anything below fails, the id is spent and
  // the caller must preview again, which is the safe direction.
  const confirmation = await consumeConfirmation(user.id, confirmationId, customerTurn)
  const fingerprint = cartFingerprint(cart)
  if (confirmation.cart_hash !== fingerprint || confirmation.total !== cart.total) {
    throw new AppError('cart_changed', 'The cart changed after the preview, so the confirmation no longer matches. Call preview_order again.', 409)
  }

  const restaurant = await one<Restaurant>('SELECT * FROM restaurants WHERE id = $1', [cart.restaurant.restaurant_id])
  const prep = Math.max(...rows.map((r) => r.prep_minutes))
  const eta = etaMinutes(prep, travelMinutes(restaurant!.lat, restaurant!.lng, user.lat, user.lng))

  const order = await one<OrderRow>(
    `INSERT INTO orders (user_id, restaurant_id, status, subtotal, delivery_fee, tax, total, address_line, eta_minutes, confirmation_id)
     VALUES ($1, $2, 'PLACED', $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [user.id, restaurant!.id, cart.subtotal, cart.delivery_fee, cart.tax, cart.total, user.address_line, eta, confirmation.id],
  )

  for (const r of rows) {
    await query(
      'INSERT INTO order_items (order_id, dish_id, name, qty, unit_price) VALUES ($1, $2, $3, $4, $5)',
      [order!.id, r.dish_id, r.name, r.qty, r.unit_price],
    )
  }
  await query(`INSERT INTO order_events (order_id, status) VALUES ($1, 'PLACED')`, [order!.id])
  await query(`UPDATE carts SET status = 'ordered', updated_at = now() WHERE id = $1`, [cart.cart_id])
  await clearCart(user)

  return getOrder(user, order!.id)
}

/** Move the order on if the clock says it should have moved on. */
export async function syncOrderStatus(order: OrderRow): Promise<OrderRow> {
  if (order.status === 'CANCELLED' || order.status === 'DELIVERED') return order
  const elapsed = (Date.now() - new Date(order.placed_at).getTime()) / 1000
  const target = statusForElapsed(elapsed)
  if (target === order.status) return order
  const updated = await one<OrderRow>(
    `UPDATE orders SET status = $2, updated_at = now() WHERE id = $1 AND status <> 'CANCELLED' RETURNING *`,
    [order.id, target],
  )
  await query('INSERT INTO order_events (order_id, status) VALUES ($1, $2)', [order.id, target])
  return updated ?? order
}

export async function getOrder(user: User, orderId: string): Promise<OrderView> {
  const found = await one<OrderRow>('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [orderId, user.id])
  if (!found) throw new AppError('order_not_found', 'No such order for this user.', 404)
  const order = await syncOrderStatus(found)

  const items = await query<{ dish_id: string; name: string; qty: number; unit_price: number }>(
    'SELECT dish_id, name, qty, unit_price FROM order_items WHERE order_id = $1 ORDER BY name',
    [order.id],
  )
  const restaurant = await one<{ id: string; name: string }>('SELECT id, name FROM restaurants WHERE id = $1', [order.restaurant_id])

  const placedAt = new Date(order.placed_at).getTime()
  const elapsed = (Date.now() - placedAt) / 1000
  const timeline = ORDER_FLOW.map((status) => {
    const reached = elapsed >= STATUS_AT_SECONDS[status] || order.status === status
    const at = reached ? new Date(placedAt + STATUS_AT_SECONDS[status] * 1000).toISOString() : null
    return { status: status as string, at }
  })
  if (order.status === 'CANCELLED') {
    timeline.push({ status: 'CANCELLED', at: order.cancelled_at })
  }

  const nextIndex = ORDER_FLOW.indexOf(order.status as (typeof ORDER_FLOW)[number]) + 1
  const nextStatus =
    order.status !== 'DELIVERED' && order.status !== 'CANCELLED' && nextIndex < ORDER_FLOW.length
      ? {
          status: ORDER_FLOW[nextIndex] as string,
          in_seconds: Math.max(0, Math.round(STATUS_AT_SECONDS[ORDER_FLOW[nextIndex]] - elapsed)),
        }
      : null

  return {
    order_id: order.id,
    status: order.status,
    placed_at: new Date(order.placed_at).toISOString(),
    eta_minutes: order.eta_minutes,
    restaurant: restaurant ? { restaurant_id: restaurant.id, name: restaurant.name } : null,
    items: items.map((i) => ({ ...i, line_total: i.qty * i.unit_price })),
    subtotal: order.subtotal,
    delivery_fee: order.delivery_fee,
    tax: order.tax,
    total: order.total,
    address: order.address_line,
    cancellable: canCancel(order.status),
    timeline,
    next_status: nextStatus,
  }
}

export async function listOrders(user: User, limit = 10): Promise<OrderView[]> {
  const rows = await query<OrderRow>(
    'SELECT * FROM orders WHERE user_id = $1 ORDER BY placed_at DESC LIMIT $2',
    [user.id, Math.min(Math.max(limit, 1), 50)],
  )
  const out: OrderView[] = []
  for (const row of rows) {
    const synced = await syncOrderStatus(row)
    out.push(await getOrder(user, synced.id))
  }
  return out
}

export async function cancelOrder(user: User, orderId: string): Promise<OrderView> {
  const found = await one<OrderRow>('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [orderId, user.id])
  if (!found) throw new AppError('order_not_found', 'No such order for this user.', 404)
  const order = await syncOrderStatus(found)
  if (order.status === 'CANCELLED') throw new AppError('already_cancelled', 'That order is already cancelled.', 409)
  if (!canCancel(order.status)) {
    throw new AppError('too_late_to_cancel', `The kitchen has already started (${order.status}), so this order can no longer be cancelled.`, 409)
  }
  const updated = await one<OrderRow>(
    `UPDATE orders SET status = 'CANCELLED', cancelled_at = now(), updated_at = now() WHERE id = $1 RETURNING *`,
    [order.id],
  )
  await query(`INSERT INTO order_events (order_id, status) VALUES ($1, 'CANCELLED')`, [order.id])
  return getOrder(user, updated!.id)
}
