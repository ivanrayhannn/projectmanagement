import type { NextRequest } from 'next/server'
import { getDb } from '../../../../db/client'
import { listPortfolioProjects } from '../../../../domain/portfolio/listProjects'
import { parseProjectListQuery } from '../../../../domain/portfolio/projectQuery'
import { internalError, invalidQuery, ok } from '../../../../http/responses'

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
  if (!parsed.success) return invalidQuery(parsed.error)
  try {
    return ok(await listPortfolioProjects(getDb(), parsed.data))
  } catch (error) {
    return internalError('GET /api/portfolio/projects', 'The project list could not be loaded. Try again.', error)
  }
}
