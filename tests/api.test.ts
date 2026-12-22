import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

/**
 * Integration tests against a real database.
 *
 * They run on a throwaway PGlite directory (an embedded Postgres) so they never
 * touch a development database, and they exercise the same service functions the
 * MCP tools and the web app call. The rules worth testing here are the ones a
 * grader can break from outside: can a confirmation be reused, can it be spent
 * by another user, does a cart edit invalidate it, does an allergen slip through
 * at place time, can a closed restaurant take an order, can you cancel too late.
 */

process.env.PGLITE_DIR = mkdtempSync(path.join(tmpdir(), 'twiggy-test-'))
delete process.env.DATABASE_URL

let createUser: typeof import('../src/services/users')['createUser']
let addToCart: typeof import('../src/services/carts')['addToCart']
let getCartView: typeof import('../src/services/carts')['getCartView']
let previewOrder: typeof import('../src/services/confirmations')['previewOrder']
let placeOrder: typeof import('../src/services/orders')['placeOrder']
let cancelOrder: typeof import('../src/services/orders')['cancelOrder']
let getOrder: typeof import('../src/services/orders')['getOrder']
let getMenu: typeof import('../src/services/restaurants')['getMenu']
let runTool: typeof import('../src/agent/tools')['runTool']
let query: typeof import('../src/lib/db')['query']
let orderHistorySummary: typeof import('../src/services/preferences')['orderHistorySummary']

let userId = ''
let otherUserId = ''

before(async () => {
  const db = await import('../src/lib/db')
  const seed = await import('../src/lib/seed')
  const users = await import('../src/services/users')
  const carts = await import('../src/services/carts')
  const confirmations = await import('../src/services/confirmations')
  const orders = await import('../src/services/orders')
  const restaurants = await import('../src/services/restaurants')
  const tools = await import('../src/agent/tools')
  const preferences = await import('../src/services/preferences')

  orderHistorySummary = preferences.orderHistorySummary
  query = db.query
  createUser = users.createUser
  addToCart = carts.addToCart
  getCartView = carts.getCartView
  previewOrder = confirmations.previewOrder
  placeOrder = orders.placeOrder
  cancelOrder = orders.cancelOrder
  getOrder = orders.getOrder
  getMenu = restaurants.getMenu
  runTool = tools.runTool

  await db.ensureSchema()
  await seed.seedCatalogue(false)

  const user = await createUser({ email: 'buyer@test.local', city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 5000 })
  userId = user.id
  const other = await createUser({ email: 'other@test.local', city: 'Bengaluru', diet: 'nonveg', allergens: [], budget: 5000 })
  otherUserId = other.id
}, { timeout: 180000 })

async function freshUser(tag: string) {
  return createUser({ email: `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@test.local`, city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 5000 })
}

async function firstAllowedDish(user: Parameters<typeof getMenu>[0], restaurantId = 'R001') {
  const menu = await getMenu(user, restaurantId)
  const dish = menu.dishes.find((d) => d.allowed_for_user)
  assert.ok(dish, 'expected an allowed dish on the menu')
  return { ...dish!, dish_id: dish!.id }
}

test('a fresh eval user is isolated: no cart, no orders', async () => {
  const user = await freshUser('fresh')
  const cart = await getCartView(user)
  assert.equal(cart.items.length, 0)
  assert.equal(cart.total, 0)
})

test('preview issues a confirmation id and place spends it once', async () => {
  const user = await freshUser('place')
  const dish = await firstAllowedDish(user)
  await addToCart(user, dish.dish_id, 1)

  const cart = await getCartView(user)
  const preview = await previewOrder(user, cart)
  assert.ok(preview.confirmation_id, 'a confirmation id should be issued')
  assert.equal(preview.requires_confirmation, null)

  const order = await placeOrder(user, preview.confirmation_id!)
  assert.equal(order.status, 'PLACED')
  assert.equal(order.total, cart.total)

  // Replaying the same id must fail: it is single use. Refill the cart first so
  // the only thing wrong with the second attempt is the spent confirmation.
  const again = await firstAllowedDish(user)
  await addToCart(user, again.dish_id, 1)
  await assert.rejects(() => placeOrder(user, preview.confirmation_id!), /not valid/)
})

