import type { NextRequest } from 'next/server'
import { getDb } from '../../../../../../db/client'
import { loadProjectSCurve, projectId, sCurveQuery } from '../../../../../../domain/portfolio/sCurve'
import { searchParamsObject } from '../../../../../../domain/portfolio/projectQuery'
import { internalError, invalidQuery, notFound, ok } from '../../../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/portfolio/projects/{id}/s-curve
 * Weekly cumulative plan vs actual of one project, oldest week first. Query: weeks (1 to 52,
 * default 10), asOf (default today in Asia/Jakarta). 404 when the project does not exist.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const parsedId = projectId.safeParse(id)
  const parsed = sCurveQuery.safeParse(searchParamsObject(request.nextUrl.searchParams))
  if (!parsedId.success) return notFound('No project with this id.')
  if (!parsed.success) return invalidQuery(parsed.error)
  try {
    const curve = await loadProjectSCurve(getDb(), parsedId.data, parsed.data)
    return curve ? ok(curve) : notFound('No project with this id.')
  } catch (error) {
    return internalError('GET /api/portfolio/projects/{id}/s-curve', 'The S-curve could not be loaded. Try again.', error)
  }
}
