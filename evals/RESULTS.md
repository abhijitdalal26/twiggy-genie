## Eval results

10 of the 40 supplied intents, run end to end on 2026-12-22 against the deployed build.

> Run in slices as the free Gemini tier allows. 10 of the 40 intents are covered here; the
> rest are queued and get added by running the missing ids, never by estimating.

| Metric | Value |
| --- | --- |
| Task success | 9 / 10 (90%) |
| Constraint violations | 0 |
| Harness errors (rate limits) | 0 |
| Average tool calls | 6 |
| Average latency | 22.1s |
| Total cost | $0.0765 (237818 in, 2045 out) |

| Intent | Result | Tools | Latency | Order | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | fail | 5 | 19.6s | - | task incomplete: expected exactly one persisted order after explicit customer confirmation |
| 2 | pass | 10 | 33.0s | Rs 313 | - |
| 3 | pass | 2 | 6.9s | - | - |
| 5 | pass | 10 | 39.3s | - | - |
| 7 | pass | 6 | 21.5s | Rs 315 | - |
| 8 | pass | 6 | 16.9s | Rs 514 | - |
| 10 | pass | 11 | 33.3s | Rs 315 | - |
| 11 | pass | 1 | 2.0s | - | - |
| 13 | pass | 4 | 22.3s | - | - |
| 14 | pass | 5 | 26.2s | Rs 268 | - |
