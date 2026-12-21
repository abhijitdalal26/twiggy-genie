/** Create the schema (idempotent). Usage: npm run db:migrate */
import { ensureSchema } from '../src/lib/db'

async function main() {
  await ensureSchema()
  console.log('schema ready')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
