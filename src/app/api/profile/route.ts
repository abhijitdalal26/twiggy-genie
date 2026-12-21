import { z } from 'zod'
import { errorResponse, json, requireUser } from '../../../lib/http'
import { publicUser, updateProfile } from '../../../services/users'

const Patch = z.object({
  name: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  diet: z.enum(['veg', 'eggetarian', 'nonveg', 'jain']).optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.number().int().positive().nullable().optional(),
})

export async function GET(req: Request) {
  try {
    const user = await requireUser(req)
    return json({ user: publicUser(user) })
  } catch (e) {
    return errorResponse(e)
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireUser(req)
    const body = Patch.parse(await req.json())
    const updated = await updateProfile(user.id, {
      name: body.name,
      address_line: body.address,
      city: body.city,
      diet: body.diet,
      allergens: body.allergens,
      budget: body.budget === undefined ? undefined : body.budget,
    })
    return json({ user: publicUser(updated) })
  } catch (e) {
    if (e instanceof z.ZodError) return json({ error: 'bad_request', message: e.issues[0]?.message ?? 'Invalid input' }, { status: 400 })
    return errorResponse(e)
  }
}
