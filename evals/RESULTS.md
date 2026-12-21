## Eval results

7 of the 40 supplied intents, run end to end on 2026-12-21 against a local build.

| Metric | Value |
| --- | --- |
| Task success | 5 / 7 (71%) |
| Constraint violations | 0 |
| Harness errors (rate limits) | 2 |
| Average tool calls | 5.57 |
| Average latency | 5.1s |
| Total cost | $0.0472 (144074 in, 1595 out) |

| Intent | Result | Tools | Latency | Order | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | pass | 15 | 9.6s | - | - |
| 2 | pass | 7 | 5.5s | - | - |
| 3 | pass | 7 | 5.3s | - | - |
| 4 | pass | 5 | 9.9s | - | - |
| 5 | fail | 0 | 0.0s | - | error: Gemini 429: {
  "error": {
    "code": 429,
    "message": "You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit. \n*  |
| 6 | pass | 5 | 5.7s | - | - |
| 7 | fail | 0 | 0.0s | - | error: Gemini 429: {
  "error": {
    "code": 429,
    "message": "You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit. \n*  |
