// Applies the SQL migrations in server/db/migrations that the database has not run yet.
// Usage: npm run db:migrate
import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { createDb } from './client'

const migrationsFolder = fileURLToPath(new URL('./migrations', import.meta.url))

try {
  const { db, pool } = createDb()
  try {
    await migrate(db, { migrationsFolder })
    console.log('Migrations applied.')
  } finally {
    await pool.end()
  }
} catch (error) {
  console.error(`Migration failed. ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
}
