import { asc, eq } from 'drizzle-orm'
// The app's own .xlsx writer (fflate only, no DOM), shared so server and browser files look alike.
import { buildXlsx, colName } from '../../../src/lib/xlsx/write.js'
import type { Db } from '../../db/client'
import { documentKind, functionComplexity, functionType, users } from '../../db/schema'
import { jakartaToday } from '../portfolio/scope'
import { MAX_MANDAYS } from './functionRules'
import { loadFunctionTree, type FunctionNode, type ModuleNode } from './functionTree'

// Function List workbooks on the server, laid out like src/lib/functionWorkbook.js: the export of a
// project and the blank import template. Both use the columns the import reads, so an exported file
// can be edited and uploaded again. PICs are the active users of DX Hub.

type Cell = { v: string | number; s?: string }
type Row = { ht?: number; cells: Cell[] }

const COLUMNS = [
  { label: 'Module', width: 26, required: true },
  { label: 'Code', width: 16, required: true },
  { label: 'Function name', width: 36, required: true },
  { label: 'Parent code', width: 14 },
  { label: 'Type', width: 12 },
  { label: 'Complexity', width: 12 },
  { label: 'Man-days', width: 11 },
  { label: 'PIC', width: 20 },
  { label: 'Status', width: 13 },
  { label: 'Progress %', width: 11 },
  { label: 'Description', width: 48 },
]
const LAST = colName(COLUMNS.length - 1)
const FIRST_DATA_ROW = 4 // rows 1 to 3: title, hint, header
const STATUS_LABELS: Record<string, string> = { 'not-started': 'Not started', 'in-progress': 'In progress', 'in-review': 'In review', done: 'Done' }
// Excel keeps an in-cell dropdown list to 255 characters, and a comma splits an item.
const MAX_LIST = 255

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const header = (): Row => ({ ht: 22, cells: COLUMNS.map(c => ({ v: c.label + (c.required ? ' *' : ''), s: 'header' })) })

/** Names for the PIC dropdown, or null when the list would not fit in a cell dropdown. */
function picList(people: string[]): string[] | null {
  if (!people.length || people.some(n => n.includes(',')) || people.join(',').length > MAX_LIST) return null
  return people
}

// Dropdowns on the data rows, so values match what the import accepts.
function validations(lastRow: number, people: string[]) {
  const range = (col: string) => `${col}${FIRST_DATA_ROW}:${col}${lastRow}`
  const pics = picList(people)
  return [
    { sqref: range('E'), list: [...functionType.enumValues] },
    { sqref: range('F'), list: [...functionComplexity.enumValues] },
    ...(pics ? [{ sqref: range('H'), list: pics }] : []),
    { sqref: range('I'), list: Object.values(STATUS_LABELS) },
  ]
}

// Depth-first rows: module, its functions, their sub-functions.
function treeRows(modules: ModuleNode[]): Row[] {
  const rows: Row[] = []
  const walk = (node: FunctionNode, module: ModuleNode, parent: FunctionNode | null) => {
    const isParent = node.children.length > 0
    rows.push({
      cells: [
        { v: module.name, s: 'input' },
        { v: node.code, s: isParent ? 'inputBold' : 'input' },
        { v: node.name, s: isParent ? 'inputBold' : 'input' },
        { v: parent?.code ?? '', s: 'input' },
        { v: node.type, s: 'input' },
        { v: node.complexity, s: 'input' },
        { v: node.mandays, s: 'input' },
        { v: node.pic.name, s: 'input' },
        // Rolled-up rows carry no status of their own.
        { v: isParent ? '' : STATUS_LABELS[node.status], s: 'input' },
        { v: node.progress, s: 'input' },
        { v: node.description ?? '', s: 'input' },
      ],
    })
    node.children.forEach(child => walk(child, module, node))
  }
  modules.forEach(m => m.children.forEach(fn => walk(fn, m, null)))
  return rows
}

