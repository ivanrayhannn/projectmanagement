import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { createDb } from '../db/client'
import { seedDemoPortfolio } from '../db/demoPortfolio'

export const testDatabaseUrl = process.env.TEST_DATABASE_URL

/** Migrated test database with the demo portfolio. Never point it at a database you keep: it is emptied. */
export async function demoDatabase() {
  const handle = createDb(testDatabaseUrl)
  await migrate(handle.db, { migrationsFolder: fileURLToPath(new URL('../db/migrations', import.meta.url)) })
  await seedDemoPortfolio(handle.db, { reset: true })
  return handle
}
