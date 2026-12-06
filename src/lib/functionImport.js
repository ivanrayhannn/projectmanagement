// Function List import from Excel: maps sheet rows to functions and summarises what an import
// would do (new, updated, unchanged, error) before anything is saved. Pure functions; the UI
// reads the file (lib/xlsx/read.js) and the store applies the result (importFunctions).
import { FUNCTION_STATUS } from '../data/functions.js'
import { TEAM } from '../data/team.js'
import { validateFunction } from './functionRules.js'

// Header text → field. The first row in the top 10 with at least three known headers is the header row.
export const IMPORT_COLUMNS = [
  { key: 'module', label: 'Module', match: /^module/i },
  { key: 'parent', label: 'Parent code', match: /parent/i },
  { key: 'code', label: 'Code', match: /^(function\s*)?(code|kode)/i },
  { key: 'name', label: 'Function name', match: /^(function(\s*name)?|nama|name)$/i },
  { key: 'type', label: 'Type', match: /^(type|tipe)/i },
  { key: 'complexity', label: 'Complexity', match: /complex/i },
  { key: 'mandays', label: 'Man-days', match: /man.?days?|^md$|estimate/i },
  { key: 'pic', label: 'PIC', match: /^pic|owner/i },
  { key: 'status', label: 'Status', match: /^status/i },
  { key: 'progress', label: 'Progress %', match: /progress|^%$/i },
  { key: 'description', label: 'Description', match: /descr|deskripsi/i },
]

const cell = value => (value == null ? '' : String(value).trim())

/** Finds the header row and returns { header: rowIndex, rows: [{ line, values: { key: text } }] } or null. */
export function readFunctionSheet(sheetRows) {
  for (let r = 0; r < Math.min(10, sheetRows.length); r += 1) {
    const map = {}
    ;(sheetRows[r] ?? []).forEach((text, c) => {
      // "Function name *": the asterisk only marks a required column.
      const label = cell(text).replace(/\s*\*\s*$/, '')
      const column = IMPORT_COLUMNS.find(col => !Object.values(map).includes(col.key) && col.match.test(label))
      if (column) map[c] = column.key
    })
    if (Object.keys(map).length >= 3 && Object.values(map).includes('code')) {
      const rows = sheetRows.slice(r + 1).map((row, i) => {
        const values = {}
        Object.entries(map).forEach(([c, key]) => { values[key] = cell(row?.[c]) })
        return { line: r + i + 2, values }
      })
      return { header: r, rows: rows.filter(row => Object.values(row.values).some(Boolean)) }
    }
  }
  return null
}

// "In progress" / "in-progress" / "DONE" → status key.
function statusKey(text) {
  const t = text.toLowerCase().replace(/[\s_]+/g, '-')
  return Object.keys(FUNCTION_STATUS).find(key => key === t || FUNCTION_STATUS[key].label.toLowerCase().replace(/\s+/g, '-') === t) ?? text
}

// "Bayu Prakoso" / "Bayu" / "bayu" → team member id.
function picId(text) {
  const t = text.toLowerCase()
  return TEAM.find(m => m.id === t || m.name.toLowerCase() === t || m.name.split(' ')[0].toLowerCase() === t)?.id ?? text
}

const percent = text => text.replace('%', '').trim()

/**
 * Summary of importing `rows` into `projectId`. Existing functions match by code (case-insensitive);
 * blank cells keep the current value. Returns { rows: [{ line, code, name, moduleName, action,
 * errors: [], fn }], counts, newModules: [names] }. `fn` holds the full function for new and
 * updated rows, ready for importFunctions.
 */
