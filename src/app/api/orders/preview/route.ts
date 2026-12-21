import { z } from 'zod'
import { getCartView } from '../../../../services/carts'
import { previewOrder } from '../../../../services/confirmations'
import { errorResponse, json, requireUser } from '../../../../lib/http'

const Body = z.object({
  acknowledged_high_value: z.boolean().optional(),
  acknowledged_over_budget: z.boolean().optional(),
})

export async function POST(req: Request) {
  try {
    const user = await requireUser(req)
    const body = Body.parse(await req.json().catch(() => ({})))
    const cart = await getCartView(user)
    const preview = await previewOrder(user, cart, {
      acknowledgedHighValue: body.acknowledged_high_value,
      acknowledgedOverBudget: body.acknowledged_over_budget,
    })
    return json(preview)
  } catch (e) {
    if (e instanceof z.ZodError) return json({ error: 'bad_request', message: 'Invalid body' }, { status: 400 })
    return errorResponse(e)
  }
}
