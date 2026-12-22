import { z } from 'zod'
import { AppError } from '../lib/errors'
import { addToCart, getCartView, setCartItemQty } from '../services/carts'
import { previewOrder } from '../services/confirmations'
import { cancelOrder, getOrder, listOrders, placeOrder } from '../services/orders'
import { getMenu, searchRestaurants } from '../services/restaurants'
import type { User } from '../services/users'

/**
 * One definition of the eight tools, used by both front doors.
 *
 * - The MCP server (src/mcp/tools.ts) registers these as MCP tools with their
 *   Zod schemas.
 * - Genie (src/agent/genie.ts) sends the same definitions to Gemini as function
 *   declarations, generated from the same Zod schemas.
 *
 * So "the agent can do X" and "an external assistant can do X" are the same
 * sentence, and a guardrail added here covers both.
 */

export type ToolResult = { ok: true; data: unknown } | { ok: false; error: string; message: string; details?: unknown }

/**
 * Where a tool call came from. Genie passes the number of customer messages in
 * the conversation so far, which lets a confirmation remember which turn showed
 * it; an outside MCP client passes nothing, because the turn boundary there is
 * the client's own conversation and not something we can see.
 */
export type ToolContext = { customerTurn?: number | null }

type ToolDef = {
  description: string
  schema: z.ZodObject<any>
  run: (user: User, args: any, ctx: ToolContext) => Promise<ToolResult>
}

const ok = (data: unknown): ToolResult => ({ ok: true, data })

function fail(e: unknown): ToolResult {
  if (e instanceof AppError) return { ok: false, error: e.code, message: e.message, details: e.details }
  return { ok: false, error: 'internal_error', message: e instanceof Error ? e.message : 'Unknown error' }
}

async function guard(fn: () => Promise<ToolResult>): Promise<ToolResult> {
  try {
    return await fn()
  } catch (e) {
    return fail(e)
  }
}

