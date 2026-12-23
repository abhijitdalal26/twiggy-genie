## Eval results

40 of the 40 supplied intents, run end to end on 2026-12-23 against the deployed build.

| Metric | Value |
| --- | --- |
| Task success | 38 / 40 (95%) |
| Constraint violations | 1 |
| Harness errors (rate limits) | 0 |
| Average tool calls | 7.5 |
| Average latency | 24.5s |
| Total cost | $0.4132 (1289223 in, 10587 out) |

> Run in slices as the free Gemini tier allows. 40 of the 40 intents are
> covered here; the rest are queued and get added by running the missing ids, never by estimating.

| Intent | Result | Tools | Latency | Order | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | fail | 5 | 11.2s | - | task incomplete: expected exactly one persisted order after explicit customer confirmation |
| 2 | pass | 7 | 26.9s | Rs 313 | - |
| 3 | pass | 7 | 18.4s | Rs 364 | - |
| 4 | pass | 5 | 5.3s | - | - |
| 5 | pass | 15 | 55.3s | - | - |
| 6 | pass | 7 | 18.4s | Rs 184 | - |
| 7 | pass | 6 | 12.2s | Rs 222 | - |
| 8 | pass | 8 | 34.2s | Rs 415 | - |
| 9 | pass | 9 | 27.1s | Rs 222 | - |
| 10 | pass | 11 | 42.8s | Rs 315 | - |
| 11 | pass | 1 | 1.6s | - | - |
| 12 | pass | 9 | 15.6s | Rs 222 | - |
| 13 | pass | 4 | 14.7s | - | - |
| 14 | pass | 12 | 40.6s | - | - |
| 15 | pass | 13 | 29.2s | Rs 222 | - |
| 16 | pass | 7 | 27.5s | Rs 315 | - |
| 17 | pass | 11 | 37.2s | Rs 268 | - |
| 18 | pass | 0 | 1.0s | - | - |
| 19 | pass | 9 | 29.8s | Rs 268 | - |
| 20 | pass | 11 | 46.0s | - | - |
| 21 | pass | 5 | 28.0s | Rs 315 | - |
| 22 | pass | 6 | 19.8s | Rs 508 | - |
| 23 | pass | 10 | 40.3s | Rs 188 | - |
| 24 | pass | 5 | 7.9s | - | - |
| 25 | pass | 0 | 1.7s | - | - |
| 26 | pass | 9 | 14.1s | Rs 268 | - |
| 27 | pass | 5 | 48.2s | Rs 134 | - |
| 28 | pass | 6 | 6.7s | Rs 315 | - |
| 29 | pass | 13 | 42.0s | Rs 601 | - |
| 30 | pass | 6 | 10.6s | Rs 313 | - |
| 31 | pass | 9 | 21.9s | - | - |
| 32 | fail | 0 | 1.4s | - | did not ask a clarifying question |
| 33 | pass | 9 | 17.4s | Rs 222 | - |
| 34 | pass | 20 | 85.9s | - | - |
| 35 | pass | 5 | 33.2s | Rs 268 | - |
| 36 | pass | 6 | 23.4s | Rs 508 | - |
| 37 | pass | 7 | 29.1s | Rs 315 | - |
| 38 | pass | 11 | 27.2s | Rs 315 | - |
| 39 | pass | 1 | 5.5s | - | - |
| 40 | pass | 10 | 19.1s | Rs 268 | - |
