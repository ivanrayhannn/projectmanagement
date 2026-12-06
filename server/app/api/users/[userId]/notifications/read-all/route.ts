import { getDb } from '../../../../../../db/client'
import { recordId } from '../../../../../../domain/ids'
import { markAllRead } from '../../../../../../domain/notifications/notify'
import { internalError, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * POST /api/users/{userId}/notifications/read-all
 * Marks all of a person's in-app notifications read; answers how many changed.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ userId: string }> }) {
  const id = recordId.safeParse((await params).userId)
  if (!id.success) return notFound('No person with this id.')
  try {
    return ok({ data: { updated: await markAllRead(getDb(), id.data) } })
  } catch (error) {
    return internalError('POST /api/users/{userId}/notifications/read-all', 'The notifications could not be marked read. Try again.', error)
  }
}
