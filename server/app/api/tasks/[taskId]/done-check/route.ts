import { NextRequest } from 'next/server'
import { eq } from 'drizzle-orm'
import { getDb } from '../../../../../db/client'
import { tasks } from '../../../../../db/schema'
import { issueReader } from '../../../../../http/reader'
import { recordId } from '../../../../../domain/ids'
import { blockersShownTo, doneBlockedText, doneBlockers } from '../../../../../domain/tasks/doneRules'
import { internalError, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/tasks/{taskId}/done-check?viewedBy={userId}
 * Whether the issue may be set to Done (PRD rule 2), and if not, what keeps it: open sub-tasks and
 * open Urgent bugs linked to it, with the sentence the panel shows. The panel calls it to grey out
 * Done before anyone tries.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ taskId: string }> }) {
  const id = recordId.safeParse((await params).taskId)
  if (!id.success) return notFound('No task with this id.')
  try {
    const db = getDb()
    const reader = await issueReader(db, request, id.data)
    if ('response' in reader) return reader.response
    const [task] = await db.select({ id: tasks.id, code: tasks.code, status: tasks.status }).from(tasks).where(eq(tasks.id, id.data))
    if (!task) return notFound('No task with this id.')
    const blockers = task.status === 'done' ? [] : await doneBlockers(db, task.id)
    return ok({ data: { task, canBeDone: blockers.length === 0, reason: blockers.length ? doneBlockedText(blockers) : null, blockers: await blockersShownTo(db, reader.viewerId, blockers) } })
  } catch (error) {
    return internalError('GET /api/tasks/{taskId}/done-check', 'The Done check could not be run. Try again.', error)
  }
}
