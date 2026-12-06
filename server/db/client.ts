import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

/** Connection string from DATABASE_URL; fails early with a readable message when it is missing. */
export function databaseUrl(): string {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is not set. Copy .env.example to .env and point it at a PostgreSQL database.')
  return url
}

export function createDb(url = databaseUrl()) {
  const pool = new Pool({ connectionString: url })
  return { db: drizzle(pool, { schema }), pool }
}

export type Db = ReturnType<typeof createDb>['db']
