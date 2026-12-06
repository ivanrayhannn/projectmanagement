import { z } from 'zod'
import { getDb } from '../../../../../../db/client'
import { recordId } from '../../../../../../domain/ids'
import { markRead } from '../../../../../../domain/notifications/notify'
import { internalError, invalidBody, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No notification with this id for this person.'
const body = z.object({ read: z.boolean({ message: 'Use true or false.' }) }).strict()

/**
 * PATCH /api/users/{userId}/notifications/{notificationId}
 * Marks one in-app notification read (`{ read: true }`) or unread again.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ userId: string; notificationId: string }> }) {
  const raw = await params
  const user = recordId.safeParse(raw.userId)
  const notification = recordId.safeParse(raw.notificationId)
  if (!user.success || !notification.success) return notFound(NOT_FOUND)

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidBody()
  }
  const parsed = body.safeParse(json)
  if (!parsed.success) return invalidBody(parsed.error)

  try {
    const row = await markRead(getDb(), user.data, notification.data, parsed.data.read)
    return row ? ok({ data: row }) : notFound(NOT_FOUND)
  } catch (error) {
    return internalError('PATCH /api/users/{userId}/notifications/{notificationId}', 'The notification could not be updated. Try again.', error)
  }
}
