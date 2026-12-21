import { z } from 'zod'
import { runGenie, type ChatMessage } from '../../../agent/genie'
import { errorResponse, requireUser } from '../../../lib/http'

/**
 * Genie's streaming endpoint.
 *
 * Server-Sent Events, one event per thing that happened: a text delta, a tool
 * call, a tool result, the new cart, an order. The browser renders the trace as
 * it arrives, which is what makes the agent's work visible instead of a spinner.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const Body = z.object({
  messages: z
    .array(z.object({ role: z.enum(['user', 'model']), text: z.string() }))
    .min(1)
    .max(40),
})

export async function POST(req: Request) {
  try {
    const user = await requireUser(req)
    const body = Body.parse(await req.json())
    const messages = body.messages as ChatMessage[]
    const encoder = new TextEncoder()

    const stream = new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown) =>
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
        try {
          for await (const ev of runGenie(user, messages)) {
            send(ev.type, ev)
          }
          send('done', { ok: true })
        } catch (e) {
          send('error', { message: e instanceof Error ? e.message : 'agent failed' })
        } finally {
          controller.close()
        }
      },
    })

    return new Response(stream, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        'x-accel-buffering': 'no',
      },
    })
  } catch (e) {
    if (e instanceof z.ZodError) {
      return new Response(JSON.stringify({ error: 'bad_request', message: 'messages is required' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      })
    }
    return errorResponse(e)
  }
}
