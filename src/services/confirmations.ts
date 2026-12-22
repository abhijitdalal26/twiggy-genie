import { createHash } from 'node:crypto'
import { one } from '../lib/db'
import { AppError } from '../lib/errors'
import { checkCartValue, HIGH_VALUE_THRESHOLD } from '../services/guardrails'
import type { CartView } from '../services/carts'
import type { User } from '../services/users'

/**
 * Confirmation ids.
 *
 * preview_order prices the cart and, if the cart passes the guardrails, writes a
 * confirmation row and returns its id. place_order cannot run without a valid,
 * unexpired, unused id that belongs to the same user and the same priced cart.
 *
 * Why the id lives in the database and not in the conversation:
 * - the model cannot invent one (it would have to guess a UUID that is also in
 *   the database and tied to this user);
 * - it expires (5 minutes), so a stale "yes" from twenty minutes ago cannot
 *   place an order;
 * - it is single use, so a retried tool call cannot order twice;
 * - it fingerprints the cart, so anything added after the preview invalidates
 *   it and the customer is asked again about the new total.
 */

export const CONFIRMATION_TTL_SECONDS = 300

export function cartFingerprint(cart: { items: { dish_id: string; qty: number; unit_price: number }[]; total: number }): string {
  const lines = cart.items
    .map((i) => `${i.dish_id}:${i.qty}:${i.unit_price}`)
    .sort()
    .join('|')
  return createHash('sha256').update(`${lines}#${cart.total}`).digest('hex')
}

export type PreviewResult = {
  confirmation_id: string | null
  expires_at: string | null
  cart: CartView
  requires_confirmation: 'high_value' | 'over_budget' | 'over_stated_cap' | null
  question: string | null
  blocked: string | null
}

export async function previewOrder(
  user: User,
  cart: CartView,
  opts: {
    acknowledgedHighValue?: boolean
    acknowledgedOverBudget?: boolean
    acknowledgedOverCap?: boolean
    maxTotal?: number | null
    customerTurn?: number | null
  } = {},
): Promise<PreviewResult> {
  if (cart.items.length === 0) {
    throw new AppError('empty_cart', 'The cart is empty, so there is nothing to preview.', 400)
  }
  if (cart.restaurant && !cart.restaurant.is_open) {
    throw new AppError('restaurant_closed', `${cart.restaurant.name} is closed right now, so it cannot take this order.`, 409)
  }

  const verdict = checkCartValue(user, cart.total)

  // A cap the customer stated out loud ("under 300") is a hard limit: no
  // confirmation id exists for a total above it, so the agent has to go back and
  // ask rather than quietly spending more than it was told it could.
  if (opts.maxTotal != null && cart.total > opts.maxTotal && !opts.acknowledgedOverCap) {
    return {
      confirmation_id: null,
      expires_at: null,
      cart,
      requires_confirmation: 'over_stated_cap',
      question: `This comes to Rs ${cart.total.toLocaleString('en-IN')}, above the Rs ${opts.maxTotal.toLocaleString('en-IN')} you asked to stay under. Should I go ahead, or find something cheaper?`,
      blocked: null,
    }
  }

  if (verdict.requiresHighValueAck && !opts.acknowledgedHighValue) {
    return {
      confirmation_id: null,
      expires_at: null,
      cart,
      requires_confirmation: 'high_value',
      question: `This order comes to Rs ${cart.total.toLocaleString('en-IN')}, above Rs ${HIGH_VALUE_THRESHOLD.toLocaleString('en-IN')}. Please confirm you want to go ahead.`,
      blocked: null,
    }
  }
  if (verdict.requiresBudgetAck && !opts.acknowledgedOverBudget) {
    return {
      confirmation_id: null,
      expires_at: null,
      cart,
      requires_confirmation: 'over_budget',
      question: `This order comes to Rs ${cart.total.toLocaleString('en-IN')}, above your usual budget of Rs ${verdict.budget!.toLocaleString('en-IN')}. Shall I go ahead?`,
      blocked: null,
    }
  }

  // The customer has already answered a question about this exact total when the
  // caller passes an acknowledgement, so the preview counts as shown one turn
  // earlier and can be placed in the same turn it is re-issued in. Without an
  // acknowledgement the preview is new information and needs its own yes.
  const acknowledged = Boolean(opts.acknowledgedHighValue || opts.acknowledgedOverBudget || opts.acknowledgedOverCap)
  const createdTurn = opts.customerTurn == null ? null : acknowledged ? opts.customerTurn - 1 : opts.customerTurn

  const fingerprint = cartFingerprint(cart)

  // Pricing the same unchanged cart twice returns the id the customer is
  // already holding. Without this, an agent that re-previews after the customer
  // says yes mints a fresh id and looks like it is asking again from scratch.
  const live = await one<{ id: string; expires_at: string }>(
    `SELECT id, expires_at FROM confirmations
      WHERE user_id = $1 AND cart_hash = $2 AND used_at IS NULL AND expires_at > now()
      ORDER BY created_at DESC
      LIMIT 1`,
    [user.id, fingerprint],
  )
  if (live) {
    return {
      confirmation_id: live.id,
      expires_at: live.expires_at,
      cart,
      requires_confirmation: null,
      question: 'This total was already shown to the customer. Place it as soon as they say yes.',
      blocked: null,
    }
  }

  const row = await one<{ id: string; expires_at: string }>(
    `INSERT INTO confirmations (user_id, cart_hash, total, expires_at, created_turn)
     VALUES ($1, $2, $3, now() + ($4 || ' seconds')::interval, $5)
     RETURNING id, expires_at`,
    [user.id, fingerprint, cart.total, String(CONFIRMATION_TTL_SECONDS), createdTurn],
  )

  return {
    confirmation_id: row!.id,
    expires_at: row!.expires_at,
    cart,
    requires_confirmation: null,
    question: 'Show this total to the customer and place the order only after they say yes.',
    blocked: null,
  }
}

