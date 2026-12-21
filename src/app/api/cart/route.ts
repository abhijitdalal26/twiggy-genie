import { z } from 'zod'
import { addToCart, clearCart, getCartView, setCartItemQty } from '../../../services/carts'
import { errorResponse, json, requireUser } from '../../../lib/http'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const user = await requireUser(req)
    return json(await getCartView(user))
  } catch (e) {
    return errorResponse(e)
  }
}

const Post = z.object({ dish_id: z.string(), qty: z.number().int().min(1).max(20).optional() })

export async function POST(req: Request) {
  try {
    const user = await requireUser(req)
    const body = Post.parse(await req.json())
    return json(await addToCart(user, body.dish_id, body.qty ?? 1))
  } catch (e) {
    if (e instanceof z.ZodError) return json({ error: 'bad_request', message: 'dish_id is required' }, { status: 400 })
    return errorResponse(e)
  }
}

const Patch = z.object({ item_id: z.string(), qty: z.number().int().min(0).max(20) })

export async function PATCH(req: Request) {
  try {
    const user = await requireUser(req)
    const body = Patch.parse(await req.json())
    return json(await setCartItemQty(user, body.item_id, body.qty))
  } catch (e) {
    if (e instanceof z.ZodError) return json({ error: 'bad_request', message: 'item_id and qty are required' }, { status: 400 })
    return errorResponse(e)
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireUser(req)
    return json(await clearCart(user))
  } catch (e) {
    return errorResponse(e)
  }
}
