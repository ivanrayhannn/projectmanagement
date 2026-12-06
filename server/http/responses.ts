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

/** 400 for a request body that is not JSON or not shaped as the endpoint expects. */
export function invalidBody(error?: z.ZodError) {
  return NextResponse.json(
    {
      error: {
        code: 'invalid_body',
        message: error ? 'The request body is not valid.' : 'Send the request body as JSON.',
        issues: (error?.issues ?? []).map(issue => ({ path: issue.path.join('.'), message: issue.message })),
      },
    },
    { status: 400 },
  )
}

/** 422 when the values break a business rule, keyed by form field like the edit forms show them. */
export const invalidFields = (fields: Record<string, string>) =>
  NextResponse.json({ error: { code: 'invalid_fields', message: 'Some values cannot be saved.', fields } }, { status: 422 })

/** 404 for a record that does not exist (or that the caller may not see). */
export const notFound = (message: string) => NextResponse.json({ error: { code: 'not_found', message } }, { status: 404 })

/** 500 that says what could not be done; the cause goes to the server log only. */
export function internalError(route: string, message: string, cause: unknown) {
  console.error(`${route} failed`, cause)
  return NextResponse.json({ error: { code: 'internal', message } }, { status: 500 })
}

/** 201 with the record that was just created. */
export const created = (body: unknown) => NextResponse.json(body, { status: 201, headers: { 'Cache-Control': 'no-store' } })

/** 409 when the record's current state does not allow the change, e.g. a request already waiting. */
export const conflict = (code: string, message: string) => NextResponse.json({ error: { code, message } }, { status: 409 })

/** 403: the person may not do this (a vendor's issue that is not theirs, a project they are not on). */
export const forbidden = (message: string) => NextResponse.json({ error: { code: 'forbidden', message } }, { status: 403 })
