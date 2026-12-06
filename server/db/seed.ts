// Loads the prototype's demo portfolio into an empty database.
// Usage: npm run db:seed [-- --reset]   (--reset replaces the portfolio tables)
import { createDb } from './client'
import { DEMO_PERIOD, seedDemoPortfolio } from './demoPortfolio'

const { db, pool } = createDb()
try {
  const n = await seedDemoPortfolio(db, { reset: process.argv.includes('--reset') })
  console.log(`Seeded ${n.people} people, ${n.projects} projects, ${n.snapshots} weekly snapshots (${DEMO_PERIOD}), ${n.modules} modules and ${n.functions} functions.`)
} catch (error) {
  // Nothing was written: the seed runs in one transaction.
  console.error(`Seed failed, nothing was written. ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
} finally {
  await pool.end()
}
