import { and, eq, max, sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { functions, modules, projects, tasks, users } from '../../db/schema'
import type { CellValue, Sheet } from '../../lib/xlsx'
import { rollUpProject } from '../progress/rollup'
import { validateFunctionChanges, type FunctionChanges, type FunctionPatchBody, type FunctionValues } from './functionRules'

// Function List import from Excel, the server side of src/lib/functionImport.js: the same header
// detection, the same row rules and messages. Rows are checked against the project as stored;
// nothing is written until applyImport, which saves the valid new and changed rows.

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
] as const

export type ColumnKey = (typeof IMPORT_COLUMNS)[number]['key']
export type SheetRow = { line: number; values: Partial<Record<ColumnKey, string>> }

/** Most rows one file may hold. */
export const MAX_IMPORT_ROWS = 2000

const cell = (value: CellValue | undefined) => (value == null ? '' : String(value).trim())

/** Finds the header row (the first in the top 10 with Code and two more known headers) and the rows under it. */
export function readFunctionSheet(sheetRows: CellValue[][]): { header: number; rows: SheetRow[] } | null {
  for (let r = 0; r < Math.min(10, sheetRows.length); r += 1) {
    const map = new Map<number, ColumnKey>()
    ;(sheetRows[r] ?? []).forEach((text, c) => {
      // "Function name *": the asterisk only marks a required column.
      const label = cell(text).replace(/\s*\*\s*$/, '')
      const column = IMPORT_COLUMNS.find(col => ![...map.values()].includes(col.key) && col.match.test(label))
      if (column) map.set(c, column.key)
    })
    if (map.size >= 3 && [...map.values()].includes('code')) {
      const rows = sheetRows.slice(r + 1).map((row, i) => {
        const values: SheetRow['values'] = {}
        for (const [c, key] of map) values[key] = cell(row?.[c])
        return { line: r + i + 2, values }
      })
      return { header: r, rows: rows.filter(row => Object.values(row.values).some(Boolean)) }
    }
  }
  return null
}

/** The first visible sheet with Function List headers, or null. */
export function findFunctionSheet(sheets: Sheet[]): { sheetName: string; rows: SheetRow[] } | null {
  for (const sheet of sheets.filter(s => !s.hidden)) {
    const found = readFunctionSheet(sheet.rows)
    if (found) return { sheetName: sheet.name, rows: found.rows }
  }
  return null
}

type Status = 'not-started' | 'in-progress' | 'in-review' | 'done'
const STATUS_LABELS: Record<Status, string> = { 'not-started': 'Not started', 'in-progress': 'In progress', 'in-review': 'In review', done: 'Done' }

// "In progress" / "in-progress" / "DONE" -> status key.
function statusKey(text: string): string {
  const t = text.toLowerCase().replace(/[\s_]+/g, '-')
  return (Object.keys(STATUS_LABELS) as Status[]).find(key => key === t || STATUS_LABELS[key].toLowerCase().replace(/\s+/g, '-') === t) ?? text
}

export type ImportContext = {
  functions: (FunctionValues & { id: string; parentId: string | null; moduleId: string; hasTasks: boolean })[]
  modules: { id: string; name: string }[]
  // Active people who can be a PIC.
  people: { id: string; name: string; email: string }[]
}

export type PlannedFunction = {
  existingId: string | null
  changes: FunctionChanges
  moduleName: string
  parentCode: string | null
  isParent: boolean
}

export type ImportRow = {
  line: number
  code: string
  name: string
  moduleName: string
  parentCode: string | null
  action: 'new' | 'update' | 'unchanged' | 'error'
  errors: string[]
  plan: PlannedFunction | null
}

export type ImportSummary = {
  rows: ImportRow[]
  counts: Record<ImportRow['action'], number>
  newModules: string[]
}

// "Bayu Prakoso" / "bayu" / "bayu.prakoso@example.com" -> user id; first names only when unique.
function findPerson(people: ImportContext['people'], text: string): { id: string } | { ambiguous: true } | null {
  const t = text.toLowerCase()
  const exact = people.find(p => p.email.toLowerCase() === t || p.name.toLowerCase() === t)
  if (exact) return exact
  const first = people.filter(p => p.name.split(' ')[0].toLowerCase() === t)
  if (first.length > 1) return { ambiguous: true }
  return first[0] ?? null
}

