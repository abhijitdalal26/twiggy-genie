import { one } from '../../../lib/db'
import { ensureReady } from '../../../lib/bootstrap'
import { json } from '../../../lib/http'

/** Readiness probe: creates the schema and loads the catalogue on first call. */
export async function GET() {
  await ensureReady()
  const counts = await one<{ restaurants: string; dishes: string; users: string }>(
    `SELECT (SELECT count(*) FROM restaurants)::text AS restaurants,
            (SELECT count(*) FROM dishes)::text AS dishes,
            (SELECT count(*) FROM users)::text AS users`,
  )
  return json({
    ok: true,
    restaurants: Number(counts?.restaurants ?? 0),
    dishes: Number(counts?.dishes ?? 0),
    users: Number(counts?.users ?? 0),
    database: process.env.DATABASE_URL ? 'postgres' : 'pglite',
  })
}
