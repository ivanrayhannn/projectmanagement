import { NextRequest } from 'next/server'
import { eq } from 'drizzle-orm'
import { getDb } from '../../../../../db/client'
import { users } from '../../../../../db/schema'
import { recordId } from '../../../../../domain/ids'
import { inbox, inboxQuery } from '../../../../../domain/notifications/notify'
import { searchParamsObject } from '../../../../../domain/portfolio/projectQuery'
import { internalError, invalidQuery, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/users/{userId}/notifications?unread=true&limit=50
 * A person's in-app notifications for the topbar bell, newest first, and the unread count. Until
 * sign-in exists, the person is named in the path.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ userId: string }> }) {
  const id = recordId.safeParse((await params).userId)
  if (!id.success) return notFound('No person with this id.')
  const query = inboxQuery.safeParse(searchParamsObject(request.nextUrl.searchParams))
  if (!query.success) return invalidQuery(query.error)
  try {
    const db = getDb()
    const [person] = await db.select({ id: users.id }).from(users).where(eq(users.id, id.data))
    if (!person) return notFound('No person with this id.')
    return ok({ data: await inbox(db, id.data, query.data) })
  } catch (error) {
    return internalError('GET /api/users/{userId}/notifications', 'The notifications could not be loaded. Try again.', error)
  }
}
