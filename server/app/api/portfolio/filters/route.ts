import { getDb } from '../../../../db/client'
import { loadFilterOptions } from '../../../../domain/portfolio/filterOptions'
import { internalError, ok } from '../../../../http/responses'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/portfolio/filters
 * Options of the Portfolio Dashboard filter bar (category, status, PIC) with project counts.
 * The values are what /api/portfolio/projects and /api/portfolio/kpis accept.
 */
export async function GET() {
  try {
    return ok(await loadFilterOptions(getDb()))
  } catch (error) {
    return internalError('GET /api/portfolio/filters', 'The filter options could not be loaded. Try again.', error)
  }
}
