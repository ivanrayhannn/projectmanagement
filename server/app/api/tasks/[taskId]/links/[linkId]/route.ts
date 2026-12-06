import { NextRequest } from 'next/server'
import { z } from 'zod'
import { getDb } from '../../../../../../db/client'
import { recordId } from '../../../../../../domain/ids'
import { searchParamsObject } from '../../../../../../domain/portfolio/projectQuery'
import { removeLink } from '../../../../../../domain/tasks/links'
import { internalError, invalidFields, invalidQuery, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No link with this id on the task.'

/**
 * DELETE /api/tasks/{taskId}/links/{linkId}?changedBy={userId}
 * Removes the link from both issues; answers this issue's remaining links.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ taskId: string; linkId: string }> }) {
  const raw = await params
  const task = recordId.safeParse(raw.taskId)
  const link = recordId.safeParse(raw.linkId)
  if (!task.success || !link.success) return notFound(NOT_FOUND)
  const query = z.object({ changedBy: z.uuid({ message: 'Use the id of the person changing the issue.' }) }).strict().safeParse(searchParamsObject(request.nextUrl.searchParams))
  if (!query.success) return invalidQuery(query.error)
  try {
    const result = await removeLink(getDb(), task.data, link.data, query.data.changedBy)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('DELETE /api/tasks/{taskId}/links/{linkId}', 'The link could not be removed. Try again.', error)
  }
}