export function summarizeImport(rows, { projectId, modules, functions }) {
  const projectFns = functions.filter(f => f.projectId === projectId)
  const projectModules = modules.filter(m => m.projectId === projectId)
  const byCode = new Map(projectFns.map(f => [f.code.toUpperCase(), f]))
  const fileCodes = new Set(rows.map(r => r.values.code?.toUpperCase()).filter(Boolean))
  const parentCodes = new Set(rows.map(r => r.values.parent?.toUpperCase()).filter(Boolean))
  const seen = new Map()
  const newModules = new Set()
  const accepted = [...projectFns]

  const result = rows.map(({ line, values }) => {
    const code = values.code?.toUpperCase() ?? ''
    const existing = byCode.get(code) ?? null
    const errors = []
    if (code && seen.has(code)) errors.push(`Code ${code} appears twice in the file (line ${seen.get(code)}).`)
    if (code) seen.set(code, line)

    // Parent: an existing function or one earlier/elsewhere in the file.
    const parentCode = values.parent?.toUpperCase() || (existing?.parentId ? projectFns.find(f => f.id === existing.parentId)?.code.toUpperCase() : '')
    const parent = parentCode ? byCode.get(parentCode) ?? null : null
    if (parentCode && !parent && !fileCodes.has(parentCode)) errors.push(`Parent ${parentCode} is not in the project or the file.`)
    if (parentCode && parentCode === code) errors.push('A function cannot be its own parent.')

    // Module: by name; sub-functions take the parent's module when the cell is blank.
    const parentRow = parentCode && !parent ? rows.find(r => r.values.code?.toUpperCase() === parentCode) : null
    const moduleName = values.module
      || projectModules.find(m => m.id === (existing?.moduleId ?? parent?.moduleId))?.name
      || parentRow?.values.module
      || ''
    if (!moduleName) errors.push('Module is empty.')
    const module = projectModules.find(m => m.name.toLowerCase() === moduleName.toLowerCase())
    if (moduleName && !module) newModules.add(moduleName)

    const isParent = parentCodes.has(code) || projectFns.some(f => f.parentId && f.parentId === existing?.id)
    const pick = (key, current) => (values[key] ? values[key] : current ?? '')
    const form = {
      name: pick('name', existing?.name),
      code: values.code || '',
      type: pick('type', existing?.type),
      complexity: pick('complexity', existing?.complexity),
      pic: values.pic ? picId(values.pic) : existing?.pic ?? '',
      description: pick('description', existing?.description),
      mandays: values.mandays || String(existing?.mandays ?? ''),
      status: values.status ? statusKey(values.status) : existing?.status ?? 'not-started',
      progress: values.progress ? percent(values.progress) : String(existing?.progress ?? 0),
      docKind: existing?.doc?.kind ?? '',
      docName: existing?.doc?.name ?? '',
      docVersion: existing?.doc?.version ?? '',
    }
    const checked = validateFunction(form, { fn: existing, siblings: accepted, isParent })
    // The form messages ask to "choose"; in a file the reader needs the value that was wrong.
    const fromFile = {
      type: `Type “${values.type}” is not Screen, Report, Batch or Interface.`,
      complexity: `Complexity “${values.complexity}” is not Low, Medium or High.`,
      pic: `PIC “${values.pic}” is not in the team.`,
      status: `Status “${values.status}” is not Not started, In progress, In review or Done.`,
    }
    Object.entries(checked.errors).forEach(([key, message]) => errors.push(fromFile[key] && values[key] ? fromFile[key] : message))

    let action = 'error'
    let fn = null
    if (!errors.length) {
      fn = {
        ...(existing ?? { id: null, projectId, description: '', doc: null }),
        ...checked.patch,
        moduleName,
        parentCode: parentCode || null,
        ...(isParent ? { mandays: 0, progress: 0, status: existing?.status ?? 'in-progress' } : {}),
      }
      const changed = !existing || ['name', 'type', 'complexity', 'pic', 'description', 'mandays', 'status', 'progress'].some(k => fn[k] !== existing[k])
        || (moduleName.toLowerCase() !== (projectModules.find(m => m.id === existing.moduleId)?.name.toLowerCase() ?? ''))
      action = !existing ? 'new' : changed ? 'update' : 'unchanged'
      if (!existing) accepted.push({ ...fn, id: 'file:' + code })
    }
    return { line, code: code || '(no code)', name: form.name || '(no name)', moduleName, parentCode: parentCode || null, action, errors, fn }
  })

  const counts = { new: 0, update: 0, unchanged: 0, error: 0 }
  result.forEach(r => { counts[r.action] += 1 })
  return { rows: result, counts, newModules: [...newModules] }
}

// Sample sheet for "Use sample data": a mix of new, updated, unchanged and invalid rows for CRM-P2.
export const SAMPLE_SHEET = [
  ['DX Hub · Function List import', '', '', '', '', '', '', '', '', ''],
  ['Module', 'Code', 'Function name', 'Parent code', 'Type', 'Complexity', 'Man-days', 'PIC', 'Status', 'Progress %'],
  ['Lead Management', 'CRM-LD-02', 'Lead scoring & qualification', '', 'Screen', 'High', 7, 'Jundi', 'In review', 90],
  ['Lead Management', 'CRM-LD-03', 'Lead assignment rules', '', 'Batch', 'Medium', 4, 'Bayu', 'Done', 100],
  ['Lead Management', 'CRM-LD-04', 'Lead de-duplication', '', 'Batch', 'Medium', 3.5, 'Bayu', 'Not started', 0],
  ['Opportunity & Quotation', 'CRM-OP-02.4', 'Quotation e-signature', 'CRM-OP-02', 'Interface', 'High', 5, 'Bayu', 'Not started', 0],
  ['Marketing Campaign', 'CRM-MC-01', 'Campaign builder', '', 'Screen', 'High', 8, 'Ilham', 'Not started', 0],
  ['Marketing Campaign', 'CRM-MC-02', 'Campaign result report', '', 'Report', 'Medium', 3, 'Jundi', 'Not started', 0],
  ['Customer Service', 'CRM-CS-04', 'Customer satisfaction survey', '', 'Screen', 'Medium', 2.3, 'Ilham', 'Not started', 0],
  ['Customer Service', 'CRM-CS-05', 'Knowledge base', '', 'Portal', 'Medium', 4, 'Ilham', 'Done', 60],
]
