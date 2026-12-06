import { sql } from 'drizzle-orm'
import { boolean, check, jsonb, numeric, pgTable, text, varchar } from 'drizzle-orm/pg-core'
import { id, timestamps } from './columns'
import { companyType, globalRole } from './enums'

/** People who sign in and the manpower pool: PMs, team members, vendors and viewers. */
export const users = pgTable(
  'users',
  {
    id: id(),
    name: varchar('name', { length: 120 }).notNull(),
    email: varchar('email', { length: 254 }).notNull().unique(),
    // Null until the person sets a password; sign-in itself is handled by the auth layer.
    passwordHash: text('password_hash'),
    globalRole: globalRole('global_role').notNull().default('member'),
    // Job title shown next to the name, e.g. "Backend Developer".
    jobTitle: varchar('job_title', { length: 80 }),
    company: varchar('company', { length: 120 }),
    companyType: companyType('company_type').notNull().default('in-house'),
    skills: jsonb('skills').$type<string[]>().notNull().default([]),
    capacityHoursPerDay: numeric('capacity_hours_per_day', { precision: 4, scale: 1, mode: 'number' }).notNull().default(8),
    avatarUrl: text('avatar_url'),
    isActive: boolean('is_active').notNull().default(true),
    timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Jakarta'),
    ...timestamps,
  },
  t => [
    check('users_capacity_range', sql`${t.capacityHoursPerDay} > 0 and ${t.capacityHoursPerDay} <= 24`),
    check('users_email_lowercase', sql`${t.email} = lower(${t.email})`),
  ],
)