function instructionsSheet(people: string[]) {
  const row = (a: string, b: string, s = 'input'): Row => ({ ht: 30, cells: [{ v: a, s: 'label' }, { v: b, s }] })
  const pics = picList(people)
  return {
    name: 'Instructions',
    tabColor: '#BF9000',
    cols: [22, 96],
    gridLines: false,
    rows: [
      { ht: 26, cells: [{ v: 'How to fill the Function List', s: 'title' }] },
      { ht: 30, cells: [{ v: 'One row per function. Upload the file in DX Hub › Function List › Import Excel; you see a summary before anything is saved.', s: 'hint' }] },
      { ht: 20, cells: [{ v: 'Column', s: 'section' }, { v: 'Rule', s: 'section' }] },
      row('Module *', 'Module name. A new name creates a new module. Sub-functions may leave it blank: they take the module of their parent.'),
      row('Code *', 'Unique in the project, 2–24 letters, digits, dots or dashes (e.g. CRM-LD-04, CRM-LD-04.1). An existing code updates that function.'),
      row('Function name *', 'Up to 120 characters.'),
      row('Parent code', 'Code of the parent function for a sub-function. The parent can be in the project or in this file. Sub-functions go one level deep.'),
      row('Type', functionType.enumValues.join(', ')),
      row('Complexity', functionComplexity.enumValues.join(', ')),
      row('Man-days', `Estimate, more than 0 and up to ${MAX_MANDAYS}, in steps of 0.5. Ignored for rows that have sub-functions (their man-days are the sum).`),
      row('PIC', 'Full name or e-mail of a DX Hub user; a first name works when only one person has it.' + (pics ? ` People: ${pics.join(', ')}.` : '')),
      row('Status', Object.values(STATUS_LABELS).join(', ') + '. Done must be 100%; Not started must be 0%; 100% needs In review or Done.'),
      row('Progress %', 'Whole number 0–100. Ignored for rows that have sub-functions (their progress is the man-day weighted average) and for functions with tasks (it follows the tasks).'),
      row('Description', 'Optional, up to 1,000 characters.'),
      row('Blank cells', 'On an existing code, a blank cell keeps the current value. Documents (' + documentKind.enumValues.join(' / ') + ') are kept and edited in DX Hub.'),
    ],
  }
}

/** Names of the active users, the people a PIC cell may name. */
export async function activePeople(db: Db): Promise<string[]> {
  const rows = await db.select({ name: users.name }).from(users).where(eq(users.isActive, true)).orderBy(asc(users.name))
  return rows.map(r => r.name)
}

/** A project's Function List as .xlsx bytes and its file name; null when the project does not exist. */
export async function buildFunctionExport(db: Db, projectId: string, { today = jakartaToday() } = {}): Promise<{ fileName: string; bytes: Uint8Array } | null> {
  const loaded = await loadFunctionTree(db, projectId)
  if (!loaded) return null
  const { project, modules } = loaded.data
  const people = await activePeople(db)
  const rows = treeRows(modules)
  const lastRow = FIRST_DATA_ROW + Math.max(rows.length, 1) + 49 // room to add rows
  const bytes = buildXlsx(
    [
      {
        name: 'Function List',
        tabColor: '#1F3864',
        cols: COLUMNS.map(c => c.width),
        freezeRows: 3,
        merges: [`A1:${LAST}1`, `A2:${LAST}2`],
        validations: validations(lastRow, people),
        rows: [
          { ht: 26, cells: [{ v: `Function List: ${project.code} ${project.name}`, s: 'title' }] },
          {
            ht: 30,
            cells: [{ v: `Exported ${today} · ${project.count} functions · ${project.mandays} man-days · ${project.progress}% weighted progress. Bold rows have sub-functions: their man-days and progress are rolled up. Edit and upload again to update.`, s: 'hint' }],
          },
          header(),
          ...rows,
        ],
      },
      instructionsSheet(people),
    ],
    { title: `${project.code} Function List` },
  )
  return { fileName: `${project.code}-function-list-${today}.xlsx`, bytes }
}

/** Blank import template with three example rows (yellow) to overwrite. */
export async function buildFunctionTemplate(db: Db): Promise<{ fileName: string; bytes: Uint8Array }> {
  const people = await activePeople(db)
  const example = (values: (string | number)[]): Row => ({ cells: values.map(v => ({ v, s: 'example' })) })
  const empty = Array.from({ length: 40 }, (): Row => ({ cells: COLUMNS.map(() => ({ v: '', s: 'input' })) }))
  const bytes = buildXlsx(
    [
      {
        name: 'Function List',
        tabColor: '#1F3864',
        cols: COLUMNS.map(c => c.width),
        freezeRows: 3,
        merges: [`A1:${LAST}1`, `A2:${LAST}2`],
        validations: validations(FIRST_DATA_ROW + 3 + empty.length, people),
        rows: [
          { ht: 26, cells: [{ v: 'Function List: import template', s: 'title' }] },
          { ht: 30, cells: [{ v: 'Columns with * are required. Yellow rows are examples: overwrite or delete them. Rules are on the Instructions sheet.', s: 'hint' }] },
          header(),
          example(['Lead Management', 'CRM-LD-04', 'Lead de-duplication', '', 'Batch', 'Medium', 3.5, 'Bayu Prakoso', 'Not started', 0, 'Merge leads that share a phone number or e-mail.']),
          example(['Lead Management', 'CRM-LD-05', 'Lead import', '', 'Screen', 'Medium', '', 'Ilham Ramadhan', 'Not started', 0, 'Parent: man-days and progress come from its sub-functions.']),
          example(['', 'CRM-LD-05.1', 'Upload & column mapping', 'CRM-LD-05', 'Screen', 'Low', 2, 'Ilham Ramadhan', 'Not started', 0, 'Sub-function: module is taken from the parent.']),
          ...empty,
        ],
      },
      instructionsSheet(people),
    ],
    { title: 'Function List template' },
  )
  return { fileName: 'DXHub-function-list-template.xlsx', bytes }
}
