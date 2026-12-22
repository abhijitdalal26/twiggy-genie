import { query } from '../lib/db'
import type { User } from './users'

/**
 * Preference memory (G2).
 *
 * "Your usual from Chaat Hub?" only works if the agent knows what the customer
 * actually ordered before. This reads the last few orders and turns them into
 * one short paragraph the agent gets in its system prompt, so the memory is a
 * fact from the database rather than a guess from the conversation.
 *
 * Kept deliberately small: a handful of orders, names and counts, no itemised
 * history, because the prompt is not the place for a receipt.
 */

export type OrderMemory = {
  restaurant: string
  items: string[]
  total: number
  placed_at: string
}

export async function recentOrders(user: User, limit = 3): Promise<OrderMemory[]> {
  const rows = await query<{ restaurant: string; total: number; placed_at: string; items: string[] }>(
    `SELECT r.name AS restaurant,
            o.total,
            o.placed_at,
            array_agg(oi.name || ' x' || oi.qty ORDER BY oi.name) AS items
       FROM orders o
       JOIN restaurants r ON r.id = o.restaurant_id
       JOIN order_items oi ON oi.order_id = o.id
      WHERE o.user_id = $1 AND o.status <> 'CANCELLED'
      GROUP BY o.id, r.name, o.total, o.placed_at
      ORDER BY o.placed_at DESC
      LIMIT $2`,
    [user.id, Math.min(Math.max(limit, 1), 10)],
  )
  return rows.map((r) => ({
    restaurant: r.restaurant,
    items: r.items ?? [],
    total: r.total,
    placed_at: new Date(r.placed_at).toISOString(),
  }))
}

/** One line for the system prompt, or null when the customer has not ordered yet. */
export async function orderHistorySummary(user: User): Promise<string | null> {
  const orders = await recentOrders(user, 3)
  if (orders.length === 0) return null
  const parts = orders.map((o) => {
    const days = Math.floor((Date.now() - new Date(o.placed_at).getTime()) / 86_400_000)
    const when = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
    return `${o.items.join(', ')} from ${o.restaurant} (Rs ${o.total}, ${when})`
  })
  return `Recent orders, most recent first: ${parts.join('; ')}. If the customer says "the usual" or asks for a repeat, start from the most recent one and confirm it before ordering.`
}
