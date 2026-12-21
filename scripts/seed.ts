/** Load the catalogue and the demo user. Usage: npm run db:seed [-- --force] */
import { ensureSchema } from '../src/lib/db'
import { ensureDemoUser, seedCatalogue } from '../src/lib/seed'

async function main() {
  await ensureSchema()
  const force = process.argv.includes('--force')
  const result = await seedCatalogue(force)
  if (result.skipped) {
    console.log(`catalogue already loaded (${result.restaurants} restaurants); pass --force to reload`)
  } else {
    console.log(`seeded ${result.restaurants} restaurants and ${result.dishes} dishes`)
  }
  await ensureDemoUser()
  console.log('demo user ready')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