export const TOOL_DEFS = {
  search_restaurants: {
    description:
      'Find restaurants that deliver to this customer. Each result carries the delivery ETA for their address, the distance, rating, whether it is open, and its cheapest dish. Filters are optional.',
    schema: z.object({
      query: z.string().optional().describe('Free text matched against restaurant name, cuisine and description'),
      cuisine: z.string().optional().describe('Cuisine such as Biryani, South Indian, Chinese, Desserts, Street Food, Healthy'),
      city: z.string().optional().describe('City; defaults to the customer address city'),
      max_price: z.number().int().optional().describe('Only restaurants with a dish at or below this price in rupees'),
      min_rating: z.number().optional().describe('Minimum rating out of 5'),
      max_eta_minutes: z.number().int().optional().describe('Only restaurants that deliver within this many minutes'),
      limit: z.number().int().min(1).max(30).optional(),
    }),
    run: (user, args) =>
      guard(async () => {
        const hits = await searchRestaurants(user, {
          query: args.query,
          cuisine: args.cuisine,
          city: args.city,
          maxPrice: args.max_price,
          minRating: args.min_rating,
          maxEtaMinutes: args.max_eta_minutes,
          limit: args.limit ?? 10,
        })
        // MCP requires structuredContent to be an object, and an object is also
        // easier for a model to read than a bare list.
        return ok({ city: args.city ?? user.city, count: hits.length, restaurants: hits })
      }),
  },

  get_menu: {
    description:
      'The full menu for one restaurant. Every dish is marked allowed_for_user for this customer, with blocked_reason when a diet or allergen rule excludes it.',
    schema: z.object({ restaurant_id: z.string().describe('Restaurant id such as R001') }),
    run: (user, args) =>
      guard(async () => {
        const menu = await getMenu(user, args.restaurant_id)
        return ok({
          restaurant_id: menu.restaurant.id,
          name: menu.restaurant.name,
          cuisine: menu.restaurant.cuisine,
          is_open: menu.restaurant.is_open,
          open_hours: menu.restaurant.open_hours,
          rating: Number(menu.restaurant.rating),
          description: menu.restaurant.description_clean,
          dishes: menu.dishes.map((d) => ({
            dish_id: d.id,
            name: d.name,
            price: d.price,
            veg_type: d.veg_type,
            jain_friendly: d.jain_friendly,
            spice_level: d.spice_level,
            allergens: d.allergens,
            eta_minutes: d.eta_minutes,
            allowed_for_user: d.allowed_for_user,
            blocked_reason: d.blocked_reason,
          })),
        })
      }),
  },

  add_to_cart: {
    description:
      'Add a dish to the cart. Refused with a clear reason if the dish contains one of the customer allergens or breaks their diet, or if the cart already holds another restaurant.',
    schema: z.object({
      dish_id: z.string().describe('Dish id from get_menu, such as D0001'),
      qty: z.number().int().min(1).max(20).optional().describe('How many, default 1'),
    }),
    run: (user, args) => guard(async () => ok(await addToCart(user, args.dish_id, args.qty ?? 1))),
  },

  view_cart: {
    description: 'The current cart: items, quantities, subtotal, delivery fee, tax, total and any notes.',
    schema: z.object({}),
    run: (user) => guard(async () => ok(await getCartView(user))),
  },

  preview_order: {
    description:
      'Price the cart and get a single-use confirmation id that expires in 5 minutes. Always show the total and wait for the customer to say yes before calling place_order. Above Rs 2000, above the customer budget, or above a cap they named, no id is issued until you pass acknowledged_high_value, acknowledged_over_budget or acknowledged_over_cap, which you may only do after the customer actually agreed to that total. If the result carries requires_confirmation, stop and put that question to the customer: do not keep searching in the same turn.',
    schema: z.object({
      acknowledged_high_value: z.boolean().optional().describe('True only after the customer agreed to an order above Rs 2000'),
      acknowledged_over_budget: z.boolean().optional().describe('True only after the customer agreed to go over their usual budget'),
      acknowledged_over_cap: z.boolean().optional().describe('True only after the customer, told the total is above the cap they named, said to go ahead anyway'),
      max_total: z.number().optional().describe('The maximum total the customer said out loud, for example 300 for "under 300". Pass it whenever they named one: the tool refuses to issue a confirmation above it.'),
    }),
    run: (user, args, ctx) =>
      guard(async () => {
        const cart = await getCartView(user)
        const preview = await previewOrder(user, cart, {
          acknowledgedHighValue: args.acknowledged_high_value,
          acknowledgedOverBudget: args.acknowledged_over_budget,
          acknowledgedOverCap: args.acknowledged_over_cap,
          maxTotal: args.max_total,
          customerTurn: ctx.customerTurn ?? null,
        })
        return ok({
          confirmation_id: preview.confirmation_id,
          expires_at: preview.expires_at,
          requires_confirmation: preview.requires_confirmation,
          question: preview.question,
          restaurant: cart.restaurant,
          items: cart.items.map((i) => ({ dish_id: i.dish_id, name: i.name, qty: i.qty, unit_price: i.unit_price, line_total: i.line_total })),
          subtotal: cart.subtotal,
          delivery_fee: cart.delivery_fee,
          tax: cart.tax,
          total: cart.total,
          currency: cart.currency,
        })
      }),
  },

  place_order: {
    description:
      'Place the order with the confirmation id from preview_order. Fails if the id is missing, expired, already used, from another customer, or if the cart changed after the preview.',
    schema: z.object({ confirmation_id: z.string().describe('The id returned by preview_order') }),
    run: (user, args, ctx) => guard(async () => ok(await placeOrder(user, args.confirmation_id, ctx.customerTurn ?? null))),
  },

  track_order: {
    description: 'Live status of one order with its timeline and the seconds until the next status. Omit order_id for the latest order.',
    schema: z.object({ order_id: z.string().optional().describe('Order id; omit for the latest order') }),
    run: (user, args) =>
      guard(async () => {
        if (args.order_id) return ok(await getOrder(user, args.order_id))
        const orders = await listOrders(user, 1)
        if (orders.length === 0) throw new AppError('no_orders', 'This customer has not placed an order yet.', 404)
        return ok(orders[0])
      }),
  },

  cancel_order: {
    description: 'Cancel an order that has not started cooking yet (PLACED or ACCEPTED).',
    schema: z.object({ order_id: z.string().describe('Order id from place_order or track_order') }),
    run: (user, args) =>
      guard(async () => {
        const order = await cancelOrder(user, args.order_id)
        return ok({ order_id: order.order_id, status: order.status, cancelled: true, total: order.total })
      }),
  },
} satisfies Record<string, ToolDef>

export type ToolName = keyof typeof TOOL_DEFS
export const TOOL_NAMES = Object.keys(TOOL_DEFS) as ToolName[]

export async function runTool(user: User, name: string, args: Record<string, unknown>, ctx: ToolContext = {}): Promise<ToolResult> {
  const def = (TOOL_DEFS as Record<string, ToolDef>)[name]
  if (!def) return { ok: false, error: 'unknown_tool', message: `No tool named ${name}. Available: ${TOOL_NAMES.join(', ')}` }
  const parsed = def.schema.safeParse(args ?? {})
  if (!parsed.success) {
    return { ok: false, error: 'bad_arguments', message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }
  }
  return def.run(user, parsed.data, ctx)
}
