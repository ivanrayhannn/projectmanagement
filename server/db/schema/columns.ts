import { timestamp, uuid } from 'drizzle-orm/pg-core'

// Shared columns: every table has a UUID key and created/updated timestamps (PRD §6).
export const id = () => uuid('id').primaryKey().defaultRandom()

export const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}
