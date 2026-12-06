import type { NextRequest } from 'next/server'
import { getDb } from '../../../../db/client'
import { loadPortfolioKpis } from '../../../../domain/portfolio/kpis'
import { parsePortfolioFilters } from '../../../../domain/portfolio/projectQuery'
import { internalError, invalidQuery, ok } from '../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/portfolio/kpis
 * The KPI cards of the Portfolio Dashboard (tasks, overdue, plan vs actual, manpower) for the
 * projects the filters cover: category, status, pic, q, asOf, the same as /api/portfolio/projects.
 */
export async function GET(request: NextRequest) {
  const parsed = parsePortfolioFilters(request.nextUrl.searchParams)
  if (!parsed.success) return invalidQuery(parsed.error)
  try {
    return ok(await loadPortfolioKpis(getDb(), parsed.data))
  } catch (error) {
    return internalError('GET /api/portfolio/kpis', 'The KPIs could not be loaded. Try again.', error)
  }
}
