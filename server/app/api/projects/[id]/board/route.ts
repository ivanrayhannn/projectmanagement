import { NextRequest } from 'next/server'
import { getDb } from '../../../../../db/client'
import { boardQuery, loadBoardCards } from '../../../../../domain/board/cards'
import { projectId } from '../../../../../domain/ids'
import { searchParamsObject } from '../../../../../domain/portfolio/projectQuery'
import { forbidden, internalError, invalidFields, invalidQuery, notFound, ok } from '../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NOT_FOUND = 'No project with this id.'

/**
 * GET /api/projects/{id}/board?viewedBy={userId}&lanes=assignee&assignee={userId}&function={functionId}
 * The Kanban board: its columns (cards per column and WIP state, about the whole column) and the
 * cards of the shown columns, lane by lane (`lanes`: none, assignee, module or priority). `assignee`
 * and `function` narrow the cards. A vendor sees only the cards assigned to them; people not on the
 * project get 403 (an admin and Management see every board).
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const id = projectId.safeParse((await params).id)
  if (!id.success) return notFound(NOT_FOUND)
  const query = boardQuery.safeParse(searchParamsObject(request.nextUrl.searchParams))
  if (!query.success) return invalidQuery(query.error)
  try {
    const result = await loadBoardCards(getDb(), id.data, query.data)
    if (result.kind === 'not_found') return notFound(NOT_FOUND)
    if (result.kind === 'refused') return forbidden(result.message)
    if (result.kind === 'invalid') return invalidFields(result.errors)
    return ok({ data: result.data })
  } catch (error) {
    return internalError('GET /api/projects/{id}/board', 'The board could not be loaded. Try again.', error)
  }
}
