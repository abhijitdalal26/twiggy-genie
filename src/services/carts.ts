import { one, query } from '../lib/db'
import { AppError } from '../lib/errors'
import { priceCart } from '../lib/money'
import { checkDishForUser } from '../services/guardrails'
import type { Dish, Restaurant } from '../services/restaurants'
import type { User } from '../services/users'

/**
 * Carts.
 *
 * One open cart per user. A cart holds dishes from exactly one restaurant,
 * because that is how delivery works: one kitchen, one rider, one ETA.
 */

export type CartRow = { id: string; user_id: string; status: string }

export type CartItemView = {
  item_id: string
  dish_id: string
  name: string
  qty: number
  unit_price: number
  line_total: number
  veg_type: string
  allergens: string[]
}

export type CartView = {
  cart_id: string
  restaurant: { restaurant_id: string; name: string; is_open: boolean; eta_minutes: number } | null
  items: CartItemView[]
  item_count: number
  subtotal: number
  delivery_fee: number
  tax: number
  total: number
  currency: 'INR'
  notes: string[]
}

export async function getOrCreateCart(userId: string): Promise<CartRow> {
  const existing = await one<CartRow>(
    `SELECT id, user_id, status FROM carts WHERE user_id = $1 AND status = 'open' ORDER BY created_at DESC LIMIT 1`,
    [userId],
  )
  if (existing) return existing
  const created = await one<CartRow>(
    `INSERT INTO carts (user_id) VALUES ($1) RETURNING id, user_id, status`,
    [userId],
  )
  return created!
}

export async function getCartView(user: User): Promise<CartView> {
  const cart = await getOrCreateCart(user.id)
  const rows = await query<CartItemView & { restaurant_id: string; prep_minutes: number }>(
    `SELECT ci.id AS item_id, ci.dish_id, d.name, ci.qty, ci.unit_price, (ci.qty * ci.unit_price) AS line_total,
            d.veg_type, d.allergens, d.restaurant_id, d.prep_minutes
       FROM cart_items ci JOIN dishes d ON d.id = ci.dish_id
      WHERE ci.cart_id = $1
      ORDER BY ci.added_at ASC`,
    [cart.id],
  )

  const items: CartItemView[] = rows.map((r) => ({
    item_id: r.item_id,
    dish_id: r.dish_id,
    name: r.name,
    qty: r.qty,
    unit_price: r.unit_price,
    line_total: r.line_total,
    veg_type: r.veg_type,
    allergens: r.allergens,
  }))

  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0)
  const priced = priceCart(subtotal)

  let restaurant: CartView['restaurant'] = null
  if (rows.length > 0) {
    const restaurantId = rows[0].restaurant_id
    const r = await one<Restaurant>('SELECT * FROM restaurants WHERE id = $1', [restaurantId])
    if (r) {
      const { travelMinutes, etaMinutes } = await import('../lib/geo')
      const prep = Math.max(...rows.map((x) => x.prep_minutes))
      restaurant = {
        restaurant_id: r.id,
        name: r.name,
        is_open: r.is_open,
        eta_minutes: etaMinutes(prep, travelMinutes(r.lat, r.lng, user.lat, user.lng)),
      }
    }
  }

  const notes: string[] = []
  if (restaurant && !restaurant.is_open) notes.push(`${restaurant.name} is closed right now and cannot take orders.`)
  if (items.length === 0) notes.push('The cart is empty.')

  return {
    cart_id: cart.id,
    restaurant,
    items,
    item_count: items.reduce((n, i) => n + i.qty, 0),
    subtotal: priced.subtotal,
    delivery_fee: priced.deliveryFee,
    tax: priced.tax,
    total: priced.total,
    currency: 'INR',
    notes,
  }
}

export async function addToCart(user: User, dishId: string, qty = 1): Promise<CartView> {
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) {
    throw new AppError('bad_qty', 'Quantity must be a whole number between 1 and 20.', 400)
  }
  const dish = await one<Dish>('SELECT * FROM dishes WHERE id = $1', [dishId])
  if (!dish) throw new AppError('dish_not_found', `No dish with id ${dishId}.`, 404)

  // Guardrail: diet and allergens, before anything is written.
  checkDishForUser(user, dish)

  const cart = await getOrCreateCart(user.id)
  const existingRestaurant = await one<{ restaurant_id: string }>(
    `SELECT d.restaurant_id FROM cart_items ci JOIN dishes d ON d.id = ci.dish_id WHERE ci.cart_id = $1 LIMIT 1`,
    [cart.id],
  )
  if (existingRestaurant && existingRestaurant.restaurant_id !== dish.restaurant_id) {
    throw new AppError(
      'different_restaurant',
      `This cart is from ${existingRestaurant.restaurant_id}. One order is one restaurant: clear the cart first, or start a new one.`,
      409,
      { cart_restaurant_id: existingRestaurant.restaurant_id, dish_restaurant_id: dish.restaurant_id },
    )
  }

  const same = await one<{ id: string; qty: number }>(
    `SELECT id, qty FROM cart_items WHERE cart_id = $1 AND dish_id = $2`,
    [cart.id, dishId],
  )
  if (same) {
    await query('UPDATE cart_items SET qty = qty + $2 WHERE id = $1', [same.id, qty])
  } else {
    await query(
      'INSERT INTO cart_items (cart_id, dish_id, qty, unit_price) VALUES ($1, $2, $3, $4)',
      [cart.id, dishId, qty, dish.price],
    )
  }
  await query('UPDATE carts SET updated_at = now() WHERE id = $1', [cart.id])
  return getCartView(user)
}

export async function setCartItemQty(user: User, itemId: string, qty: number): Promise<CartView> {
  const cart = await getOrCreateCart(user.id)
  const item = await one<{ id: string }>('SELECT id FROM cart_items WHERE id = $1 AND cart_id = $2', [itemId, cart.id])
  if (!item) throw new AppError('item_not_found', 'That item is not in your cart.', 404)

  if (qty <= 0) {
    await query('DELETE FROM cart_items WHERE id = $1', [itemId])
  } else {
    if (!Number.isInteger(qty) || qty > 20) throw new AppError('bad_qty', 'Quantity must be 1 to 20.', 400)
    await query('UPDATE cart_items SET qty = $2 WHERE id = $1', [itemId, qty])
  }
  await query('UPDATE carts SET updated_at = now() WHERE id = $1', [cart.id])
  return getCartView(user)
}

export async function clearCart(user: User): Promise<CartView> {
  const cart = await getOrCreateCart(user.id)
  await query('DELETE FROM cart_items WHERE cart_id = $1', [cart.id])
  return getCartView(user)
}

/** Priced contents, used by preview/place and by the confirmation fingerprint. */
export async function cartSnapshot(user: User) {
  const view = await getCartView(user)
  return view
}
