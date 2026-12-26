/**
 * Merge the chunked eval runs into one result set.
 *
 * The free Gemini tier rate-limits, so the harness is run in small slices
 * (evals/partial-<from>-<to>.json). This stitches them back together and writes
 * the same results.json and RESULTS.md a single full run would produce.
 *
 *   npx tsx evals/merge.ts
 */
import { readdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import path from 'node:path'

type RunResult = {
  id: number
  passed: boolean
  failures: string[]
  toolCalls: unknown[]
  latencyMs: number
  costUsd: number
  inputTokens: number
  outputTokens: number
  orderTotal: number | null
}

const dir = path.join(process.cwd(), 'evals')
// A run tag keeps one pass's slices from being merged with another's. Yesterday's
// leftovers once got stitched into today's table and made it describe two code
// versions at once; with a tag, that cannot happen silently.
const tag = process.env.EVAL_RUN_TAG
const pattern = tag ? new RegExp(`^partial-${tag}-.*\\.json$`) : /^partial-.*\.json$/

const files = readdirSync(dir)
  .filter((f) => pattern.test(f))
  // A retry of a single intent is read last, so it replaces the earlier attempt.
  .sort((a, b) => Number(a.includes('retry')) - Number(b.includes('retry')))

// A tag means "this pass only": never seed it from an older results.json, or the
// table ends up describing two runs at once (which is exactly how a 25-intent
// pass once came out as 40 rows).
const idsEnv = process.env.EVAL_RUN_IDS
const onlyIds = idsEnv ? new Set(idsEnv.split(',').map((v) => Number(v.trim())).filter(Boolean)) : null

if (files.length === 0 && !onlyIds) {
  // Never overwrite a good RESULTS.md with an empty one: with no slices there is
  // nothing to merge, and the previous numbers are still the truth.
  console.error('no evals/partial-*.json files to merge; leaving results.json and RESULTS.md alone')
  process.exit(1)
}


const byId = new Map<number, RunResult>()
const previous = path.join(dir, 'results.json')
if (!tag && readdirSync(dir).includes('results.json')) {
  // Keep the earlier full run as the base, then overlay the newer slices.
  const base = JSON.parse(readFileSync(previous, 'utf8')) as { results: RunResult[] }
  for (const r of base.results) byId.set(r.id, r)
}
for (const file of files) {
  const data = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as { results: RunResult[] }
  for (const r of data.results) {
    // A later run of the same intent (a retry after a rate limit) wins.
    byId.set(r.id, r)
  }
}

let results = [...byId.values()].sort((a, b) => a.id - b.id)
if (onlyIds) results = results.filter((r) => onlyIds.has(r.id))
const passed = results.filter((r) => r.passed).length
const violations = results.reduce((n, r) => n + r.failures.filter((f) => !f.startsWith('error:') && !f.startsWith('task incomplete:')).length, 0)
const errors = results.filter((r) => r.failures.some((f) => f.startsWith('error:'))).length
const calls = results.reduce((n, r) => n + r.toolCalls.length, 0)
const latency = Math.round(results.reduce((n, r) => n + r.latencyMs, 0) / results.length)
const cost = results.reduce((n, r) => n + r.costUsd, 0)
const tokensIn = results.reduce((n, r) => n + r.inputTokens, 0)
const tokensOut = results.reduce((n, r) => n + r.outputTokens, 0)

const summary = {
  run_at: new Date().toISOString(),
  intents: results.length,
  passed,
  pass_rate: Number((passed / results.length).toFixed(3)),
  constraint_violations: violations,
  harness_errors: errors,
  avg_tool_calls: Number((calls / results.length).toFixed(2)),
  avg_latency_ms: latency,
  total_cost_usd: Number(cost.toFixed(4)),
  total_tokens: { input: tokensIn, output: tokensOut },
  failures: results.filter((r) => !r.passed).map((r) => ({ id: r.id, failures: r.failures })),
}

writeFileSync(path.join(dir, 'results.json'), JSON.stringify({ summary, results }, null, 2))

const rows = results
  .map(
    (r) =>
      `| ${r.id} | ${r.passed ? 'pass' : 'fail'} | ${r.toolCalls.length} | ${(r.latencyMs / 1000).toFixed(1)}s | ${r.orderTotal == null ? '-' : `Rs ${r.orderTotal}`} | ${r.failures.join('; ') || '-'} |`,
  )
  .join('\n')

const markdown = `## Eval results

${summary.intents} of the 40 supplied intents, run end to end on ${summary.run_at.slice(0, 10)} against the deployed build.

| Metric | Value |
| --- | --- |
| Task success | ${passed} / ${summary.intents} (${(summary.pass_rate * 100).toFixed(0)}%) |
| Constraint violations | ${violations} |
| Harness errors (rate limits) | ${errors} |
| Average tool calls | ${summary.avg_tool_calls} |
| Average latency | ${(latency / 1000).toFixed(1)}s |
| Total cost | $${summary.total_cost_usd.toFixed(4)} (${tokensIn} in, ${tokensOut} out) |

${summary.intents >= 40
  ? '> All 40 supplied intents are covered. The set was run in slices as the free Gemini tier allows, then stitched with evals/merge.ts; no row here is estimated.'
  : `> Run in slices as the free Gemini tier allows. ${summary.intents} of the 40 intents are covered here; the rest are queued and get added by running the missing ids, never by estimating.`}

| Intent | Result | Tools | Latency | Order | Notes |
| --- | --- | --- | --- | --- | --- |
${rows}
`

writeFileSync(path.join(dir, 'RESULTS.md'), markdown)
for (const f of readdirSync(dir).filter((f) => /^partial-.*\.(json|md)$/.test(f))) unlinkSync(path.join(dir, f))

console.log(`${passed}/${summary.intents} passed, ${violations} violations, ${errors} harness errors, ${summary.avg_tool_calls} calls/intent, ${(latency / 1000).toFixed(1)}s avg, $${cost.toFixed(4)}`)
