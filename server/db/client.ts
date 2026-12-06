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
/** A transaction of Db, for helpers that run inside one. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// One pool per server process. Kept on globalThis so dev reloads reuse it instead of opening
// a new pool on every code change.
const shared = globalThis as unknown as { dxhubDb?: ReturnType<typeof createDb> }

export function getDb(): Db {
  shared.dxhubDb ??= createDb()
  return shared.dxhubDb.db
}
