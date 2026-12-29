import { NextResponse, type NextRequest } from 'next/server'
import { getDb } from '../../../../db/client'
import { AuditAction } from '../../../../domain/audit/actions'
import { AUDIT_CSV_MAX, auditCsv, auditQuery, countAudit, listAudit } from '../../../../domain/audit/query'
import { recordAudit } from '../../../../domain/audit/record'
import { auditCtx, finish, internal, invalid, json, studioSession } from '../../../../http/studio'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * GET /api/studio/audit?actor&action&entity_type&entity_id&result&from&to&cursor&limit&format
 * Newest first. JSON: { data, nextCursor, total } (total: entries matching the filters on all pages) (pass nextCursor as cursor for the next page, limit up
 * to 200). format=csv: a CSV download of up to 10000 matching entries, logged as audit.exported.
 * Admins read every entry; anyone else reads their own entries and those about design files they
 * own or that are shared with them.
 */
export async function GET(request: NextRequest) {
  try {
    const guard = await studioSession(request)
    if ('response' in guard) return guard.response
    const query = auditQuery.safeParse(Object.fromEntries(request.nextUrl.searchParams))
    if (!query.success) return invalid(query.error)
    const viewer = { id: guard.ctx.session.user.id, admin: guard.ctx.session.user.globalRole === 'admin' }
    const db = getDb()

    if (query.data.format === 'csv') {
      const { data } = await listAudit(db, { ...query.data, cursor: undefined }, viewer, AUDIT_CSV_MAX)
      const { format: _format, cursor: _cursor, limit: _limit, ...filters } = query.data
      await recordAudit({ ...auditCtx(guard.ctx), action: AuditAction.AuditExported, details: { rows: data.length, filters } })
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
      return finish(
        guard.ctx,
        new NextResponse(auditCsv(data), {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="audit-log-${stamp}.csv"`,
            'Cache-Control': 'no-store',
          },
        }),
      )
    }
    const [page, total] = await Promise.all([listAudit(db, query.data, viewer), countAudit(db, query.data, viewer)])
    return finish(guard.ctx, json({ ...page, total }))
  } catch (error) {
    return internal('GET /api/studio/audit', error)
  }
}
