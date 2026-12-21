import { z } from 'zod'
import { createSession, login, publicUser } from '../../../../services/users'
import { errorResponse, json, sessionCookie } from '../../../../lib/http'

const Body = z.object({ email: z.string().email(), password: z.string() })

export async function POST(req: Request) {
  try {
    const body = Body.parse(await req.json())
    const user = await login(body.email, body.password)
    const token = await createSession(user.id)
    return json({ user: publicUser(user) }, { headers: { 'set-cookie': sessionCookie(token) } })
  } catch (e) {
    if (e instanceof z.ZodError) return json({ error: 'bad_request', message: 'Email and password are required.' }, { status: 400 })
    return errorResponse(e)
  }
}
