import { z } from 'zod'
import { createSession, createUser, publicUser } from '../../../../services/users'
import { errorResponse, json, sessionCookie } from '../../../../lib/http'

const Body = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Use at least 8 characters'),
  name: z.string().optional(),
  city: z.string(),
  address: z.string().optional(),
  diet: z.enum(['veg', 'eggetarian', 'nonveg', 'jain']).optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().int().positive().optional(),
})

export async function POST(req: Request) {
  try {
    const body = Body.parse(await req.json())
    const user = await createUser({
      email: body.email,
      password: body.password,
      name: body.name,
      addressLine: body.address,
      city: body.city,
      diet: body.diet,
      allergens: body.allergens,
      budget: body.budget ?? null,
    })
    const token = await createSession(user.id)
    return json({ user: publicUser(user) }, { status: 201, headers: { 'set-cookie': sessionCookie(token) } })
  } catch (e) {
    if (e instanceof z.ZodError) return json({ error: 'bad_request', message: e.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
    return errorResponse(e)
  }
}
