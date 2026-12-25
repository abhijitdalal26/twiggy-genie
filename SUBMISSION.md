# Submission copy

## "What you built, in 3 lines" (the form caps this at 600 characters; the AI interview starts from it)

Twiggy Genie lets a customer order food by talking to any MCP-capable assistant, or to Twiggy's own agent: eight typed MCP tools over a remote Streamable HTTP server, one bearer token per user.
A commerce backend covers search with delivery ETA, carts, orders and a live status simulator, seeded with 120 restaurants and 3,000 dishes.
Guardrails live in code, not the prompt: allergens, diet, a Rs 2,000 ceiling, the customer's stated price cap, and a single-use confirmation id no model can invent.

499 characters, three lines, under the form's 600 limit.

## Notes for whoever submits

- GitHub repository: https://github.com/abhijitdalal26/twiggy-genie (public, created 22 Dec)
- Live link: https://twiggy-genie-rose.vercel.app (Vercel, production alias, verified 22 Dec)
- MCP endpoint: https://twiggy-genie-rose.vercel.app/mcp (also /api/mcp), bearer token from
  `POST /api/eval/token` with a profile body
- Demo login on the site: demo@twiggy.test / demo1234
- The form's checkbox attests the repo is public, has README.md and ARCHITECTURE.md, and that the
  submitter built it and understands every line. The README's AI usage log says exactly where AI
  helped and where it was corrected.
- Links lock once submitted. There is one chance to fix a link that will not open.
