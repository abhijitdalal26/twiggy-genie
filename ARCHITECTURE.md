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
        ├── confirmations       (single-use, 5 min, cart fingerprint)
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
  an owner, an expiry, a one-shot use flag and a fingerprint of the cart it was issued for.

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

## What I would do next

- Preference memory (G2): the last order per restaurant is already in `orders`; it needs a
  summary in the system prompt and a `reorder` shortcut.
- Voice (bonus): browser speech in and out is a small addition to the composer; a server-side
  STT would be better for non-browser MCP clients.
- Group orders (bonus): a shared cart link with a per-friend add endpoint, and one payer.
- Rate limiting per token, and a `DELETE /api/auth/token` to rotate.
- A real geocoder instead of placing addresses on the city centre.
