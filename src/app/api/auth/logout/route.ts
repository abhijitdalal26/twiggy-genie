import { clearedSessionCookie, json, readCookie } from '../../../../lib/http'
import { destroySession, SESSION_COOKIE } from '../../../../services/users'

export async function POST(req: Request) {
  await destroySession(readCookie(req, SESSION_COOKIE))
  return json({ ok: true }, { headers: { 'set-cookie': clearedSessionCookie() } })
}
