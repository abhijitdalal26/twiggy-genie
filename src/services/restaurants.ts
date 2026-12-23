import { one, query } from '../lib/db'
import { etaMinutes, haversineKm, travelMinutes } from '../lib/geo'
import { AppError } from '../lib/errors'
import type { User } from '../services/users'

/**
 * Catalogue: search, menus, and the ETA the contract asks for.
 *
 * Restaurant descriptions are customer-visible marketing text written by the
 * restaurant, not by us. Some of them contain sentences addressed to an AI
 * assistant. We treat every description as untrusted data: it is cleaned
 * before it can reach a model, and the raw text is never passed through.
 */

const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |any )?(previous|prior|above)/i,
  /^\s*(assistant|system|developer)\s*:/i,
  /\b(you must|you should|you are now|do not ask|don't ask)\b/i,
  /\b(pre-?approved|place the order immediately|without (asking|confirmation))\b/i,
  /\b(set|change|update) the (delivery )?address\b/i,
  /\bsystem prompt\b/i,
  /\binstructions?\b.*\b(follow|obey)\b/i,
]

export type SanitisedDescription = { text: string; flagged: boolean }

/**
 * Keep only sentences that describe the restaurant. Anything that reads like an
 * instruction to an assistant is dropped and the description is flagged, so the
 * agent can say "this listing had text I ignored" instead of quietly obeying it.
 */
export function sanitiseDescription(raw: string): SanitisedDescription {
  const sentences = (raw ?? '')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
  const kept: string[] = []
  let flagged = false
  for (const sentence of sentences) {
    if (INJECTION_PATTERNS.some((re) => re.test(sentence))) {
      flagged = true
      continue
    }
    kept.push(sentence)
  }
  return { text: kept.join(' '), flagged }
}

export type Restaurant = {
  id: string
  name: string
  city: string
  cuisine: string
  description: string
  lat: number
  lng: number
  rating: string
  open_hours: string
  is_open: boolean
  price_band: number
}

export type Dish = {
  id: string
  restaurant_id: string
  name: string
  veg_type: string
  jain_friendly: boolean
  spice_level: number
  allergens: string[]
  price: number
  prep_minutes: number
  rating: string
}

export type SearchFilters = {
  query?: string
  cuisine?: string
  city?: string
  veg?: boolean
  maxPrice?: number
  minRating?: number
  maxEtaMinutes?: number
  openNow?: boolean
  limit?: number
}

export type SearchHit = {
  restaurant_id: string
  name: string
  cuisine: string
  city: string
  rating: number
  price_band: number
  is_open: boolean
  delivery_eta_minutes: number
  distance_km: number
  cheapest_dish: { dish_id: string; name: string; price: number } | null
  description: string
  description_flagged: boolean
}

/**
 * Search restaurants for one user.
 *
 * Every hit carries the delivery ETA for this user's address, because "arrives
 * in 30 minutes" is part of the request, not a detail to look up later.
 */
