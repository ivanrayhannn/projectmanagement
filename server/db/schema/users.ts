import { sql } from 'drizzle-orm'
import { boolean, check, jsonb, numeric, pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core'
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
    // Deactivated people cannot sign in; they are never deleted, so the audit log keeps its actors.
    isActive: boolean('is_active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }),
    // Set when an admin gives the person a temporary password (new account or reset): until they
    // choose their own, a session may only change the password, read who it is and sign out.
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    timezone: varchar('timezone', { length: 64 }).notNull().default('Asia/Jakarta'),
    ...timestamps,
  },
  t => [
    check('users_capacity_range', sql`${t.capacityHoursPerDay} > 0 and ${t.capacityHoursPerDay} <= 24`),
    check('users_email_lowercase', sql`${t.email} = lower(${t.email})`),
  ],
)