const percent = (text: string) => text.replace('%', '').trim()
const asNumber = (text: string) => (text === '' ? Number.NaN : Number(text))

/**
 * What importing `rows` into the project would do. Existing functions match by code (case
 * ignored); blank cells keep the current value. Same rules and messages as the import screen, plus
 * what the database needs: sub-functions one level deep and in their parent's module, and no
 * sub-function under a parent whose own row cannot be saved.
 */
export function summarizeImport(rows: SheetRow[], ctx: ImportContext): ImportSummary {
  const byCode = new Map(ctx.functions.map(f => [f.code.toUpperCase(), f]))
  const byId = new Map(ctx.functions.map(f => [f.id, f]))
  const moduleName = (id: string | undefined) => ctx.modules.find(m => m.id === id)?.name ?? ''
  const fileRow = new Map<string, SheetRow>()
  for (const r of rows) {
    const code = r.values.code?.toUpperCase()
    if (code && !fileRow.has(code)) fileRow.set(code, r)
  }
  const parentCodes = new Set(rows.map(r => r.values.parent?.toUpperCase()).filter(Boolean))
  const seen = new Map<string, number>()
  // New module names, case ignored, spelled as first written.
  const newModules = new Map<string, string>()
  const accepted = new Set(byCode.keys())

  // The parent a code ends up with: its file row's parent cell, else its stored parent.
  const parentAfterImport = (code: string) => {
    const stored = byCode.get(code)
    return fileRow.get(code)?.values.parent?.toUpperCase() || (stored?.parentId ? byId.get(stored.parentId)!.code.toUpperCase() : '')
  }

  const result: ImportRow[] = rows.map(({ line, values }) => {
    const code = values.code?.toUpperCase() ?? ''
    const existing = byCode.get(code) ?? null
    const errors: string[] = []
    if (code && seen.has(code)) errors.push(`Code ${code} appears twice in the file (line ${seen.get(code)}).`)
    if (code) seen.set(code, line)

    // Parent: an existing function or one elsewhere in the file.
    const parentCode = values.parent?.toUpperCase() || (existing?.parentId ? byId.get(existing.parentId)!.code.toUpperCase() : '')
    const parent = parentCode ? byCode.get(parentCode) ?? null : null
    if (parentCode && !parent && !fileRow.has(parentCode)) errors.push(`Parent ${parentCode} is not in the project or the file.`)
    if (parentCode && parentCode === code) errors.push('A function cannot be its own parent.')
    const isParent = parentCodes.has(code) || ctx.functions.some(f => f.parentId && f.parentId === existing?.id)
    if (parentCode && parentCode !== code && parentAfterImport(parentCode)) errors.push(`${parentCode} is itself a sub-function. Sub-functions go one level deep.`)
    if (parentCode && isParent) errors.push(`${code} has sub-functions, so it cannot be a sub-function itself.`)

    // Module: by name; a sub-function sits in its parent's module.
    const parentModule = parentCode ? fileRow.get(parentCode)?.values.module || moduleName(parent?.moduleId) : ''
    const module = values.module || parentModule || moduleName(existing?.moduleId) || ''
    if (!module) errors.push('Module is empty.')
    else if (parentModule && module.toLowerCase() !== parentModule.toLowerCase()) errors.push(`A sub-function sits in its parent's module (${parentModule}).`)
    const known = ctx.modules.find(m => m.name.toLowerCase() === module.toLowerCase())
    if (module && !known && !newModules.has(module.toLowerCase())) newModules.set(module.toLowerCase(), module)

    const person = values.pic ? findPerson(ctx.people, values.pic) : null
    const current: FunctionValues = existing ?? {
      name: '', code: '', pic: '', type: '', complexity: '', description: null, mandays: Number.NaN, status: 'not-started', progress: 0, doc: null,
    }
    const body: FunctionPatchBody = { code: values.code ?? '' }
    if (values.name) body.name = values.name
    if (values.type) body.type = values.type
    if (values.complexity) body.complexity = values.complexity
    if (values.description) body.description = values.description
    if (values.pic) body.pic = person && 'id' in person ? person.id : values.pic
    // A parent's man-days, status and progress are rolled up: the cells are ignored, as on screen.
    if (!isParent) {
      if (values.mandays) body.mandays = asNumber(values.mandays)
      if (values.status) body.status = statusKey(values.status)
      if (values.progress) {
        const progress = asNumber(percent(values.progress))
        // A function with tasks takes its progress from them; the same figure is not a change.
        if (!(existing?.hasTasks && progress === existing.progress)) body.progress = progress
      }
    }
    const checked = validateFunctionChanges(current, body, {
      isParent,
      hasTasks: existing?.hasTasks ?? false,
      codeTaken: c => accepted.has(c) && c !== existing?.code.toUpperCase(),
      picExists: values.pic ? Boolean(person && 'id' in person) : Boolean(existing),
    })
    // The form messages ask to "choose"; in a file the reader needs the value that was wrong.
    const fromFile: Record<string, string> = {
      type: `Type “${values.type}” is not Screen, Report, Batch or Interface.`,
      complexity: `Complexity “${values.complexity}” is not Low, Medium or High.`,
      pic: person && 'ambiguous' in person ? `PIC “${values.pic}” matches more than one person. Use the full name or e-mail.` : `PIC “${values.pic}” is not in the team.`,
      status: `Status “${values.status}” is not Not started, In progress, In review or Done.`,
    }
    for (const [key, message] of Object.entries(checked.errors)) errors.push(fromFile[key] && values[key as ColumnKey] ? fromFile[key] : message)

    let action: ImportRow['action'] = 'error'
    let plan: PlannedFunction | null = null
    if (!errors.length && checked.changes) {
      plan = { existingId: existing?.id ?? null, changes: checked.changes, moduleName: known?.name ?? newModules.get(module.toLowerCase())!, parentCode: parentCode || null, isParent }
      const c = checked.changes
      const changed =
        !existing ||
        c.name !== existing.name || c.type !== existing.type || c.complexity !== existing.complexity || c.pic !== existing.pic ||
        c.description !== existing.description ||
        (!isParent && (c.mandays !== existing.mandays || c.status !== existing.status || c.progress !== existing.progress)) ||
        module.toLowerCase() !== moduleName(existing.moduleId).toLowerCase() ||
        (parentCode || '') !== (existing.parentId ? byId.get(existing.parentId)!.code.toUpperCase() : '')
      action = !existing ? 'new' : changed ? 'update' : 'unchanged'
      if (!existing) accepted.add(code)
    }
    return { line, code: code || '(no code)', name: (values.name || existing?.name) || '(no name)', moduleName: module, parentCode: parentCode || null, action, errors, plan }
  })

  // A sub-function cannot be saved under a new parent whose own row has errors.
  const failed = new Map(result.filter(r => r.action === 'error').map(r => [r.code, r.line]))
  for (const r of result) {
    if (r.action === 'error' || !r.parentCode || byCode.has(r.parentCode) || !failed.has(r.parentCode)) continue
    r.errors.push(`Parent ${r.parentCode} has errors (line ${failed.get(r.parentCode)}).`)
    r.action = 'error'
    r.plan = null
  }

  const counts = { new: 0, update: 0, unchanged: 0, error: 0 }
  for (const r of result) counts[r.action] += 1
  // Only modules a saved row lands in are created.
  return { rows: result, counts, newModules: [...newModules.values()].filter(name => result.some(r => r.plan?.moduleName === name)) }
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** The project's functions, modules and possible PICs, as the import rules read them. */
export async function loadImportContext(tx: Tx | Db, projectId: string): Promise<ImportContext> {
  const rows = await tx.select().from(functions).where(eq(functions.projectId, projectId))
  const withTasks = await tx
    .selectDistinct({ id: tasks.functionId })
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), sql`${tasks.functionId} is not null`))
  const taskSet = new Set(withTasks.map(t => t.id))
  const mods = await tx.select({ id: modules.id, name: modules.name }).from(modules).where(eq(modules.projectId, projectId))
  const people = await tx.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.isActive, true))
  return {
    functions: rows.map(f => ({
      id: f.id,
      parentId: f.parentFunctionId,
      moduleId: f.moduleId,
      hasTasks: taskSet.has(f.id),
      name: f.name,
      code: f.functionCode,
      pic: f.picId,
      type: f.type,
      complexity: f.complexity,
      description: f.description,
      mandays: f.estimateMandays,
      status: f.status,
      progress: f.progressPercent,
      doc: f.docKind ? { kind: f.docKind, name: f.docName!, version: f.docVersion! } : null,
    })),
    modules: mods,
    people,
  }
}

