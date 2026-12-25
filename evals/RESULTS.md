## Eval results

25 of the 40 supplied intents, run end to end on 2026-12-25 against the deployed build.

| Metric | Value |
| --- | --- |
| Task success | 24 / 25 (96%) |
| Constraint violations | 0 |
| Harness errors (rate limits) | 0 |
| Average tool calls | 7.04 |
| Average latency | 49.1s |
| Total cost | $0.2238 (696449 in, 5963 out) |

> Run in slices as the free Gemini tier allows. 25 of the 40 intents are
> covered here; the rest are queued and get added by running the missing ids, never by estimating.

| Intent | Result | Tools | Latency | Order | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | fail | 3 | 61.1s | - | task incomplete: expected exactly one persisted order after explicit customer confirmation |
| 2 | pass | 5 | 94.8s | Rs 313 | - |
| 3 | pass | 1 | 62.6s | - | - |
| 4 | pass | 4 | 23.6s | - | - |
| 5 | pass | 13 | 80.8s | - | - |
| 7 | pass | 6 | 30.3s | Rs 268 | - |
| 9 | pass | 5 | 24.4s | Rs 222 | - |
| 10 | pass | 13 | 78.6s | - | - |
| 12 | pass | 11 | 57.9s | Rs 222 | - |
| 14 | pass | 5 | 33.6s | Rs 268 | - |
| 15 | pass | 16 | 92.7s | Rs 571 | - |
| 17 | pass | 9 | 46.0s | - | - |
| 19 | pass | 9 | 46.7s | Rs 329 | - |
| 20 | pass | 12 | 56.1s | - | - |
| 22 | pass | 6 | 48.2s | Rs 508 | - |
| 24 | pass | 11 | 58.1s | Rs 268 | - |
| 25 | pass | 0 | 0.9s | - | - |
| 27 | pass | 5 | 29.5s | Rs 134 | - |
| 29 | pass | 13 | 99.8s | Rs 508 | - |
| 30 | pass | 5 | 43.6s | Rs 313 | - |
| 32 | pass | 0 | 1.1s | - | - |
| 35 | pass | 5 | 28.1s | Rs 222 | - |
| 37 | pass | 7 | 64.0s | Rs 268 | - |
| 39 | pass | 1 | 7.7s | - | - |
| 40 | pass | 11 | 57.7s | Rs 268 | - |
