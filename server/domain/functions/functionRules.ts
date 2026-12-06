import { z } from 'zod'
import { documentKind, functionComplexity, functionStatus, functionType } from '../../db/schema'

// The Function List's edit rules (src/lib/functionRules.js), repeated on the server with the same
// messages. Errors are keyed by the form's field names, so the edit form shows them as they come.

export const CODE_PATTERN = /^[A-Z0-9][A-Z0-9.-]{1,23}$/
export const MAX_MANDAYS = 250

type Status = (typeof functionStatus.enumValues)[number]
type Doc = { kind: (typeof documentKind.enumValues)[number]; name: string; version: string }

/**
 * Body of PATCH /api/projects/{id}/functions/{functionId}: any of the editable fields; the rest
 * keep their stored values. Unknown fields are refused, so a typo is never silently ignored.
 */
export const functionPatchBody = z
  .object({
    name: z.string(),
    code: z.string(),
    pic: z.string(),
    type: z.string(),
    complexity: z.string(),
    description: z.string().nullable(),
    mandays: z.number(),
    status: z.string(),
    progress: z.number(),
    doc: z.object({ kind: z.string(), name: z.string(), version: z.string() }).strict().nullable(),
  })
  .partial()
  .strict()

export type FunctionPatchBody = z.infer<typeof functionPatchBody>

/** The editable fields of a stored function, as the rules read them. */
export type FunctionValues = {
  name: string
  code: string
  pic: string
  type: string
  complexity: string
  description: string | null
  mandays: number
  status: string
  progress: number
  doc: { kind: string; name: string; version: string } | null
}

export type FunctionChanges = {
  name: string
  code: string
  pic: string
  type: (typeof functionType.enumValues)[number]
  complexity: (typeof functionComplexity.enumValues)[number]
  description: string | null
  mandays?: number
  status?: Status
  progress?: number
  doc: Doc | null
}

export type FieldErrors = Record<string, string>

const ROLLED_UP = 'Rolled up from its sub-functions. Edit those instead.'

/**
 * Checks the stored values with the body applied. isParent: the function has sub-functions, so
 * its man-days, status and progress are rolled up and cannot be set. codeTaken / picExists come
 * from the database. Returns the errors, or the values to store.
 */
export function validateFunctionChanges(
  current: FunctionValues,
  body: FunctionPatchBody,
  { isParent, codeTaken, picExists }: { isParent: boolean; codeTaken: (code: string) => boolean; picExists: boolean },
): { errors: FieldErrors; changes: FunctionChanges | null } {
  const errors: FieldErrors = {}
  const v = { ...current, ...body }

  const name = v.name.trim()
  if (!name) errors.name = 'Enter a function name.'
  else if (name.length > 120) errors.name = 'Keep the name under 120 characters.'

  const code = v.code.trim().toUpperCase()
  if (!code) errors.code = 'Enter a function code, e.g. CRM-LD-04.'
  else if (!CODE_PATTERN.test(code)) errors.code = '2–24 letters, digits, dots or dashes, e.g. CRM-LD-04 or CRM-LD-04.1.'
  else if (code !== current.code && codeTaken(code)) errors.code = `${code} is already used in this project.`

  const type = v.type.trim()
  if (!(functionType.enumValues as readonly string[]).includes(type)) errors.type = 'Choose a type.'
  const complexity = v.complexity.trim()
  if (!(functionComplexity.enumValues as readonly string[]).includes(complexity)) errors.complexity = 'Choose a complexity.'

  if (!picExists) errors.pic = 'Choose a PIC from the team.'

  const description = (v.description ?? '').trim()
  if (description.length > 1000) errors.description = 'Keep the description under 1,000 characters.'

  const changes: FunctionChanges = {
    name,
    code,
    pic: v.pic,
    type: type as FunctionChanges['type'],
    complexity: complexity as FunctionChanges['complexity'],
    description: description || null,
    doc: null,
  }

  if (isParent) {
    for (const key of ['mandays', 'status', 'progress'] as const) if (key in body) errors[key] = ROLLED_UP
  } else {
    const { mandays, progress } = v
    if (!Number.isFinite(mandays)) errors.mandays = 'Enter the estimate in man-days.'
    else if (mandays <= 0) errors.mandays = 'The estimate must be more than 0 man-days.'
    else if (mandays > MAX_MANDAYS) errors.mandays = `Split functions above ${MAX_MANDAYS} man-days into sub-functions.`
    else if (!Number.isInteger(mandays * 2)) errors.mandays = 'Use steps of 0.5 man-day.'

    const status = v.status
    if (!(functionStatus.enumValues as readonly string[]).includes(status)) errors.status = 'Choose a status.'

    if (!Number.isInteger(progress) || progress < 0 || progress > 100) {
      errors.progress = 'Enter a whole number from 0 to 100.'
    } else if (!errors.status) {
      if (status === 'done' && progress !== 100) errors.progress = 'A Done function is 100%. Set 100 or change the status.'
      else if (status === 'not-started' && progress > 0) errors.progress = 'Not started means 0%. Set 0 or change the status to In progress.'
      else if (progress === 100 && status !== 'done' && status !== 'in-review') errors.progress = '100% needs the status In review or Done.'
    }
    Object.assign(changes, { mandays, status, progress })
  }

  if (v.doc) {
    const kind = v.doc.kind.trim()
    const docName = v.doc.name.trim()
    const version = v.doc.version.trim()
    if (!(documentKind.enumValues as readonly string[]).includes(kind)) errors.docKind = 'Choose FSD, UISS or TSD.'
    if (!docName) errors.docName = 'Enter the document file name.'
    else if (docName.length > 200) errors.docName = 'Keep the file name under 200 characters.'
    if (!/^\d+(\.\d+){0,2}$/.test(version)) errors.docVersion = 'Use a version like 1.0 or 2.1.3.'
    changes.doc = { kind: kind as Doc['kind'], name: docName, version }
  }

  return Object.keys(errors).length ? { errors, changes: null } : { errors, changes }
}

/**
 * Status of a function with sub-functions, from its children: Done when all are done, Not started
 * when none has started, In review when all are in review or done, otherwise In progress. Keeps a
 * parent's stored status in line with its rolled-up progress.
 */
export function parentStatus(children: Status[]): Status {
  if (children.every(s => s === 'done')) return 'done'
  if (children.every(s => s === 'not-started')) return 'not-started'
  if (children.every(s => s === 'done' || s === 'in-review')) return 'in-review'
  return 'in-progress'
}