/** Checks the rows against the project as stored, without saving. Null when the project does not exist. */
export async function previewImport(db: Db, projectId: string, rows: SheetRow[]): Promise<ImportSummary | null> {
  const [project] = await db.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId))
  if (!project) return null
  return summarizeImport(rows, await loadImportContext(db, projectId))
}

export type AppliedImport = ImportSummary & { applied: { new: number; update: number; modules: number } }

/**
 * Saves the valid new and changed rows in one transaction: new modules after the existing ones,
 * new functions (parents first), updates, then the project's progress roll-up. Rows with errors
 * and unchanged rows are left alone. The project row is locked so two imports never interleave.
 */
export async function applyImport(db: Db, projectId: string, rows: SheetRow[]): Promise<AppliedImport | null> {
  return db.transaction(async tx => {
    const [project] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for('update')
    if (!project) return null
    const summary = summarizeImport(rows, await loadImportContext(tx, projectId))
    const planned = summary.rows.filter(r => r.plan && (r.action === 'new' || r.action === 'update'))

    const moduleIds = new Map((await tx.select({ id: modules.id, name: modules.name }).from(modules).where(eq(modules.projectId, projectId))).map(m => [m.name.toLowerCase(), m.id]))
    const [{ top }] = await tx.select({ top: max(modules.orderIndex) }).from(modules).where(eq(modules.projectId, projectId))
    let order = top ?? 0
    for (const name of summary.newModules) {
      order += 1
      const [row] = await tx.insert(modules).values({ projectId, name, orderIndex: order }).returning({ id: modules.id })
      moduleIds.set(name.toLowerCase(), row.id)
    }

    const ids = new Map((await tx.select({ id: functions.id, code: functions.functionCode }).from(functions).where(eq(functions.projectId, projectId))).map(f => [f.code.toUpperCase(), f.id]))
    const details = (p: PlannedFunction) => ({
      name: p.changes.name,
      functionCode: p.changes.code,
      picId: p.changes.pic,
      type: p.changes.type,
      complexity: p.changes.complexity,
      description: p.changes.description,
      moduleId: moduleIds.get(p.moduleName.toLowerCase())!,
    })
    const figures = (p: PlannedFunction) =>
      p.isParent ? {} : { estimateMandays: p.changes.mandays!, status: p.changes.status!, ...(p.changes.progress === undefined ? {} : { progressPercent: p.changes.progress }) }

    // Top-level rows first, so a new sub-function can point at a parent that is new in the same file.
    const byDepth = [...planned].sort((a, b) => Number(Boolean(a.plan!.parentCode)) - Number(Boolean(b.plan!.parentCode)))
    for (const r of byDepth) {
      const p = r.plan!
      const parentFunctionId = p.parentCode ? ids.get(p.parentCode)! : null
      if (p.existingId) {
        await tx.update(functions).set({ ...details(p), parentFunctionId, ...figures(p) }).where(eq(functions.id, p.existingId))
      } else {
        const [row] = await tx
          .insert(functions)
          .values({ projectId, ...details(p), parentFunctionId, ...(p.isParent ? { estimateMandays: 0, status: 'not-started' as const, progressPercent: 0 } : figures(p)) })
          .returning({ id: functions.id })
        ids.set(p.changes.code, row.id)
      }
    }
    // Sub-functions follow a parent that moved to another module.
    await tx.execute(sql`
      update ${functions} as child set module_id = parent.module_id
      from ${functions} as parent
      where child.parent_function_id = parent.id and child.project_id = ${projectId} and child.module_id <> parent.module_id`)
    if (planned.length) await rollUpProject(tx, projectId)

    return {
      ...summary,
      applied: { new: planned.filter(r => r.action === 'new').length, update: planned.filter(r => r.action === 'update').length, modules: summary.newModules.length },
    }
  })
}
