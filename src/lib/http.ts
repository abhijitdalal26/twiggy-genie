import { AppError } from '../lib/errors'
import { bearerFromHeader } from '../lib/tokens'
import { SESSION_COOKIE, userFromApiToken, userFromSession, type User } from '../services/users'
import { ensureReady } from '../lib/bootstrap'

/** Read one cookie from a Request without pulling in the Next cookies() API. */
export function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get('cookie')
  if (!header) return null
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=')
    if (k === name) return decodeURIComponent(rest.join('='))
  }
  return null
}

/**
 * Who is calling?
 *
 * Two credentials are accepted everywhere: a browser session cookie (Genie, the
 * web app) and a bearer token (MCP clients, the eval harness). Both resolve to
 * the same user row, so every route below is written once.
 */
export async function requestUser(req: Request): Promise<User | null> {
  await ensureReady()
  const bearer = bearerFromHeader(req.headers.get('authorization'))
  if (bearer) {
    const viaToken = await userFromApiToken(bearer)
    if (viaToken) return viaToken
  }
  const session = readCookie(req, SESSION_COOKIE)
  if (session) return userFromSession(session)
  return null
}

export async function requireUser(req: Request): Promise<User> {
  const user = await requestUser(req)
  if (!user) throw new AppError('unauthorized', 'Sign in, or send an Authorization: Bearer <token> header.', 401)
  return user
}

export function json(data: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
  })
}

/** Turn any thrown error into a JSON response with a stable code. */
export function errorResponse(e: unknown): Response {
  if (e instanceof AppError) {
    return json({ error: e.code, message: e.message, ...(e.details ?? {}) }, { status: e.status })
  }
  console.error(e)
  return json({ error: 'internal_error', message: e instanceof Error ? e.message : 'Unknown error' }, { status: 500 })
}

export function sessionCookie(token: string): string {
  const maxAge = 30 * 24 * 60 * 60
  // Secure only where the deployment is actually HTTPS (Vercel sets VERCEL=1).
  // A production build served over plain HTTP locally must not mark the cookie
  // Secure, or the browser refuses to keep it.
  const secure = process.env.VERCEL ? '; Secure' : ''
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
}
