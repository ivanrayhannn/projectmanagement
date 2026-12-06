import type { Db } from '../db/client'
import { projectMembers, users } from '../db/schema'

/** Adds a person with a global role for permission tests: a vendor, a viewer, … */
export async function addPerson(db: Db, name: string, globalRole: (typeof users.$inferInsert)['globalRole']) {
  const email = `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@test.local`
  const [person] = await db.insert(users).values({ name, email, globalRole }).returning({ id: users.id })
  return person.id
}

/** Puts a person on a project with a project role, for the per-project role rules. */
export async function addMember(db: Db, projectId: string, userId: string, projectRole: (typeof projectMembers.$inferInsert)['projectRole'] = 'dev') {
  await db.insert(projectMembers).values({ projectId, userId, projectRole }).onConflictDoNothing()
}