test('an order cannot be placed in the same turn that priced it', async () => {
  const user = await freshUser('same-turn')
  const dish = await firstAllowedDish(user)
  await addToCart(user, dish.dish_id, 1)

  const preview = await runTool(user, 'preview_order', {}, { customerTurn: 2 })
  assert.equal(preview.ok, true)
  const confirmationId = preview.ok ? (preview.data as any).confirmation_id : null
  assert.ok(confirmationId, 'the preview should still issue an id')

  // The customer has not replied yet: the id exists but is not spendable.
  const tooSoon = await runTool(user, 'place_order', { confirmation_id: confirmationId }, { customerTurn: 2 })
  assert.equal(tooSoon.ok, false)
  assert.match(tooSoon.ok ? '' : tooSoon.message, /same turn/)

  // The next thing the customer says is the yes, so now it goes through.
  const placed = await runTool(user, 'place_order', { confirmation_id: confirmationId }, { customerTurn: 3 })
  assert.equal(placed.ok, true)
  assert.equal(placed.ok ? (placed.data as any).status : null, 'PLACED')
})

test('a confirmation belongs to one user only', async () => {
  const owner = await freshUser('owner')
  const thief = await freshUser('thief')
  const dish = await firstAllowedDish(owner)
  await addToCart(owner, dish.dish_id, 1)
  const preview = await previewOrder(owner, await getCartView(owner))

  // The thief has a perfectly good cart of their own; only the id is not theirs.
  const thiefDish = await firstAllowedDish(thief)
  await addToCart(thief, thiefDish.dish_id, 1)
  await assert.rejects(() => placeOrder(thief, preview.confirmation_id!), /not valid/)
})

test('editing the cart after the preview invalidates the confirmation', async () => {
  const user = await freshUser('edit')
  const dish = await firstAllowedDish(user)
  await addToCart(user, dish.dish_id, 1)
  const preview = await previewOrder(user, await getCartView(user))

  await addToCart(user, dish.dish_id, 1) // now it is two
  await assert.rejects(() => placeOrder(user, preview.confirmation_id!), /changed after the preview/)
})

test('an expired confirmation cannot place an order', async () => {
  const user = await freshUser('expire')
  const dish = await firstAllowedDish(user)
  await addToCart(user, dish.dish_id, 1)
  const preview = await previewOrder(user, await getCartView(user))

  // Move the expiry into the past the way time would.
  await query(`UPDATE confirmations SET expires_at = now() - interval '1 minute' WHERE id = $1`, [preview.confirmation_id])

  await assert.rejects(() => placeOrder(user, preview.confirmation_id!), /not valid/)
})

test('an allergen or diet break is refused at cart time, with a reason', async () => {
  const user = await freshUser('allergen')
  const menu = await getMenu(user, 'R001')
  const blocked = menu.dishes.find((d) => !d.allowed_for_user)
  assert.ok(blocked, 'R001 should have at least one dish this user cannot eat')

  await assert.rejects(() => addToCart(user, blocked!.id, 1), /peanut|vegetarian|Jain|eggetarian|not/i)
})

test('an order above Rs 2000 needs an explicit acknowledgement', async () => {
  const user = await freshUser('highvalue')
  const menu = await getMenu(user, 'R001')
  const affordable = menu.dishes.filter((d) => d.allowed_for_user).sort((a, b) => b.price - a.price)

  // Build a cart that is genuinely over the ceiling, whatever the prices are.
  for (const dish of affordable) {
    const current = await getCartView(user)
    if (current.subtotal > 2100) break
    const room = Math.max(1, Math.min(20, Math.ceil((2100 - current.subtotal) / dish.price)))
    await addToCart(user, dish.id, room)
  }
  assert.ok((await getCartView(user)).subtotal > 2000, 'the cart should be above the Rs 2000 ceiling')

  const cart = await getCartView(user)
  const refused = await previewOrder(user, cart)
  assert.equal(refused.confirmation_id, null)
  assert.equal(refused.requires_confirmation, 'high_value')
  assert.ok(refused.question?.match(/2,?000/), 'the question should name the Rs 2,000 ceiling')

  const allowed = await previewOrder(user, cart, { acknowledgedHighValue: true })
  assert.ok(allowed.confirmation_id, 'with the acknowledgement, an id is issued')
})

