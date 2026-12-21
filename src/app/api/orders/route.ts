import { z } from 'zod'
import { listOrders, placeOrder } from '../../../services/orders'
import { errorResponse, json, requireUser } from '../../../lib/http'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const user = await requireUser(req)
    return json({ orders: await listOrders(user, 20) })
  } catch (e) {
    return errorResponse(e)
  }
}

const Body = z.object({ confirmation_id: z.string() })

export async function POST(req: Request) {
  try {
    const user = await requireUser(req)
    const body = Body.parse(await req.json())
    const order = await placeOrder(user, body.confirmation_id)
    return json({ order }, { status: 201 })
  } catch (e) {
    if (e instanceof z.ZodError) return json({ error: 'bad_request', message: 'confirmation_id is required' }, { status: 400 })
    return errorResponse(e)
  }
}
