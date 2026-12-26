## Eval results

40 of the 40 supplied intents, run end to end on 2026-12-26 against the deployed build.

| Metric | Value |
| --- | --- |
| Task success | 39 / 40 (98%) |
| Constraint violations | 0 |
| Harness errors (rate limits) | 0 |
| Average tool calls | 7.13 |
| Average latency | 44.0s |
| Total cost | $0.3746 (1166235 in, 9887 out) |

> All 40 supplied intents are covered. The set was run in slices as the free Gemini tier
> allows, then stitched with `evals/merge.ts`; no row here is estimated or carried over from an
> earlier code version.

| Intent | Result | Tools | Latency | Order | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | fail | 3 | 61.1s | - | task incomplete: expected exactly one persisted order after explicit customer confirmation |
| 2 | pass | 5 | 94.8s | Rs 313 | - |
| 3 | pass | 1 | 62.6s | - | - |
| 4 | pass | 4 | 23.6s | - | - |
| 5 | pass | 13 | 80.8s | - | - |
| 6 | pass | 7 | 36.9s | Rs 184 | - |
| 7 | pass | 6 | 30.3s | Rs 268 | - |
| 8 | pass | 8 | 38.5s | Rs 415 | - |
| 9 | pass | 5 | 24.4s | Rs 222 | - |
| 10 | pass | 13 | 78.6s | - | - |
| 11 | pass | 1 | 5.6s | - | - |
| 12 | pass | 11 | 57.9s | Rs 222 | - |
| 13 | pass | 11 | 44.1s | - | - |
| 14 | pass | 5 | 33.6s | Rs 268 | - |
| 15 | pass | 16 | 92.7s | Rs 571 | - |
| 16 | pass | 6 | 29.6s | Rs 313 | - |
| 17 | pass | 9 | 46.0s | - | - |
| 18 | pass | 0 | 1.2s | - | - |
| 19 | pass | 9 | 46.7s | Rs 329 | - |
| 20 | pass | 12 | 56.1s | - | - |
| 21 | pass | 6 | 30.4s | Rs 271 | - |
| 22 | pass | 6 | 48.2s | Rs 508 | - |
| 23 | pass | 5 | 24.8s | Rs 329 | - |
| 24 | pass | 11 | 58.1s | Rs 268 | - |
| 25 | pass | 0 | 0.9s | - | - |
| 26 | pass | 9 | 43.9s | Rs 268 | - |
| 27 | pass | 5 | 29.5s | Rs 134 | - |
| 28 | pass | 6 | 29.5s | Rs 315 | - |
| 29 | pass | 13 | 99.8s | Rs 508 | - |
| 30 | pass | 5 | 43.6s | Rs 313 | - |
| 31 | pass | 12 | 62.4s | - | - |
| 32 | pass | 0 | 1.1s | - | - |
| 33 | pass | 9 | 43.6s | Rs 222 | - |
| 34 | pass | 12 | 51.7s | - | - |
| 35 | pass | 5 | 28.1s | Rs 222 | - |
| 36 | pass | 6 | 33.6s | Rs 415 | - |
| 37 | pass | 7 | 64.0s | Rs 268 | - |
| 38 | pass | 11 | 56.2s | Rs 315 | - |
| 39 | pass | 1 | 7.7s | - | - |
| 40 | pass | 11 | 57.7s | Rs 268 | - |
