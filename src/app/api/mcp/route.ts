import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { buildMcpServer } from '../../../mcp/tools'
import { requestUser } from '../../../lib/http'

/**
 * The MCP endpoint: POST /mcp (also reachable at /api/mcp).
 *
 * Remote, Streamable HTTP, authenticated per user with a bearer token. Every
 * request builds a fresh server bound to the user that owns the token, and the
 * transport runs in stateless mode (no session id), which is what makes this
 * work on serverless: no server-side session to lose between invocations.
 */

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function handle(req: Request): Promise<Response> {
  const user = await requestUser(req)
  if (!user) {
    return new Response(
      JSON.stringify({ error: 'unauthorized', message: 'Send Authorization: Bearer <token>. Get one from POST /api/eval/token or from the app.' }),
      { status: 401, headers: { 'content-type': 'application/json', 'WWW-Authenticate': 'Bearer realm="twiggy"' } },
    )
  }

  const server = buildMcpServer(user)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
    enableJsonResponse: true,
  })
  await server.connect(transport)
  return transport.handleRequest(req)
}

export async function POST(req: Request) {
  return handle(req)
}

/** Stateless servers have no stream to resume and no session to delete. */
export async function GET() {
  return new Response(JSON.stringify({ error: 'method_not_allowed', message: 'This MCP server is stateless: use POST /mcp.' }), {
    status: 405,
    headers: { 'content-type': 'application/json', Allow: 'POST' },
  })
}

export async function DELETE() {
  return new Response(JSON.stringify({ error: 'method_not_allowed', message: 'This MCP server is stateless: use POST /mcp.' }), {
    status: 405,
    headers: { 'content-type': 'application/json', Allow: 'POST' },
  })
}
