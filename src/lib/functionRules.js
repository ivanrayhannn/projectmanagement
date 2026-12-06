// Validation for editing a function in the Function List. Pure: takes the form values and the
// project's functions, returns { errors: { field: message }, patch } — patch is only valid
// when errors is empty. The backend will repeat the same rules.
import { COMPLEXITIES, FUNCTION_STATUS, FUNCTION_TYPES } from '../data/functions.js'
import { memberById } from '../data/lookup.js'

export const DOC_KINDS = ['FSD', 'UISS', 'TSD']
export const CODE_PATTERN = /^[A-Z0-9][A-Z0-9.-]{1,23}$/
export const MAX_MANDAYS = 250

/**
 * values: raw form values (strings). fn: the function being edited (null for a new one).
 * siblings: all functions of the project. isParent: has sub-functions, so man-days, status
 * and progress are rolled up and not edited.
 */
export function validateFunction(values, { fn, siblings, isParent }) {
  const errors = {}
  const text = key => String(values[key] ?? '').trim()

  const name = text('name')
  if (!name) errors.name = 'Enter a function name.'
  else if (name.length > 120) errors.name = 'Keep the name under 120 characters.'

  const code = text('code').toUpperCase()
  if (!code) errors.code = 'Enter a function code, e.g. CRM-LD-04.'
  else if (!CODE_PATTERN.test(code)) errors.code = '2–24 letters, digits, dots or dashes, e.g. CRM-LD-04 or CRM-LD-04.1.'
  else if (siblings.some(f => f.id !== fn?.id && f.code.toUpperCase() === code)) errors.code = `${code} is already used in this project.`

  const type = text('type')
  if (!FUNCTION_TYPES.includes(type)) errors.type = 'Choose a type.'
  const complexity = text('complexity')
  if (!COMPLEXITIES.includes(complexity)) errors.complexity = 'Choose a complexity.'

  const pic = text('pic')
  if (!memberById[pic]) errors.pic = 'Choose a PIC from the team.'

  const description = text('description')
  if (description.length > 1000) errors.description = 'Keep the description under 1,000 characters.'

  const patch = { name, code, type, complexity, pic, description }

  if (!isParent) {
    const mandays = Number(text('mandays'))
    if (text('mandays') === '' || Number.isNaN(mandays)) errors.mandays = 'Enter the estimate in man-days.'
    else if (mandays <= 0) errors.mandays = 'The estimate must be more than 0 man-days.'
    else if (mandays > MAX_MANDAYS) errors.mandays = `Split functions above ${MAX_MANDAYS} man-days into sub-functions.`
    else if (!Number.isInteger(mandays * 2)) errors.mandays = 'Use steps of 0.5 man-day.'

    const status = text('status')
    if (!FUNCTION_STATUS[status]) errors.status = 'Choose a status.'

    const progress = Number(text('progress'))
    if (text('progress') === '' || !Number.isInteger(progress) || progress < 0 || progress > 100) {
      errors.progress = 'Enter a whole number from 0 to 100.'
    } else if (!errors.status) {
      if (status === 'done' && progress !== 100) errors.progress = 'A Done function is 100%. Set 100 or change the status.'
      else if (status === 'not-started' && progress > 0) errors.progress = 'Not started means 0%. Set 0 or change the status to In progress.'
      else if (progress === 100 && status !== 'done' && status !== 'in-review') errors.progress = '100% needs the status In review or Done.'
    }
    Object.assign(patch, { mandays, status, progress })
  }

  const docKind = text('docKind')
  if (!docKind) {
    patch.doc = null
  } else {
    const docName = text('docName')
    const docVersion = text('docVersion')
    if (!DOC_KINDS.includes(docKind)) errors.docKind = 'Choose FSD, UISS or TSD.'
    if (!docName) errors.docName = 'Enter the document file name.'
    if (!/^\d+(\.\d+){0,2}$/.test(docVersion)) errors.docVersion = 'Use a version like 1.0 or 2.1.3.'
    patch.doc = { kind: docKind, name: docName, version: docVersion }
  }

  return { errors, patch }
}

// Fields the bulk edit can set. Status and progress only apply to rows without sub-functions.
export const BULK_FIELDS = ['pic', 'type', 'complexity', 'status', 'progress']

/**
 * Bulk edit of several functions. values: { pic, type, complexity, status, progress } where ''
 * keeps each function's current value. Each target is checked with validateFunction, so the bulk
 * edit follows the same rules as the single edit. A new status with progress left blank takes the
 * progress it implies (Done → 100, Not started → 0). parentIds: ids of functions that have
 * sub-functions. Returns { rows: [{ fn, patch, changed, errors: [] }], changed, skipped, errors }.
 */
export function validateBulkEdit(values, { targets, functions, parentIds }) {
  const set = key => String(values[key] ?? '').trim()
  const rows = targets.map(fn => {
    const isParent = parentIds.has(fn.id)
    const siblings = functions.filter(f => f.projectId === fn.projectId)
    let progress = set('progress')
    if (!progress && set('status') === 'done') progress = '100'
    if (!progress && set('status') === 'not-started') progress = '0'
    const form = {
      name: fn.name,
      code: fn.code,
      description: fn.description ?? '',
      pic: set('pic') || fn.pic,
      type: set('type') || fn.type,
      complexity: set('complexity') || fn.complexity,
      mandays: String(fn.mandays),
      status: set('status') || fn.status,
      progress: progress || String(fn.progress),
      docKind: fn.doc?.kind ?? '',
      docName: fn.doc?.name ?? '',
      docVersion: fn.doc?.version ?? '',
    }
    const checked = validateFunction(form, { fn, siblings, isParent })
    const patch = {}
    BULK_FIELDS.forEach(key => {
      if (key in checked.patch && checked.patch[key] !== fn[key]) patch[key] = checked.patch[key]
    })
    const errors = Object.values(checked.errors)
    return { fn, patch, changed: !errors.length && Object.keys(patch).length > 0, errors }
  })
  return {
    rows,
    changed: rows.filter(r => r.changed).length,
    skipped: rows.filter(r => !r.changed && !r.errors.length).length,
    errors: rows.filter(r => r.errors.length).length,
  }
}
