import { errorResponse, json, requireUser } from '../../../../lib/http'
import { getOrder } from '../../../../services/orders'

export const dynamic = 'force-dynamic'

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    return json({ order: await getOrder(user, id) })
  } catch (e) {
    return errorResponse(e)
  }
}
