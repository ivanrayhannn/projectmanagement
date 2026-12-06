import { NextResponse } from 'next/server'
import type { z } from 'zod'

/** 200 with JSON that must not be cached: portfolio figures change with every snapshot. */
export const ok = (body: unknown) => NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } })

/** 400 naming each invalid query parameter. */
export function invalidQuery(error: z.ZodError) {
  return NextResponse.json(
    {
      error: {
        code: 'invalid_query',
        message: 'Some query parameters are not valid.',
        issues: error.issues.map(issue => ({ param: String(issue.path[0] ?? ''), message: issue.message })),
      },
    },
    { status: 400 },
  )
}

/** 404 for a record that does not exist (or that the caller may not see). */
export const notFound = (message: string) => NextResponse.json({ error: { code: 'not_found', message } }, { status: 404 })

/** 500 that says what could not be done; the cause goes to the server log only. */
export function internalError(route: string, message: string, cause: unknown) {
  console.error(`${route} failed`, cause)
  return NextResponse.json({ error: { code: 'internal', message } }, { status: 500 })
}
