import { errorResponse, json, requireUser } from '../../../../../lib/http'
import { cancelOrder } from '../../../../../services/orders'

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    return json({ order: await cancelOrder(user, id) })
  } catch (e) {
    return errorResponse(e)
  }
}
