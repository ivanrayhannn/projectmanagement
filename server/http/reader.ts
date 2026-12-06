import type { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Db } from '../db/client'
import { taskForRead, type EditableTask } from '../domain/tasks/access'
import { forbidden, invalidQuery, notFound } from './responses'

// The person reading an issue. Until sign-in exists the caller names them with ?viewedBy={userId};
// a session will supply the same id here, and the read endpoints stay as they are.

const viewer = z.object({ viewedBy: z.uuid({ message: 'Use the id of the person reading.' }) })

/** The query without viewedBy, for endpoints whose own query is strict. */
export function otherParams(request: NextRequest) {
  const raw: Record<string, string> = {}
  for (const [key, value] of request.nextUrl.searchParams) if (key !== 'viewedBy' && !(key in raw)) raw[key] = value
  return raw
}

/**
 * Checks that the person named by viewedBy may see the issue: 400 without one, 404 for an unknown
 * issue, 403 for an unknown person or one the role rules keep from it.
 */
export async function issueReader(db: Db, request: NextRequest, taskId: string, notFoundMessage = 'No task with this id.'): Promise<{ response: Response } | { viewerId: string; task: EditableTask }> {
  const query = viewer.safeParse({ viewedBy: request.nextUrl.searchParams.get('viewedBy') ?? undefined })
  if (!query.success) return { response: invalidQuery(query.error) }
  const access = await taskForRead(db, taskId, query.data.viewedBy)
  if (access.kind === 'not_found') return { response: notFound(notFoundMessage) }
  if (access.kind === 'refused') return { response: forbidden(access.message) }
  return { viewerId: query.data.viewedBy, task: access.task }
}
