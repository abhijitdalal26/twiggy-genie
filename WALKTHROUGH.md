# Walkthrough notes

The brief says the 20-minute walkthrough asks three things. This is the answer to each, with the
file and the line to open, so nothing has to be recalled under pressure.

## 1. Why the confirmation id lives in code

Open `src/services/confirmations.ts` and `db/schema.sql` (`confirmations`, around line 94).

The model never holds the authority to place an order. `preview_order` writes a row and returns
its UUID; `place_order` spends it with one statement:

```sql
UPDATE confirmations SET used_at = now()
 WHERE id = $1 AND user_id = $2 AND used_at IS NULL AND expires_at > now()
RETURNING id, cart_hash, total, expires_at
```

That single statement is the lock, so:

- **single use** - a retried tool call cannot order twice;
- **expiry** (5 minutes) - a stale "yes" from ten minutes ago cannot order;
- **per user** - one customer cannot spend another's id;
- **cart fingerprint** - the row stores a hash of the priced cart, so adding a dish after the
  preview invalidates it and the customer is asked again about the new total;
- **unforgeable** - a UUID that must also exist in the database, for that user, unexpired.

Three more rules make the yes real rather than assumed (all added after the evals caught them):

- `created_turn` records how many customer messages existed when the preview was shown, and
  `place_order` refuses to spend a confirmation in the same turn that created it. Pricing and
  placing in one breath is impossible whatever the model decides.
- `preview_order` is idempotent for an unchanged cart, so a model that replays its steps gets the
  id the customer already holds instead of a new one.
- When `preview_order` answers with a question instead of an id (over the stated cap, over the
  budget, over the Rs 2,000 line), the loop in `src/agent/genie.ts` ends the turn with that
  question. The model is not trusted to stop by itself.

## 2. How the agent decides to ask versus act

Open `src/agent/genie.ts` (`systemPrompt`, `statedCap`, `currentState`) and
`src/services/guardrails.ts`.

- **Act** when the request is specific enough to price: it searches, reads a menu, adds, previews.
- **Ask** when a decision belongs to the customer: which restaurant when several fit, a total
  above a limit, an allergen conflict, an ambiguous quantity. The prompt allows one question at a
  time, and the tool layer forces the important ones: a refusal from `preview_order` ends the turn
  with the question, so "ask" does not depend on the model's mood.
- **Guardrails are code, not prompt.** `guardrails.ts` runs on `add_to_cart` and again at
  `place_order`: allergens, diet (veg / eggetarian / non-veg / Jain), the Rs 2,000 ceiling, the
  customer's budget. A prompt can be talked out of a rule; a thrown error cannot.
- **The stated cap is read from the customer's words** (`statedCap`): "under 300", "budget of
  Rs 250". It is passed as `max_total` on every preview, so the cap holds even when the model
  forgets to pass it.
- **The model is shown the live cart and any open confirmation** (`currentState`) because the
  conversation it gets back is text only; without that it re-searched and re-added the same dish,
  which turned a one-dosa order into two.

## 3. One eval failure and what changed

Open `evals/RESULTS.md` and the Evals section of `README.md`.

The failure: intent 1 asked for something spicy under Rs 300 that arrives in 30 minutes. The agent
found a dosa, added it, and `preview_order` priced the cart at **Rs 315** - delivery and tax push
a Rs 272 dish over the cap. The first version of the app placed it anyway, because the cap was
only guidance in the prompt. The harness checks the order against the dataset, not against the
app's own guardrails, so it called it what it was: a constraint violation.

What changed:

1. `preview_order` takes `max_total` and refuses to issue a confirmation id above it. The cap is a
   hard limit in code.
2. `statedCap` reads the cap out of the conversation and passes it, so the limit does not depend on
   the model remembering.
3. The turn now ends with the tool's question instead of the agent going shopping for something
   cheaper, which is what the next eval run showed it doing.

The same loop of run, read the failure, fix in code, run again is what produced the confirmation
turn rules above. The numbers in `RESULTS.md` are the ones the harness printed, including the
intents that still fail.
