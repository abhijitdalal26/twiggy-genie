import { errorResponse, requireUser } from '../../../../../lib/http'
import { getOrder } from '../../../../../services/orders'

/**
 * Live order tracking over Server-Sent Events (G3).
 *
 * The simulator is clock-driven, so a reader that re-reads the order every few
 * seconds sees each transition. We send an event whenever the status changes and
 * a heartbeat otherwise, and close when the order is delivered or cancelled.
 */
export const dynamic = 'force-dynamic'

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const encoder = new TextEncoder()

    const stream = new ReadableStream({
      async start(controller) {
        let last = ''
        let ticks = 0
        const send = (event: string, data: unknown) =>
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))

        try {
          while (ticks < 240) {
            const order = await getOrder(user, id)
            if (order.status !== last) {
              send('status', { order_id: order.order_id, status: order.status, next_status: order.next_status, eta_minutes: order.eta_minutes })
              last = order.status
            } else {
              send('ping', { status: order.status })
            }
            if (order.status === 'DELIVERED' || order.status === 'CANCELLED') break
            ticks++
            await new Promise((r) => setTimeout(r, 5000))
          }
        } catch (e) {
          send('error', { message: e instanceof Error ? e.message : 'stream failed' })
        } finally {
          controller.close()
        }
      },
    })

    return new Response(stream, {
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive' },
    })
  } catch (e) {
    return errorResponse(e)
  }
}
