# Deploy

Everything below is what the live link needs. It is one Next.js app, one Postgres, one model key.

## 1. Postgres

Create a Postgres (Neon free tier is what this was built against; the Vercel dashboard can
provision it under Storage) and copy the connection string. It must include `?sslmode=require`
or the app's TLS handling will be the only thing that differs from local.

## 2. Vercel project

- Import `abhijitdalal26/twiggy-genie`. Framework preset: Next.js. No build overrides.
- Environment variables (Production and Preview):

| Name | Value |
| --- | --- |
| `DATABASE_URL` | the Postgres connection string |
| `GOOGLE_API_KEY` | the Gemini API key |
| `GENIE_MODEL` | `gemini-flash-lite-latest` (see the note below) |
| `DEMO_EMAIL` / `DEMO_PASSWORD` | the demo login the sign-in page advertises |

**Why `gemini-flash-lite-latest`.** Gemini's free tier rate-limits per model id, and
`gemini-3.1-flash-lite` answered `429 RESOURCE_EXHAUSTED` on nearly every call with this key
while `gemini-flash-lite-latest` answered consistently. A slightly smaller model that replies
beats a larger one that refuses. `GENIE_MODEL` is the only place the model is named
(`src/agent/genie.ts` reads it per call, `DEFAULT_MODEL` is the fallback), so switching to
another model is a one-line env change and a redeploy.

- Deploy. The first request bootstraps the database: schema, 120 restaurants, 3,000 dishes and
  the demo user (`src/lib/bootstrap.ts`). Expect the first request to take a few seconds.

## 3. Verify, in this order

```bash
BASE=https://<host>
curl -s $BASE/api/health                     # {"ok":true,"restaurants":120,"dishes":3000,...}
TOKEN=$(curl -s -X POST $BASE/api/eval/token -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' | jq -r .token)
curl -s -X POST $BASE/mcp -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | jq '.result.tools[].name'
BASE_URL=$BASE npm run evals -- --limit 5    # a slice, then the full run
```

Then, in a private window (no cookies, no session): open the live link, sign in with the demo
login, order something, and confirm the cart, the total and the confirmation step all work.

## 4. Things that will bite

- **Serverless and stateless MCP.** The transport runs without a session id on purpose. If a
  client insists on sessions it will fail the initialize handshake; the README's config uses
  plain HTTP, which is what Claude Desktop and Cursor accept.
- **Cold starts.** The first request after idle re-runs the bootstrap check. It is idempotent and
  cheap, but it is a second or two.
- **Model names move.** `gemini-2.5-flash` was retired mid-build; `GENIE_MODEL` is read per call
  so a rename is an env change, not a deploy.
- **Free-tier quota.** The eval harness paces itself and retries once on 429/503; a full 40-intent
  run may need two passes across a quota reset.
- **Keep the live link up until 31 January.** The brief requires it; a paused deployment fails the
  check.
