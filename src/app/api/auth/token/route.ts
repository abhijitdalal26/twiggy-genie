import { errorResponse, json, requireUser } from '../../../../lib/http'
import { issueApiToken } from '../../../../services/users'

/**
 * Mint (or rotate) an MCP bearer token for the signed-in user, so the
 * "connect your assistant" panel in the app can hand it to Claude Desktop or
 * Cursor. Tokens are shown once and stored hashed.
 */
export async function POST(req: Request) {
  try {
    const user = await requireUser(req)
    const token = await issueApiToken(user.id, 'app')
    return json({
      token,
      mcp_url: new URL('/mcp', new URL(req.url).origin).toString(),
      header: `Authorization: Bearer ${token}`,
      note: 'Copy it now: it is stored hashed and cannot be shown again.',
    })
  } catch (e) {
    return errorResponse(e)
  }
}
