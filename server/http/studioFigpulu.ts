import type { NextRequest } from 'next/server'
import { getDb } from '../db/client'
import { figpuluShapeError, MAX_FIGPULU_BYTES, readFigpulu, writeFigpulu, type FigpuluKind } from '../domain/designFiles/figpulu'
import { auditCtx, fail, finish, internal, json, notJson } from './studio'
import { fileGuard, readBodyLimited, tooLarge } from './studioFiles'

// GET and PUT for /api/studio/files/{id}/figpulu/labels and .../prototype (same shape, two tables).

export function figpuluRoutes(kind: FigpuluKind) {
  const route = `/api/studio/files/{id}/figpulu/${kind}`
  return {
    async GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
      try {
        const access = await fileGuard(request, (await params).id, 'read')
        if ('response' in access) return access.response
        return finish(access.ctx, json({ data: await readFigpulu(getDb(), kind, access.file.id, access.ctx.session.user.id, access.file.ownerId) }))
      } catch (error) {
        return internal(`GET ${route}`, error)
      }
    },
    async PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
      try {
        const access = await fileGuard(request, (await params).id, 'write')
        if ('response' in access) return access.response
        const body = await readBodyLimited(request, MAX_FIGPULU_BYTES)
        if (body === 'too_large') return tooLarge(MAX_FIGPULU_BYTES)
        let value: unknown
        try {
          value = JSON.parse(body.toString('utf8'))
        } catch {
          return notJson()
        }
        const problem = figpuluShapeError(kind, value)
        if (problem) return fail(422, 'invalid_data', problem)
        const saved = await writeFigpulu(getDb(), kind, access.file.id, value as Record<string, unknown>, body.length, auditCtx(access.ctx))
        return finish(access.ctx, json({ data: saved }))
      } catch (error) {
        return internal(`PUT ${route}`, error)
      }
    },
  }
}
