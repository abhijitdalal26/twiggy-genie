import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * One tiny database adapter for two environments.
 *
 * - Production / staging: a real Postgres (Neon) reached through `pg`, using
 *   DATABASE_URL.
 * - Local development: PGlite, which is Postgres compiled to WebAssembly and
 *   stored on disk in ./.pglite. Same SQL, same types, no server to install.
 *
 * Both clients return { rows }, so the rest of the app only ever sees
 * `query<T>(sql, params)`. No ORM: the SQL in db/schema.sql and the queries in
 * services/*.ts are the whole data layer, which is what makes it explainable.
 */

export type Row = Record<string, any>

const g = globalThis as any

type Client = {
  query: (sql: string, params: unknown[]) => Promise<{ rows: Row[] }>
  exec: (sql: string) => Promise<unknown>
}

async function client(): Promise<Client> {
  const url = process.env.DATABASE_URL
  if (url) {
    if (!g.__twiggyPool) {
      const { Pool } = await import('pg')
      // Managed Postgres (Neon and friends) needs TLS behind its proxy
      // certificates; a Postgres on localhost usually has TLS off, so it is
      // only switched on for remote hosts.
      const isLocal = /(^|@)(localhost|127\.0\.0\.1)/.test(url)
      const pool = new Pool({ connectionString: url, max: 5, ssl: isLocal ? false : { rejectUnauthorized: false } })
      // pg runs a parameterless query through the simple protocol, which allows
      // several statements in one string (that is how the schema file runs).
      g.__twiggyPool = {
        query: (sql: string, params: unknown[]) => pool.query(sql, params as any[]),
        exec: (sql: string) => pool.query(sql),
      }
    }
    return g.__twiggyPool
  }
  if (!g.__twiggyPglite) {
    const { PGlite } = await import('@electric-sql/pglite')
    const db = new PGlite(process.env.PGLITE_DIR || path.join(process.cwd(), '.pglite'))
    // PGlite speaks the extended protocol, which takes one statement per call,
    // so schema files go through exec() instead of query().
    g.__twiggyPglite = {
      query: (sql: string, params: unknown[]) => db.query(sql, params as any[]) as Promise<{ rows: Row[] }>,
      exec: (sql: string) => db.exec(sql),
    }
  }
  return g.__twiggyPglite
}

export async function query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = await client()
  const res = await c.query(sql, params)
  return res.rows as T[]
}

export async function one<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params)
  return rows[0] ?? null
}

/**
 * Idempotent schema bootstrap. Runs once per server process (memoised on
 * globalThis so a warm lambda does not re-run it). Every statement is
 * CREATE TABLE IF NOT EXISTS, so a cold start is cheap and safe.
 */
export async function ensureSchema(): Promise<void> {
  if (g.__twiggySchemaReady) return
  const sql = readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8')
  const c = await client()
  await c.exec(sql)
  g.__twiggySchemaReady = true
}

/** True when the catalogue has been loaded. */
export async function isSeeded(): Promise<boolean> {
  const row = await one<{ n: string }>('SELECT count(*)::text AS n FROM restaurants')
  return Number(row?.n ?? 0) > 0
}
