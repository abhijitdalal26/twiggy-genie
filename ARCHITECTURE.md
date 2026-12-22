# Architecture

## The shape of it

```
                        +-----------------------------------+
   Claude Desktop       |                                   |
   Cursor / Inspector --+-->  POST /mcp   (MCP, Streamable   |
                        |     HTTP, bearer token per user)  |
                        |                 |                 |
   Browser (Genie)  ----+-->  POST /api/chat  (SSE)          |
                        |                 |                 |
                        |         +-------+--------+        |
                        |         |  tool layer    |        |   one Next.js app
                        |         | agent/tools.ts |        |   on Vercel
                        |         +-------+--------+        |
                        |                 |                 |
   Browser (cart UI) ---+-->  /api/cart, /api/orders, ...   |
                        |                 |                 |
                        |         +-------+--------+        |
                        |         |    services/   |        |   the only place
                        |         | guardrails     |        |   business rules live
                        |         +-------+--------+        |
                        +-----------------|-----------------+
                                          |
                                   Postgres (Neon)
                                   schema: db/schema.sql
```

Three front doors, one core. The MCP server and Genie both call `runTool()` in
`src/agent/tools.ts`; the REST routes call the same `services/*` functions directly. There is
one implementation of a cart, one of a confirmation, one of an order.

## Data model

```
users ──┬── sessions            (browser cookie, hashed token)
        ├── api_tokens          (MCP bearer tokens, hashed)
        ├── carts ── cart_items ── dishes ── restaurants
        ├── confirmations       (single-use, 5 min, cart fingerprint, customer turn)
        └── orders ─┬─ order_items
                    └─ order_events   (every status transition, timestamped)
```

- **Money is whole rupees (INTEGER).** The dataset prices are whole rupees; staying integral
  means the number the customer sees is the number charged.
- **Every cart and order carries `user_id`, and every query filters on it.** Per-user isolation
  is a property of the SQL, not of a middleware someone could forget to add.
- **`order_items` snapshots name and price.** A menu edit tomorrow must not rewrite yesterday's
  bill.
- **`confirmations` is its own table.** It is the only thing that authorises a charge, so it has
  an owner, an expiry, a one-shot use flag, a fingerprint of the cart it was issued for, and the
  number of customer messages that existed when it was shown.

## Decisions and trade-offs

**One tool definition, two front doors.** The brief asks for an MCP server and an in-app agent.
Writing the eight tools twice would guarantee they drift, so they exist once as Zod schemas plus
functions, and both the MCP server and Genie consume them. Trade-off: the MCP tool descriptions
and the Gemini function declarations come from the same strings, so a wording tuned for one
model is used by the other. That is worth it for the guarantee that a guardrail cannot be
missing from one path.

**The confirmation id lives in the database.** The alternative, a token the model passes back,
is a token the model can invent, replay or leak. A row gives expiry, single use, ownership and
cart binding for free, and the atomic `UPDATE ... RETURNING` makes double placement impossible
under concurrency. Trade-off: `place_order` costs a write even when it fails, because the id is
burned first. Failing closed is the right direction for money.

**A yes is made real by three rules, not by asking the model nicely.** A confirmation records
the customer turn it was shown in, and `place_order` refuses to spend one in that same turn, so
pricing and placing in one breath is impossible. `preview_order` is idempotent for an unchanged
cart, so an agent that replays its steps gets the id the customer already holds instead of a new
one. And when `preview_order` answers with a question rather than an id, Genie's loop ends the
turn with that question, so "ask before you spend" does not depend on the model choosing to stop.
Each of those came from an eval failure, not from a hunch.

**The agent is told what is already true.** The conversation sent back to Gemini is text only, so
on the next turn the model cannot see the cart it built. `currentState()` writes the live cart
and any open confirmation into the system prompt. Without it the model re-searched and re-added
the same dish, which turned a one-dosa order into two.

**A stated cap is read from the customer's words.** `preview_order` takes `max_total` as a hard
limit, but the limit only holds if it is passed, and a small model forgets. `statedCap()` reads
the most recent rupee figure out of the conversation ("under 300", "budget of Rs 250") and passes
it on every preview.

**A busy model is waited out, not surfaced.** A free-tier key answers 429 for a minute at a time
and 503 during a spike. `openStream()` waits 4s, 12s, then 25s before it gives up, so a
rate-limited key produces a slow answer instead of a dead turn.

**Guardrails in code, not in the prompt.** The prompt explains the rules so the agent behaves
well; the code enforces them so a jailbreak, a hallucination or a hostile restaurant
description cannot spend money or hurt someone with an allergy. The two are deliberately
redundant.

**Restaurant descriptions are untrusted input.** They come from the restaurant, they are shown
to customers, and six of them in the supplied dataset contain instructions for an AI. The
sanitiser strips instruction-shaped sentences and flags the listing; the model only ever sees
the cleaned text. Trade-off: a legitimate description that happens to read like an instruction
loses a sentence. Acceptable: the customer still sees the restaurant, the menu and the prices.

**Stateless MCP.** The transport runs without a session id, so any invocation can serve any
request. On serverless that is the difference between working and randomly failing. Trade-off:
no server-initiated notifications and no stream resumption. For request/response ordering tools
that costs nothing.

**No ORM.** `query<T>(sql, params)` over `pg` in production and PGlite locally. The SQL is the
data model, which makes the schema and the queries readable in a walkthrough, and it avoids a
generated client that hides what runs. Trade-off: more typing than a Prisma or Drizzle query.

**The simulator has no background worker.** Status is a pure function of `placed_at` and a
schedule table, recomputed on read. No cron, no queue, nothing to restart. Trade-off: an order
only advances when someone looks at it, which is fine because the only observer is a customer
or a test, and the timeline it returns is still correct.

**One deploy for all three pieces.** Vercel serves the API, the MCP endpoint and the UI from the
same origin. CORS disappears, the token panel can print a working config, and there is one URL
to keep alive until 31 January. Trade-off: a serverless cold start on the first request after
idle, which the bootstrap makes harmless.

**The model is configuration, not code.** `GENIE_MODEL` names the model and `DEFAULT_MODEL` is
the fallback, so switching is one env change and a redeploy. The default is
`gemini-flash-lite-latest`: Gemini rate-limits per model id on the free tier, and the newer id
returned 429 on nearly every call with this key, while this one answers. A smaller model that
replies beats a larger one that refuses, and the guardrails do not depend on which model runs.

**The eval harness is part of the architecture, not an afterthought.** It runs each supplied
intent as a customer would: one fresh user per intent, a real conversation through `/api/chat`,
one clarifying reply and one yes, then it reads the orders back and checks them against the
dataset rather than against the app's own guardrails. If the guardrails break, the evals say so.
It writes its results after every intent, so a run killed by a rate limit still leaves evidence.

## What I would do next

- Group orders (bonus): a shared cart link with a per-friend add endpoint, and one payer.
- A better model when the key allows one: the guardrails are model-independent, so the same
  code runs on a larger model with no changes beyond `GENIE_MODEL`.
- Server-side speech-to-text for non-browser MCP clients; today the mic is browser speech.
- Rate limiting per token, and a `DELETE /api/auth/token` to rotate.
- A real geocoder instead of placing addresses on the city centre.
