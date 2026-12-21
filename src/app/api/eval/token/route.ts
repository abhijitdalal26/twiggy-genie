import { z } from 'zod'
import { errorResponse, json } from '../../../../lib/http'
import { AppError } from '../../../../lib/errors'
import { createUser, issueApiToken, publicUser } from '../../../../services/users'
import { ensureReady } from '../../../../lib/bootstrap'

/**
 * The evaluation entry point required by the contract.
 *
 * POST /api/eval/token with a profile creates a fresh user with that profile and
 * returns a bearer token for the MCP server at /mcp. Fresh means fresh: every
 * call gets a new user with an empty cart and no orders, so two eval runs never
 * see each other's state.
 */

const Profile = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().default('nonveg'),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().optional().default('Bengaluru'),
  budget: z.number().int().positive().max(100000).optional(),
  name: z.string().optional(),
  address: z.string().optional(),
})

export async function POST(req: Request) {
  try {
    await ensureReady()
    const body = await req.json().catch(() => {
      throw new AppError('bad_request', 'Send a JSON body: {"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}', 400)
    })
    const profile = Profile.parse(body)
    const id = globalThis.crypto.randomUUID()
    const user = await createUser({
      email: `eval+${id}@twiggy.test`,
      name: profile.name ?? `Eval ${id.slice(0, 8)}`,
      addressLine: profile.address,
      city: profile.city,
      diet: profile.diet,
      allergens: profile.allergens,
      budget: profile.budget ?? null,
      isEval: true,
    })
    const token = await issueApiToken(user.id, 'eval')
    return json(
      {
        token,
        user: publicUser(user),
        mcp_url: new URL('/mcp', new URL(req.url).origin).toString(),
        expires: 'never (delete the row to revoke)',
      },
      { status: 201 },
    )
  } catch (e) {
    if (e instanceof z.ZodError) {
      return json({ error: 'bad_profile', message: e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') }, { status: 400 })
    }
    return errorResponse(e)
  }
}

export async function GET() {
  return json({
    method: 'POST',
    body: { diet: 'veg | jain | eggetarian | nonveg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 },
    returns: { token: 'use as Authorization: Bearer <token> against /mcp' },
  })
}
