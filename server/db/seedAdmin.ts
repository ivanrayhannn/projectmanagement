// Creates the first admin account from ADMIN_EMAIL and ADMIN_PASSWORD (and optional ADMIN_NAME).
// Usage: npm run db:seed:admin   (after npm run db:migrate)
import { createFirstAdmin, firstAdminFromEnv } from '../domain/auth/firstAdmin'
import { createDb } from './client'

try {
  const input = firstAdminFromEnv()
  const { db, pool } = createDb()
  try {
    const result = await createFirstAdmin(db, input)
    if (result.created) console.log(`Created admin ${input.email}.`)
    else console.log(`${input.email} already exists (role ${result.globalRole}); nothing was changed.`)
  } finally {
    await pool.end()
  }
} catch (error) {
  console.error(`Admin seed failed. ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
}
