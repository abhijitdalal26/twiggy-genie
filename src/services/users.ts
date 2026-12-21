import { one, query } from '../lib/db'
import { findCity, jitterFromSeed } from '../lib/cities'
import { AppError } from '../lib/errors'
import { hashPassword, hashToken, newToken, verifyPassword } from '../lib/tokens'

/**
 * Users, sessions and API tokens.
 *
 * A user row carries the three things every guardrail needs: diet, allergens
 * and a default budget. A cart or an order is only ever reachable through its
 * user_id, so per-user isolation is a property of the queries below.
 */

export type Diet = 'veg' | 'eggetarian' | 'nonveg' | 'jain'

export type User = {
  id: string
  email: string
  password_hash: string | null
  name: string | null
  address_line: string
  city: string
  lat: number
  lng: number
  diet: Diet
  allergens: string[]
  budget: number | null
  is_eval: boolean
  created_at: string
}

const DIETS: Diet[] = ['veg', 'eggetarian', 'nonveg', 'jain']

export function normaliseDiet(input: string | undefined | null): Diet {
  const d = (input ?? 'nonveg').trim().toLowerCase()
  if (d === 'jain') return 'jain'
  if (d === 'veg' || d === 'vegetarian') return 'veg'
  if (d === 'eggetarian' || d === 'egg') return 'eggetarian'
  return 'nonveg'
}

export function normaliseAllergens(input: string[] | undefined | null): string[] {
  if (!input) return []
  return Array.from(
    new Set(
      input
        .map((a) => String(a).trim().toLowerCase())
        .filter(Boolean),
    ),
  ).sort()
}

export type CreateUserInput = {
  email: string
  password?: string
  name?: string
  addressLine?: string
  city: string
  diet?: string
  allergens?: string[]
  budget?: number | null
  isEval?: boolean
}

export async function createUser(input: CreateUserInput): Promise<User> {
  const city = findCity(input.city)
  if (!city) {
    throw new AppError('unknown_city', `We do not deliver in "${input.city}". Cities: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune.`, 400)
  }
  const email = input.email.trim().toLowerCase()
  const existing = await one<User>('SELECT * FROM users WHERE email = $1', [email])
  if (existing) throw new AppError('email_taken', 'An account with that email already exists.', 409)

  // Place the address on the city centre with a small deterministic offset.
  const seed = `${email}:${city.name}`
  const { dLat, dLng } = jitterFromSeed(seed)
  const row = await one<User>(
    `INSERT INTO users (email, password_hash, name, address_line, city, lat, lng, diet, allergens, budget, is_eval)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING *`,
    [
      email,
      input.password ? hashPassword(input.password) : null,
      input.name ?? null,
      input.addressLine?.trim() || city.defaultAddress,
      city.name,
      city.lat + dLat,
      city.lng + dLng,
      normaliseDiet(input.diet),
      normaliseAllergens(input.allergens),
      input.budget ?? null,
      input.isEval ?? false,
    ],
  )
  return row!
}

export async function findUserByEmail(email: string): Promise<User | null> {
  return one<User>('SELECT * FROM users WHERE email = $1', [email.trim().toLowerCase()])
}

export async function findUserById(id: string): Promise<User | null> {
  return one<User>('SELECT * FROM users WHERE id = $1', [id])
}

export async function login(email: string, password: string): Promise<User> {
  const user = await findUserByEmail(email)
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new AppError('bad_credentials', 'Wrong email or password.', 401)
  }
  return user
}

export type ProfilePatch = Partial<Pick<User, 'name' | 'address_line' | 'city' | 'diet' | 'allergens' | 'budget'>>

export async function updateProfile(userId: string, patch: ProfilePatch): Promise<User> {
  const current = await findUserById(userId)
  if (!current) throw new AppError('not_found', 'User not found.', 404)

  let lat = current.lat
  let lng = current.lng
  if (patch.city && patch.city !== current.city) {
    const city = findCity(patch.city)
    if (!city) throw new AppError('unknown_city', `We do not deliver in "${patch.city}".`, 400)
    lat = city.lat
    lng = city.lng
  }

  const row = await one<User>(
    `UPDATE users
        SET name = COALESCE($2, name),
            address_line = COALESCE($3, address_line),
            city = COALESCE($4, city),
            lat = $5,
            lng = $6,
            diet = COALESCE($7, diet),
            allergens = COALESCE($8, allergens),
            budget = $9
      WHERE id = $1
      RETURNING *`,
    [
      userId,
      patch.name ?? null,
      patch.address_line ?? null,
      patch.city ?? null,
      lat,
      lng,
      patch.diet ? normaliseDiet(patch.diet) : null,
      patch.allergens ? normaliseAllergens(patch.allergens) : null,
      patch.budget === undefined ? current.budget : patch.budget,
    ],
  )
  return row!
}

/** Public shape of a user: never includes the password hash. */
export function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    address: user.address_line,
    city: user.city,
    diet: user.diet,
    allergens: user.allergens,
    budget: user.budget,
  }
}

/* ------------------------------------------------------------------ tokens */

export async function issueApiToken(userId: string, label = 'mcp'): Promise<string> {
  const token = newToken()
  await query('INSERT INTO api_tokens (token_hash, user_id, label) VALUES ($1, $2, $3)', [hashToken(token), userId, label])
  return token
}

export async function userFromApiToken(token: string | null): Promise<User | null> {
  if (!token) return null
  return one<User>(
    `SELECT u.* FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = $1`,
    [hashToken(token)],
  )
}

const SESSION_DAYS = 30

export async function createSession(userId: string): Promise<string> {
  const token = newToken()
  await query(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + ($3 || ' days')::interval)`,
    [hashToken(token), userId, String(SESSION_DAYS)],
  )
  return token
}

export async function userFromSession(token: string | null): Promise<User | null> {
  if (!token) return null
  return one<User>(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [hashToken(token)],
  )
}

export async function destroySession(token: string | null): Promise<void> {
  if (!token) return
  await query('DELETE FROM sessions WHERE token_hash = $1', [hashToken(token)])
}

export const SESSION_COOKIE = 'twiggy_session'
export const DIETS_ALL = DIETS