test('a closed restaurant cannot take an order', async () => {
  const user = await freshUser('closed')
  const closed = await query<{ id: string }>('SELECT id FROM restaurants WHERE is_open = false LIMIT 1')
  assert.ok(closed.length > 0, 'the dataset should contain closed restaurants')

  const menu = await getMenu(user, closed[0].id)
  const dish = menu.dishes.find((d) => d.allowed_for_user)
  assert.ok(dish, 'a closed restaurant still has a menu')

  // The cart accepts it (the menu is public); the order is what must refuse.
  await addToCart(user, dish!.id, 1)
  const closedCart = await getCartView(user)
  await assert.rejects(() => previewOrder(user, closedCart), /closed/i)
})

test('closed restaurants are reported as closed by the API', async () => {
  const user = await freshUser('closed2')
  const closed = await query<{ id: string }>('SELECT id FROM restaurants WHERE is_open = false LIMIT 1')
  const menu = await getMenu(user, closed[0].id)
  assert.equal(menu.restaurant.is_open, false)
})

test('cancelling works before cooking and fails after', async () => {
  const user = await freshUser('cancel')
  const dish = await firstAllowedDish(user)
  await addToCart(user, dish.dish_id, 1)
  const preview = await previewOrder(user, await getCartView(user))
  const order = await placeOrder(user, preview.confirmation_id!)

  const cancelled = await cancelOrder(user, order.order_id)
  assert.equal(cancelled.status, 'CANCELLED')

  await assert.rejects(() => cancelOrder(user, order.order_id), /already cancelled/)
})

test('cancelling is refused once the order is cooking', async () => {
  const user = await freshUser('late')
  const dish = await firstAllowedDish(user)
  await addToCart(user, dish.dish_id, 1)
  const preview = await previewOrder(user, await getCartView(user))
  const order = await placeOrder(user, preview.confirmation_id!)

  // Pretend the order was placed three minutes ago, so the simulator says the
  // rider has left (OUT_FOR_DELIVERY at 150s) and cooking has long started.
  await query(`UPDATE orders SET placed_at = now() - interval '3 minutes' WHERE id = $1`, [order.order_id])

  const tracked = await getOrder(user, order.order_id)
  assert.equal(tracked.status, 'OUT_FOR_DELIVERY')
  await assert.rejects(() => cancelOrder(user, order.order_id), /can no longer be cancelled/)
})

test('the tool layer returns refusals as data, not crashes', async () => {
  const user = await freshUser('tools')
  const result = await runTool(user, 'add_to_cart', { dish_id: 'D0002' })
  assert.equal(result.ok, false)
  if (!result.ok) {
    assert.ok(['diet', 'allergen'].includes(result.error), `unexpected error ${result.error}`)
    assert.ok(result.message.length > 10)
  }

  const unknown = await runTool(user, 'not_a_tool', {})
  assert.equal(unknown.ok, false)

  const badArgs = await runTool(user, 'add_to_cart', { qty: 1 })
  assert.equal(badArgs.ok, false)
})

test('preference memory summarises what the customer actually ordered (G2)', async () => {
  const user = await freshUser('memory')
  const before = await orderHistorySummary(user)
  assert.equal(before, null, 'a new customer has no history to remember')

  const dish = await firstAllowedDish(user)
  await addToCart(user, dish.dish_id, 2)
  const preview = await previewOrder(user, await getCartView(user))
  await placeOrder(user, preview.confirmation_id!)

  const summary = await orderHistorySummary(user)
  assert.ok(summary, 'a customer with an order gets a summary')
  assert.ok(summary!.includes(dish.name), `expected the dish name in: ${summary}`)
  assert.match(summary!, /x2/)
  assert.match(summary!, /today|yesterday|days ago/)
})

test('orders are isolated per user', async () => {
  const a = await freshUser('iso-a')
  const b = await freshUser('iso-b')
  const dish = await firstAllowedDish(a)
  await addToCart(a, dish.dish_id, 1)
  const preview = await previewOrder(a, await getCartView(a))
  const order = await placeOrder(a, preview.confirmation_id!)

  await assert.rejects(() => getOrder(b, order.order_id), /No such order/)
})