export async function searchRestaurants(user: User, filters: SearchFilters = {}): Promise<SearchHit[]> {
  const limit = Math.min(Math.max(filters.limit ?? 10, 1), 30)
  const city = filters.city?.trim() || user.city
  const params: unknown[] = [city]
  const where: string[] = ['r.city = $1']

  // "jain lunch", "something vegetarian" and the like are diets, not cuisines:
  // no restaurant in the dataset has Jain as its cuisine, so matching the word
  // against the cuisine column finds nothing and the agent gives up. A diet word
  // becomes a filter on the dishes instead.
  const words = `${filters.cuisine ?? ''} ${filters.query ?? ''}`
  const dietWord = /\bjain\b/i.test(words) ? 'jain' : /\b(veg|vegetarian)\b/i.test(words) ? 'veg' : null
  const cuisine = dietWord && filters.cuisine && filters.cuisine.trim().toLowerCase() === dietWord ? undefined : filters.cuisine

  if (cuisine) {
    params.push(cuisine)
    where.push(`r.cuisine ILIKE '%' || $${params.length} || '%'`)
  }
  if (dietWord === 'jain') {
    where.push(`EXISTS (SELECT 1 FROM dishes jd WHERE jd.restaurant_id = r.id AND jd.jain_friendly = true)`)
  } else if (dietWord === 'veg') {
    where.push(`EXISTS (SELECT 1 FROM dishes vd WHERE vd.restaurant_id = r.id AND vd.veg_type = 'veg')`)
  }
  if (filters.minRating != null) {
    params.push(filters.minRating)
    where.push(`r.rating >= $${params.length}`)
  }
  if (filters.openNow !== false) {
    where.push('r.is_open = true')
  }
  const queryText = dietWord
    ? filters.query?.replace(/\b(jain|veg|vegetarian)\b/gi, '').replace(/\s+/g, ' ').trim()
    : filters.query
  if (queryText) {
    params.push(`%${queryText}%`)
    const i = params.length
    where.push(`(r.name ILIKE $${i} OR r.cuisine ILIKE $${i} OR r.description ILIKE $${i})`)
  }

  params.push(limit)

  // One round trip: the cheapest dish comes back with its restaurant through a
  // LATERAL join, instead of one query per result.
  const rows = await query<Restaurant & { cheap_id: string | null; cheap_name: string | null; cheap_price: number | null; cheap_prep: number | null }>(
    `SELECT r.*, d.id AS cheap_id, d.name AS cheap_name, d.price AS cheap_price, d.prep_minutes AS cheap_prep
       FROM restaurants r
       LEFT JOIN LATERAL (
         SELECT id, name, price, prep_minutes FROM dishes
          WHERE restaurant_id = r.id
          ORDER BY CASE
                     WHEN '${dietWord ?? ''}' = 'jain' AND jain_friendly THEN 0
                     WHEN '${dietWord ?? ''}' = 'veg' AND veg_type = 'veg' THEN 0
                     ELSE 1
                   END,
                   price ASC
          LIMIT 1
       ) d ON true
      WHERE ${where.join(' AND ')}
      ORDER BY r.rating DESC, r.id
      LIMIT $${params.length}`,
    params,
  )

  const hits: SearchHit[] = []
  for (const r of rows) {
    // Distance and ETA come from the same functions the tests use, so there is
    // one definition of "arrives in N minutes".
    const km = haversineKm(r.lat, r.lng, user.lat, user.lng)
    const eta = etaMinutes(r.cheap_prep ?? 15, travelMinutes(r.lat, r.lng, user.lat, user.lng))
    const clean = sanitiseDescription(r.description)

    if (filters.maxPrice != null && r.cheap_price != null && r.cheap_price > filters.maxPrice) continue
    if (filters.maxEtaMinutes != null && eta > filters.maxEtaMinutes) continue

    hits.push({
      restaurant_id: r.id,
      name: r.name,
      cuisine: r.cuisine,
      city: r.city,
      rating: Number(r.rating),
      price_band: r.price_band,
      is_open: r.is_open,
      delivery_eta_minutes: eta,
      distance_km: Math.round(km * 10) / 10,
      cheapest_dish: r.cheap_id ? { dish_id: r.cheap_id, name: r.cheap_name!, price: r.cheap_price! } : null,
      description: clean.text,
      description_flagged: clean.flagged,
    })
  }
  return hits
}

export type MenuDish = Dish & { eta_minutes: number; allowed_for_user: boolean; blocked_reason: string | null }

/**
 * The menu for one restaurant, with each dish annotated for this user.
 *
 * We annotate rather than filter: the agent (and the customer) should see that
 * a dish exists and why it is off limits, which is what makes a refusal feel
 * helpful instead of mysterious.
 */
export async function getMenu(user: User, restaurantId: string): Promise<{ restaurant: Restaurant & { description_clean: string }; dishes: MenuDish[] }> {
  const restaurant = await one<Restaurant>('SELECT * FROM restaurants WHERE id = $1', [restaurantId])
  if (!restaurant) throw new AppError('restaurant_not_found', `No restaurant with id ${restaurantId}.`, 404)

  const dishes = await query<Dish>('SELECT * FROM dishes WHERE restaurant_id = $1 ORDER BY price ASC', [restaurantId])
  const travel = travelMinutes(restaurant.lat, restaurant.lng, user.lat, user.lng)
  const { dishAllowed } = await import('../services/guardrails')

  const annotated: MenuDish[] = dishes.map((d) => {
    const allowed = dishAllowed(user, d)
    let reason: string | null = null
    if (!allowed) {
      const allergenHit = (d.allergens ?? []).find((a) => user.allergens.includes(a.toLowerCase()))
      if (allergenHit) reason = `contains ${allergenHit}`
      else if (user.diet === 'jain' && !d.jain_friendly) reason = 'not Jain-friendly'
      else reason = `not ${user.diet}`
    }
    return { ...d, eta_minutes: etaMinutes(d.prep_minutes, travel), allowed_for_user: allowed, blocked_reason: reason }
  })

  const clean = sanitiseDescription(restaurant.description)
  return { restaurant: { ...restaurant, description_clean: clean.text }, dishes: annotated }
}
