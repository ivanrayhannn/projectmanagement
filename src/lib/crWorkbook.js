// Change Request Excel workbook: the downloadable template (CR info, Flow Before, Flow After,
// Step Description) and the parser that turns an uploaded workbook back into CR data.
import { buildXlsx } from './xlsx/write.js'
import { readXlsx, serialToIso } from './xlsx/read.js'
import { note } from './flow/shapes.js'
import { CR019_AFTER, CR019_BEFORE, CR019_STEPS } from '../data/crFlows.js'
import { CHANGE_TYPES } from '../data/changeRequests.js'

// CR Info fields, in sheet order. aliases: other labels accepted on upload.
const INFO_FIELDS = [
  { section: '1. Request' },
  { key: 'crId', label: 'CR ID', hint: 'Leave empty for a new CR. Put an existing ID (e.g. CR-019) to update that CR.', aliases: ['cr no', 'cr number', 'id'] },
  { key: 'title', label: 'Change title *', hint: 'Short name of the change.', aliases: ['title', 'change', 'judul'] },
  { key: 'project', label: 'Project code *', hint: 'Project the change belongs to, e.g. ', aliases: ['project', 'project code', 'proyek'] },
  { key: 'requestedBy', label: 'Requested by *', hint: 'Company — department, e.g. PT Arunika Finance — Sales Ops', aliases: ['requester', 'requested by', 'pemohon'] },
  { key: 'date', label: 'Request date', hint: 'YYYY-MM-DD', aliases: ['date', 'tanggal'] },
  { key: 'reason', label: 'Background / reason *', hint: 'Why the change is needed: the problem in today’s process.', aliases: ['reason', 'background', 'latar belakang'], tall: true },
  { section: '2. Change & impact' },
  { key: 'objective', label: 'Objective / benefit', hint: 'What gets better after the change (measurable if possible).', aliases: ['objective', 'benefit', 'tujuan'], tall: true },
  { key: 'scope', label: 'Scope of change', hint: 'What is included.', aliases: ['scope', 'in scope', 'ruang lingkup'], tall: true },
  { key: 'outOfScope', label: 'Out of scope', hint: 'What is explicitly not included.', aliases: ['out of scope'] },
  { key: 'systems', label: 'Impacted systems', hint: 'Applications, interfaces or reports affected.', aliases: ['systems', 'impacted system', 'sistem'] },
  { key: 'impact', label: 'Impact (man-days) *', hint: 'Estimated effort from the impact analysis.', aliases: ['impact', 'man-days', 'man days', 'effort'] },
  { key: 'billable', label: 'Billable *', hint: 'Yes or No', aliases: ['billable', 'billing'] },
  { key: 'goLive', label: 'Target go-live', hint: 'YYYY-MM-DD', aliases: ['go-live', 'go live', 'target date'] },
  { key: 'risks', label: 'Risks / dependencies', hint: 'Anything that can delay or block the change.', aliases: ['risk', 'risks', 'dependencies', 'risiko'], tall: true },
]

