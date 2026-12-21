import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

/**
 * Tokens (sessions and MCP bearer tokens) are 32 random bytes, base64url.
 * We store only a SHA-256 hash, so a database leak does not hand out live
 * tokens. Passwords use scrypt with a per-user salt.
 */

export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const derived = scryptSync(password, salt, 64).toString('hex')
  return `scrypt:${salt}:${derived}`
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored) return false
  const [scheme, salt, digest] = stored.split(':')
  if (scheme !== 'scrypt' || !salt || !digest) return false
  const derived = scryptSync(password, salt, 64)
  const expected = Buffer.from(digest, 'hex')
  return derived.length === expected.length && timingSafeEqual(derived, expected)
}

export function bearerFromHeader(header: string | null): string | null {
  if (!header) return null
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  return match ? match[1].trim() : null
}