/**
 * Atomically burn a confirmation. Returns the row only if it is this user's,
 * unused and unexpired; the single UPDATE is the lock, so two concurrent
 * place_order calls cannot both succeed.
 */
export async function consumeConfirmation(userId: string, confirmationId: string, customerTurn?: number | null) {
  // A preview shown in this very turn has not been answered yet. The customer
  // has to reply before the order can go through, otherwise an agent can price
  // and place in one breath and the "wait for a yes" rule is decoration.
  if (customerTurn != null) {
    const preview = await one<{ created_turn: number | null }>(
      `SELECT created_turn FROM confirmations
        WHERE id = $1 AND user_id = $2 AND used_at IS NULL AND expires_at > now()`,
      [confirmationId, userId],
    )
    if (preview && preview.created_turn === customerTurn) {
      throw new AppError(
        'confirm_with_customer',
        'That total was shown to the customer in this same turn and they have not replied yet. Show them the total, ask, and place the order in your next turn once they say yes.',
        409,
      )
    }
  }
  const row = await one<{ id: string; cart_hash: string; total: number; expires_at: string }>(
    `UPDATE confirmations
        SET used_at = now()
      WHERE id = $1 AND user_id = $2 AND used_at IS NULL AND expires_at > now()
      RETURNING id, cart_hash, total, expires_at`,
    [confirmationId, userId],
  )
  if (!row) {
    throw new AppError(
      'invalid_confirmation',
      'That confirmation id is not valid: it may have expired (5 minutes), already been used, or belong to another user. Call preview_order again.',
      409,
    )
  }
  return row
}

/**
 * The confirmation the customer is currently holding, if any: unused, unexpired.
 * Genie shows it in the prompt so a "yes" can be spent on the total it was
 * actually asked about, instead of the model losing the thread and rebuilding
 * the cart from scratch.
 */
export async function openConfirmation(userId: string) {
  const row = await one<{ id: string; total: number; cart_hash: string; created_turn: number | null; expires_at: string }>(
    `SELECT id, total, cart_hash, created_turn, expires_at
       FROM confirmations
      WHERE user_id = $1 AND used_at IS NULL AND expires_at > now()
      ORDER BY created_at DESC
      LIMIT 1`,
    [userId],
  )
  return row ?? null
}
