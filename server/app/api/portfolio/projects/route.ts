import { NextResponse, type NextRequest } from 'next/server'
import { getDb } from '../../../../db/client'
import { listPortfolioProjects } from '../../../../domain/portfolio/listProjects'
import { parseProjectListQuery } from '../../../../domain/portfolio/projectQuery'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/portfolio/projects
 * Portfolio projects with plan vs actual, task counts and recovery actions from their latest
 * snapshot. Query: category, status, pic, q, sort (e.g. progress-desc), limit, offset, asOf.
 * 400 lists each invalid parameter; nothing about the database leaks in a 500.
 */
export async function GET(request: NextRequest) {
  const parsed = parseProjectListQuery(request.nextUrl.searchParams)
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: 'invalid_query',
          message: 'Some query parameters are not valid.',
          issues: parsed.error.issues.map(issue => ({ param: String(issue.path[0] ?? ''), message: issue.message })),
        },
      },
      { status: 400 },
    )
  }
  try {
    const list = await listPortfolioProjects(getDb(), parsed.data)
    return NextResponse.json(list, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('GET /api/portfolio/projects failed', error)
    return NextResponse.json({ error: { code: 'internal', message: 'The project list could not be loaded. Try again.' } }, { status: 500 })
  }
}