const STEP_COLUMNS = [
  { key: 'flow', label: 'Flow', width: 9, match: /^(flow|before\s*\/\s*after|as-?is\s*\/\s*to-?be)$/ },
  { key: 'step', label: 'Step', width: 7, match: /^(step|no\.?|#)/ },
  { key: 'process', label: 'Process', width: 30, match: /process|activity|aktivitas|proses/ },
  { key: 'system', label: 'System', width: 18, match: /system|application|aplikasi/ },
  { key: 'pic', label: 'PIC / Department', width: 20, match: /pic|actor|role|department|owner/ },
  { key: 'description', label: 'Description / Business Rule', width: 56, match: /descr|business rule|detail|keterangan/ },
  { key: 'next', label: 'Next Step', width: 10, match: /next/ },
  { key: 'reference', label: 'Master Reference', width: 24, match: /master|reference|referensi/ },
  { key: 'change', label: 'Change', width: 12, match: /^change|perubahan/ },
  { key: 'remark', label: 'Remark / Example', width: 28, match: /remark|example|note|comment|catatan|contoh/ },
]

const NOTE_BEFORE = [
  'Example — replace with the AS-IS (current) flow',
  'Draw with Insert › Shapes and arrows, or paste a picture (PNG/JPG) of the flow.',
  'Keep numbered step markers so they match the Step Description sheet.',
  'This yellow note is skipped when the file is uploaded.',
]
const NOTE_AFTER = [
  'Example — replace with the TO-BE (proposed) flow',
  'Show what changes: new screens, removed steps, new masters.',
  'Keep numbered step markers so they match the Step Description sheet.',
  'This yellow note is skipped when the file is uploaded.',
]
const NOTE_BLANK = state => [
  `Draw the ${state} flow here`,
  'Use Insert › Shapes and arrows, or paste a picture (PNG/JPG) of the flow.',
  'This yellow note is skipped when the file is uploaded.',
]

function infoSheet(cr, projects) {
  const codes = projects.map(p => p.code)
  const values = cr ? {
    crId: cr.id,
    title: cr.title,
    project: projects.find(p => p.id === cr.projectId)?.code ?? '',
    requestedBy: cr.requestedBy,
    date: cr.date,
    reason: cr.reason,
    impact: cr.impact,
    billable: cr.billable ? 'Yes' : 'No',
    ...(cr.details ?? {}),
  } : {}
  const rows = [
    { ht: 26, cells: [{ v: 'Change Request — Process Change Form', s: 'title' }] },
    { ht: 30, cells: [{ v: 'Fill the white cells (fields with * are required), draw the flows on the next two sheets and describe each step. Then upload this file in DX Hub › Change Requests › Upload Excel.', s: 'hint' }] },
    { cells: [] },
  ]
  const merges = ['A1:E1', 'A2:E2']
  const validations = []
  for (const field of INFO_FIELDS) {
    const r = rows.length + 1
    if (field.section) {
      rows.push({ ht: 20, cells: [{ v: field.section, s: 'section' }, { v: '', s: 'section' }, { v: '', s: 'section' }, { v: '', s: 'section' }, { v: '', s: 'section' }] })
      merges.push(`A${r}:E${r}`)
      continue
    }
    const hint = field.key === 'project' ? field.hint + codes.slice(0, 6).join(', ') + (codes.length > 6 ? ' …' : '') : field.hint
    const required = field.label.endsWith('*')
    rows.push({ ht: field.tall ? 48 : 20, cells: [{ v: field.label, s: required ? 'required' : 'label' }, { v: values[field.key] ?? '', s: 'input' }, { v: '', s: 'input' }, { v: '', s: 'input' }, { v: hint, s: 'hint' }] })
    merges.push(`B${r}:D${r}`)
    if (field.key === 'billable') validations.push({ sqref: `B${r}`, list: ['Yes', 'No'] })
    if (field.key === 'project' && codes.join(',').length < 240) validations.push({ sqref: `B${r}`, list: codes })
  }
  rows.push({ cells: [] })
  const r = rows.length + 1
  rows.push({ ht: 20, cells: [{ v: '3. Sheets in this file', s: 'section' }, { v: '', s: 'section' }, { v: '', s: 'section' }, { v: '', s: 'section' }, { v: '', s: 'section' }] })
  merges.push(`A${r}:E${r}`)
  for (const [sheet, text] of [
    ['Flow Before', 'AS-IS process today. Draw with shapes and arrows, or paste a picture of the flow.'],
    ['Flow After', 'TO-BE process after the change.'],
    ['Step Description', 'One row per step of both flows. Flow = Before or After; Change = Unchanged, Changed, New or Removed.'],
  ]) {
    const row = rows.length + 1
    rows.push({ ht: 30, cells: [{ v: sheet, s: 'label' }, { v: text, s: 'input' }, { v: '', s: 'input' }, { v: '', s: 'input' }] })
    merges.push(`B${row}:D${row}`)
  }
  return { name: 'CR Info', tabColor: '#1F3864', cols: [26, 20, 20, 20, 52], rows, merges, validations, gridLines: false }
}

function flowSheet(name, flow, noteLines, tabColor) {
  const shapes = [...(flow?.shapes ?? [])]
  const width = shapes.length ? Math.max(...shapes.map(s => s.x + s.w)) : 0
  if (noteLines) shapes.push(note(width ? width + 24 : 20, 8, 300, 96, noteLines))
  return { name, tabColor, cols: [], rows: [], gridLines: false, flow: { shapes } }
}

function stepsSheet(steps, example) {
  const rows = [
    { ht: 24, cells: [{ v: 'Step Description — Before / After', s: 'title' }] },
    { ht: 30, cells: [{ v: example ? 'Rows in yellow are an example (CR-019): overwrite or delete them. One row per step; use the same step numbers as the flow sheets.' : 'One row per step; use the same step numbers as the flow sheets.', s: 'hint' }] },
    { ht: 22, cells: STEP_COLUMNS.map(c => ({ v: c.label, s: 'header' })) },
  ]
  const style = example ? 'example' : 'input'
  for (const st of steps) {
    rows.push({
      cells: STEP_COLUMNS.map(c => {
        let v = st[c.key] ?? ''
        if (c.key === 'flow') v = st.flow === 'before' ? 'Before' : 'After'
        if (c.key === 'change') v = CHANGE_TYPES[st.change]?.label ?? ''
        return { v, s: c.key === 'step' ? 'inputBold' : style }
      }),
    })
  }
  for (let i = 0; i < 12; i++) rows.push({ cells: STEP_COLUMNS.map(() => ({ v: '', s: 'input' })) })
  return {
    name: 'Step Description',
    tabColor: '#BF9000',
    cols: STEP_COLUMNS.map(c => c.width),
    rows,
    merges: ['A1:F1', 'A2:F2'],
    freezeRows: 3,
    validations: [
      { sqref: 'A4:A300', list: ['Before', 'After'] },
      { sqref: 'I4:I300', list: Object.values(CHANGE_TYPES).map(c => c.label) },
    ],
  }
}

/** Template workbook. With a CR: pre-filled with its info, flows and steps; without: the CR-019 worked example. */
export function buildCrWorkbook({ cr = null, projects }) {
  const example = !cr
  const before = example ? CR019_BEFORE : cr.flows?.before
  const after = example ? CR019_AFTER : cr.flows?.after
  const steps = example ? CR019_STEPS : cr.steps ?? []
  return buildXlsx([
    infoSheet(cr, projects),
    flowSheet('Flow Before', before, example ? NOTE_BEFORE : before ? null : NOTE_BLANK('AS-IS (Before)'), '#C00000'),
    flowSheet('Flow After', after, example ? NOTE_AFTER : after ? null : NOTE_BLANK('TO-BE (After)'), '#00703C'),
    stepsSheet(steps, example),
  ], { title: cr ? `${cr.id} ${cr.title}` : 'DX Hub CR template' })
}

// ---------- Upload ----------
const norm = value => String(value ?? '').toLowerCase().replace(/\*/g, '').replace(/\s+/g, ' ').trim()

function cellText(value) {
  if (value === undefined || value === null) return ''
  return typeof value === 'number' ? String(value) : String(value).trim()
}

function toIsoDate(value) {
  if (typeof value === 'number' && value > 20000 && value < 80000) return serialToIso(value)
  const text = cellText(value)
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  const d = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text)
  if (d) return `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}`
  return ''
}

function readInfo(sheet) {
  const info = {}
  for (const row of sheet.rows) {
    const key = norm(row[0])
    if (!key) continue
    const field = INFO_FIELDS.find(f => f.key && (norm(f.label) === key || f.aliases?.some(a => key === a || key.startsWith(a + ' ') || key.startsWith(a + ' /'))))
    if (!field || info[field.key] !== undefined) continue
    const value = row.slice(1, 4).find(v => cellText(v) !== '')
    info[field.key] = field.key === 'date' || field.key === 'goLive' ? toIsoDate(value) : cellText(value)
  }
  return info
}

function readSteps(sheet, defaultFlow) {
  const headerIndex = sheet.rows.slice(0, 15).findIndex(row => {
    const cells = row.map(norm)
    return cells.some(c => /^(step|no\.?)$/.test(c)) && cells.some(c => /process|activity|aktivitas|proses/.test(c))
  })
  if (headerIndex < 0) return { steps: [], found: false }
  const header = sheet.rows[headerIndex].map(norm)
  const colOf = {}
  for (const col of STEP_COLUMNS) {
    const index = header.findIndex((h, i) => h && col.match.test(h) && !Object.values(colOf).includes(i))
    if (index >= 0) colOf[col.key] = index
  }
  const steps = []
  for (const row of sheet.rows.slice(headerIndex + 1)) {
    const get = key => {
      const value = colOf[key] === undefined ? '' : cellText(row[colOf[key]])
      return /^[-–—]$/.test(value) && key !== 'next' ? '' : value
    }
    if (!get('process') && !get('description')) continue
    const flowText = norm(get('flow'))
    const flow = /before|as-?is|current|lama/.test(flowText) ? 'before' : /after|to-?be|proposed|baru/.test(flowText) ? 'after' : defaultFlow
    const changeText = norm(get('change'))
    const change = Object.keys(CHANGE_TYPES).find(k => changeText === k || changeText === CHANGE_TYPES[k].label.toLowerCase()) ?? ''
    steps.push({ flow, step: get('step'), process: get('process'), system: get('system'), pic: get('pic'), description: get('description'), next: get('next'), reference: get('reference'), change, remark: get('remark') })
  }
  return { steps, found: true }
}

const isBefore = name => /before|as-?is|current|existing|sebelum/i.test(name)
const isAfter = name => /after|to-?be|proposed|sesudah|usulan/i.test(name)

/**
 * Parse an uploaded CR workbook. Returns { info, flows: { before, after }, steps, warnings, imageBytes }.
 * Accepts the DX Hub template and similar files (a sheet with a drawn flow and a step table).
 */
export function parseCrWorkbook(buffer, fileName) {
  const { sheets, warnings: readWarnings } = readXlsx(buffer)
  const warnings = [...readWarnings]
  const visible = sheets.filter(s => !s.hidden)
  const withFlow = visible.filter(s => s.flow?.shapes.length)
  let beforeSheet = withFlow.find(s => isBefore(s.name))
  let afterSheet = withFlow.find(s => isAfter(s.name) && s !== beforeSheet)
  const others = withFlow.filter(s => s !== beforeSheet && s !== afterSheet)
  if (!beforeSheet && !afterSheet && others.length === 1) {
    afterSheet = others[0]
    warnings.push(`Sheet “${afterSheet.name}” has no Before/After in its name, so it is used as the After (proposed) flow.`)
  } else if (!beforeSheet && !afterSheet && others.length >= 2) {
    ;[beforeSheet, afterSheet] = others
    warnings.push(`Sheets have no Before/After in their names: “${beforeSheet.name}” is used as Before and “${afterSheet.name}” as After.`)
  }
  const flowOf = sheet => (sheet ? { source: `${fileName} › ${sheet.name}`, shapes: sheet.flow.shapes } : null)
  const flows = { before: flowOf(beforeSheet), after: flowOf(afterSheet) }
  for (const [state, sheet] of [['Before', beforeSheet], ['After', afterSheet]]) {
    if (!sheet) {
      const named = visible.find(s => (state === 'Before' ? isBefore(s.name) : isAfter(s.name)) && !/step|descr/i.test(s.name))
      warnings.push(named ? `Sheet “${named.name}” has no shapes or pictures yet, so there is no ${state} flow.` : `No ${state} flow found.`)
    }
  }

  const infoSheetFound = visible.find(s => /info|request|form|cover/i.test(s.name)) ?? visible.find(s => s.rows.some(r => /change title/i.test(String(r[0] ?? ''))))
  const info = infoSheetFound ? readInfo(infoSheetFound) : {}
  if (!infoSheetFound) warnings.push('No “CR Info” sheet found: fill in the CR details before saving.')

  const defaultFlow = flows.after && !flows.before ? 'after' : flows.before && !flows.after ? 'before' : 'after'
  let steps = []
  const stepSheets = visible.filter(s => /step|descr|langkah/i.test(s.name))
  for (const sheet of stepSheets.length ? stepSheets : visible) {
    const result = readSteps(sheet, isBefore(sheet.name) ? 'before' : isAfter(sheet.name) ? 'after' : defaultFlow)
    if (result.found) steps = [...steps, ...result.steps]
  }
  if (!steps.length) warnings.push('No step description table found (header row with Step and Process).')

  const imageBytes = (beforeSheet?.flow.imageBytes ?? 0) + (afterSheet?.flow.imageBytes ?? 0)
  if (imageBytes > 1_500_000) warnings.push(`Pictures in the flows are large (${(imageBytes / 1_000_000).toFixed(1)} MB). In this prototype they may not be kept after a page reload.`)
  return { fileName, info, flows, steps, warnings }
}
