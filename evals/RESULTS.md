## Eval results

Run 2026-12-21T21:33:51.555Z against http://localhost:3031, 5 intents.

| Metric | Value |
| --- | --- |
| Task success | 4 / 5 (80%) |
| Constraint violations | 0 |
| Average tool calls | 2.2 |
| Average latency | 12.0s |
| Total cost | $0.0119 (34578 in, 602 out) |

| Intent | Result | Tools | Latency | Order | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | pass | 4 | 16.5s | - | - |
| 2 | pass | 2 | 7.5s | - | - |
| 3 | pass | 3 | 19.4s | - | - |
| 4 | pass | 2 | 16.8s | - | - |
| 5 | fail | 0 | 0.0s | - | error: Gemini 429: {
  "error": {
    "code": 429,
    "message": "You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit. \n*  |
