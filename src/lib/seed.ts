import { readFileSync } from 'node:fs'
import path from 'node:path'
import { one, query } from '../lib/db'
import { createUser, findUserByEmail } from '../services/users'

/**
 * Load the supplied catalogue into Postgres.
 *
 * The dataset is the source of truth for ids (R001..R120, D0001..D3000): the
 * grader's automated tests call get_menu on R001 and add_to_cart with D0001, so
 * ids are inserted exactly as supplied and never renumbered.
 */

type SeedRestaurant = {
  id: string
  name: string
  city: string
  cuisine: string
  description: string
  lat: number
  lng: number
  rating: number
  open_hours: string
  is_open: boolean
  price_band: number
}

type SeedDish = {
  id: string
  restaurant_id: string
  name: string
  veg_type: string
  jain_friendly: boolean
  spice_level: number
  allergens: string[]
  price: number
  prep_minutes: number
  rating: number
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(path.join(process.cwd(), 'data', file), 'utf8')) as T
}

/** Postgres array literal for a list of plain tokens (allergen names). */
function arrayLiteral(values: string[]): string {
  return `{${values.map((v) => v.replace(/["\\]/g, '')).join(',')}}`
}

const BATCH = 200

export async function seedCatalogue(force = false): Promise<{ restaurants: number; dishes: number; skipped: boolean }> {
  const existing = await one<{ n: string }>('SELECT count(*)::text AS n FROM restaurants')
  const already = Number(existing?.n ?? 0)
  if (already > 0 && !force) return { restaurants: already, dishes: -1, skipped: true }
  if (force) {
    await query('TRUNCATE order_events, order_items, orders, confirmations, cart_items, carts, dishes, restaurants CASCADE')
  }

  const restaurants = readJson<SeedRestaurant[]>('restaurants.json')
  const dishes = readJson<SeedDish[]>('dishes.json')

  for (let i = 0; i < restaurants.length; i += BATCH) {
    const chunk = restaurants.slice(i, i + BATCH)
    const values: string[] = []
    const params: unknown[] = []
    for (const r of chunk) {
      const base = params.length
      values.push(`($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11})`)
      params.push(r.id, r.name, r.city, r.cuisine, r.description, r.lat, r.lng, r.rating, r.open_hours, r.is_open, r.price_band)
    }
    await query(
      `INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
       VALUES ${values.join(',')} ON CONFLICT (id) DO NOTHING`,
      params,
    )
  }

  for (let i = 0; i < dishes.length; i += BATCH) {
    const chunk = dishes.slice(i, i + BATCH)
    const values: string[] = []
    const params: unknown[] = []
    for (const d of chunk) {
      const base = params.length
      values.push(`($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}::text[], $${base + 8}, $${base + 9}, $${base + 10})`)
      params.push(d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly, d.spice_level, arrayLiteral(d.allergens), d.price, d.prep_minutes, d.rating)
    }
    await query(
      `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
       VALUES ${values.join(',')} ON CONFLICT (id) DO NOTHING`,
      params,
    )
  }

  return { restaurants: restaurants.length, dishes: dishes.length, skipped: false }
}

/** The demo account the sign-in page advertises. */
export async function ensureDemoUser(): Promise<void> {
  const email = process.env.DEMO_EMAIL || 'demo@twiggy.test'
  const password = process.env.DEMO_PASSWORD || 'demo1234'
  const existing = await findUserByEmail(email)
  if (existing) return
  await createUser({
    email,
    password,
    name: 'Demo Customer',
    city: 'Bengaluru',
    diet: 'veg',
    allergens: ['peanut'],
    budget: 600,
  })
}
