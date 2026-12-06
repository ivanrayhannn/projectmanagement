// Function List as an Excel workbook: the export of a project and the blank import template.
// Both use the columns the import reads (lib/functionImport.js), so an exported file can be
// edited and uploaded again.
import { COMPLEXITIES, FUNCTION_STATUS, FUNCTION_TYPES } from '../data/functions.js'
import { TEAM } from '../data/team.js'
import { buildFunctionTree } from './functionTree.js'
import { DOC_KINDS, MAX_MANDAYS } from './functionRules.js'
import { buildXlsx, colName } from './xlsx/write.js'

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
const FIRST_DATA_ROW = 4 // rows 1–3: title, hint, header
const statusLabel = key => FUNCTION_STATUS[key]?.label ?? ''
const picName = id => TEAM.find(m => m.id === id)?.name ?? ''

function header() {
  return { ht: 22, cells: COLUMNS.map(c => ({ v: c.label + (c.required ? ' *' : ''), s: 'header' })) }
}

// Dropdowns on the data rows, so values match what the import accepts.
function validations(lastRow) {
  const range = col => `${col}${FIRST_DATA_ROW}:${col}${lastRow}`
  return [
    { sqref: range('E'), list: FUNCTION_TYPES },
    { sqref: range('F'), list: COMPLEXITIES },
    { sqref: range('H'), list: TEAM.map(m => m.name) },
    { sqref: range('I'), list: Object.values(FUNCTION_STATUS).map(s => s.label) },
  ]
}

// Depth-first rows: module, its functions, their sub-functions.
function treeRows(modules) {
  const rows = []
  const walk = (node, module, parent) => {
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
        { v: picName(node.pic), s: 'input' },
        // Rolled-up rows carry no status of their own.
        { v: isParent ? '' : statusLabel(node.status), s: 'input' },
        { v: node.progress, s: 'input' },
        { v: node.description ?? '', s: 'input' },
      ],
    })
    node.children.forEach(child => walk(child, module, node))
  }
  modules.forEach(m => m.children.forEach(fn => walk(fn, m, null)))
  return rows
}

function instructionsSheet() {
  const row = (a, b, s = 'input') => ({ ht: 30, cells: [{ v: a, s: 'label' }, { v: b, s }] })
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
      row('Parent code', 'Code of the parent function for a sub-function. The parent can be in the project or in this file.'),
      row('Type', FUNCTION_TYPES.join(', ')),
      row('Complexity', COMPLEXITIES.join(', ')),
      row('Man-days', `Estimate, more than 0 and up to ${MAX_MANDAYS}, in steps of 0.5. Ignored for rows that have sub-functions (their man-days are the sum).`),
      row('PIC', 'Name of a team member: ' + TEAM.map(m => m.name).join(', ') + '.'),
      row('Status', Object.values(FUNCTION_STATUS).map(s => s.label).join(', ') + '. Done must be 100%; Not started must be 0%; 100% needs In review or Done.'),
      row('Progress %', 'Whole number 0–100. Ignored for rows that have sub-functions (their progress is the man-day weighted average).'),
      row('Description', 'Optional, up to 1,000 characters.'),
      row('Blank cells', 'On an existing code, a blank cell keeps the current value. Documents (' + DOC_KINDS.join(' / ') + ') are kept and edited in DX Hub.'),
    ],
  }
}

/** Export of one project's Function List. Returns the .xlsx bytes. */
export function buildFunctionExport({ project, modules, functions, today }) {
  const tree = buildFunctionTree(modules, functions, project.id)
  const rows = treeRows(tree.modules)
  const lastRow = FIRST_DATA_ROW + Math.max(rows.length, 1) + 49 // room to add rows
  return buildXlsx([
    {
      name: 'Function List',
      tabColor: '#1F3864',
      cols: COLUMNS.map(c => c.width),
      freezeRows: 3,
      merges: [`A1:${LAST}1`, `A2:${LAST}2`],
      validations: validations(lastRow),
      rows: [
        { ht: 26, cells: [{ v: `Function List — ${project.code} ${project.name}`, s: 'title' }] },
        { ht: 30, cells: [{ v: `Exported ${today} · ${tree.count} functions · ${tree.mandays} man-days · ${tree.progress}% weighted progress. Bold rows have sub-functions: their man-days and progress are rolled up. Edit and upload again to update.`, s: 'hint' }] },
        header(),
        ...rows,
      ],
    },
    instructionsSheet(),
  ], { title: `${project.code} Function List` })
}

/** Blank import template with three example rows (yellow) to overwrite. */
export function buildFunctionTemplate() {
  const example = values => ({ cells: values.map(v => ({ v, s: 'example' })) })
  const empty = Array.from({ length: 40 }, () => ({ cells: COLUMNS.map(() => ({ v: '', s: 'input' })) }))
  return buildXlsx([
    {
      name: 'Function List',
      tabColor: '#1F3864',
      cols: COLUMNS.map(c => c.width),
      freezeRows: 3,
      merges: [`A1:${LAST}1`, `A2:${LAST}2`],
      validations: validations(FIRST_DATA_ROW + 3 + empty.length),
      rows: [
        { ht: 26, cells: [{ v: 'Function List — import template', s: 'title' }] },
        { ht: 30, cells: [{ v: 'Columns with * are required. Yellow rows are examples: overwrite or delete them. Rules are on the Instructions sheet.', s: 'hint' }] },
        header(),
        example(['Lead Management', 'CRM-LD-04', 'Lead de-duplication', '', 'Batch', 'Medium', 3.5, 'Bayu Prakoso', 'Not started', 0, 'Merge leads that share a phone number or e-mail.']),
        example(['Lead Management', 'CRM-LD-05', 'Lead import', '', 'Screen', 'Medium', '', 'Ilham Ramadhan', 'Not started', 0, 'Parent: man-days and progress come from its sub-functions.']),
        example(['', 'CRM-LD-05.1', 'Upload & column mapping', 'CRM-LD-05', 'Screen', 'Low', 2, 'Ilham Ramadhan', 'Not started', 0, 'Sub-function: module is taken from the parent.']),
        ...empty,
      ],
    },
    instructionsSheet(),
  ], { title: 'Function List template' })
}
