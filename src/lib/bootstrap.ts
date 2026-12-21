import { ensureSchema, isSeeded } from '../lib/db'
import { ensureDemoUser, seedCatalogue } from '../lib/seed'

/**
 * First-request bootstrap.
 *
 * A fresh deployment has an empty database. Rather than a separate ops step
 * that someone forgets, the first request creates the schema and loads the
 * catalogue. Both are idempotent and memoised per process, so this costs one
 * cold start and nothing afterwards.
 */
const g = globalThis as any

export async function ensureReady(): Promise<void> {
  if (g.__twiggyReady) return
  await ensureSchema()
  if (!(await isSeeded())) {
    await seedCatalogue(false)
  }
  await ensureDemoUser()
  g.__twiggyReady = true
}
