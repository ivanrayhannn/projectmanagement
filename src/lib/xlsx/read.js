// Minimal .xlsx reader for the browser: cell text per sheet plus the shapes, arrows and pictures
// drawn on each sheet, converted to the flow model (src/lib/flow/shapes.js).
import { unzipSync, strFromU8 } from 'fflate'

const EMU = 9525
const px = value => Number(value || 0) / EMU

// Office default theme colours, used when a shape refers to a scheme colour.
const SCHEME = {
  dk1: '000000', lt1: 'FFFFFF', dk2: '44546A', lt2: 'E7E6E6', tx1: '000000', bg1: 'FFFFFF', tx2: '44546A', bg2: 'E7E6E6',
  accent1: '4472C4', accent2: 'ED7D31', accent3: 'A5A5A5', accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47',
  hlink: '0563C1', folHlink: '954F72',
}

const PRESET_COLORS = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '00FF00', blue: '0000FF', yellow: 'FFFF00', gray: '808080', grey: '808080' }

// ---- small DOM helpers (namespace-agnostic) ----
const kids = (el, name) => (el ? [...el.children].filter(c => c.localName === name) : [])
const kid = (el, name) => kids(el, name)[0] ?? null
const path = (el, ...names) => names.reduce((node, name) => kid(node, name), el)
const num = (el, attr, fallback = 0) => (el && el.hasAttribute(attr) ? Number(el.getAttribute(attr)) : fallback)

function parseXml(text) {
  return new DOMParser().parseFromString(text, 'application/xml').documentElement
}

function resolvePath(base, target) {
  if (target.startsWith('/')) return target.slice(1)
  const parts = base.split('/').slice(0, -1)
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.') parts.push(seg)
  }
  return parts.join('/')
}

function relsFor(files, partPath) {
  const dir = partPath.split('/').slice(0, -1).join('/')
  const name = partPath.split('/').pop()
  const relsPath = `${dir}/_rels/${name}.rels`
  const text = files[relsPath]
  if (!text) return {}
  const root = parseXml(strFromU8(text))
  return Object.fromEntries(kids(root, 'Relationship').map(r => [r.getAttribute('Id'), resolvePath(partPath, r.getAttribute('Target'))]))
}

// ---- cells ----
function sharedStrings(files) {
  const text = files['xl/sharedStrings.xml']
  if (!text) return []
  const root = parseXml(strFromU8(text))
  return kids(root, 'si').map(si => [...si.getElementsByTagNameNS('*', 't')].filter(t => t.parentElement?.localName !== 'rPh').map(t => t.textContent).join(''))
}

function cellValue(c, strings) {
  const type = c.getAttribute('t')
  if (type === 'inlineStr') return [...c.getElementsByTagNameNS('*', 't')].map(t => t.textContent).join('')
  const v = kid(c, 'v')?.textContent ?? ''
  if (type === 's') return strings[Number(v)] ?? ''
  if (type === 'b') return v === '1' ? 'TRUE' : 'FALSE'
  if (type === 'str' || type === 'e') return v
  if (v === '') return ''
  const n = Number(v)
  return Number.isFinite(n) ? n : v
}

function refToIndex(ref) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)
  if (!m) return null
  let col = 0
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64)
  return { row: Number(m[2]) - 1, col: col - 1 }
}

// Column widths in px (Excel's default column is 8.43 characters ≈ 64 px) and row heights in px.
function sheetGeometry(root) {
  const fmt = kid(root, 'sheetFormatPr')
  const defaultWidth = fmt?.hasAttribute('defaultColWidth') ? Number(fmt.getAttribute('defaultColWidth')) : 8.43
  const defaultRowPt = fmt?.hasAttribute('defaultRowHeight') ? Number(fmt.getAttribute('defaultRowHeight')) : 15
  const widthPx = w => Math.trunc(((256 * w + Math.trunc(128 / 7)) / 256) * 7)
  const colW = {}
  for (const col of kids(kid(root, 'cols'), 'col')) {
    const w = widthPx(Number(col.getAttribute('width')))
    for (let i = num(col, 'min'); i <= num(col, 'max'); i++) colW[i - 1] = col.getAttribute('hidden') === '1' ? 0 : w
  }
  const rowH = {}
  for (const row of kids(kid(root, 'sheetData'), 'row')) {
    if (row.hasAttribute('ht')) rowH[num(row, 'r') - 1] = (Number(row.getAttribute('ht')) * 96) / 72
  }
  const dcw = widthPx(defaultWidth)
  const drh = (defaultRowPt * 96) / 72
  const colX = col => {
    let x = 0
    for (let i = 0; i < col; i++) x += colW[i] ?? dcw
    return x
  }
  const rowY = row => {
    let y = 0
    for (let i = 0; i < row; i++) y += rowH[i] ?? drh
    return y
  }
  return { colX, rowY }
}

// ---- drawings ----
function color(el, fallback = null) {
  if (!el) return fallback
  const srgb = kid(el, 'srgbClr')
  const scheme = kid(el, 'schemeClr')
  const sys = kid(el, 'sysClr')
  const preset = kid(el, 'prstClr')
  let hex = null
  let mods = null
  if (srgb) { hex = srgb.getAttribute('val'); mods = srgb }
  else if (scheme) { hex = SCHEME[scheme.getAttribute('val')] ?? '000000'; mods = scheme }
  else if (sys) { hex = sys.getAttribute('lastClr') ?? (sys.getAttribute('val') === 'window' ? 'FFFFFF' : '000000'); mods = sys }
  else if (preset) { hex = PRESET_COLORS[preset.getAttribute('val')] ?? '000000'; mods = preset }
  if (!hex) return fallback
  return applyMods('#' + hex.toUpperCase(), mods)
}

// lumMod / lumOff / shade / tint, approximated in RGB.
function applyMods(hex, el) {
  if (!el || !el.children.length) return hex
  let [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
  for (const m of el.children) {
    const v = Number(m.getAttribute('val')) / 100000
    if (m.localName === 'lumMod' || m.localName === 'shade') [r, g, b] = [r * v, g * v, b * v]
    if (m.localName === 'lumOff') [r, g, b] = [r + 255 * v, g + 255 * v, b + 255 * v]
    if (m.localName === 'tint') [r, g, b] = [r + (255 - r) * (1 - v), g + (255 - g) * (1 - v), b + (255 - b) * (1 - v)]
  }
  return '#' + [r, g, b].map(c => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('').toUpperCase()
}

function fillOf(spPr, styleRef) {
  if (kid(spPr, 'noFill')) return null
  const solid = kid(spPr, 'solidFill')
  if (solid) return color(solid)
  const grad = kid(spPr, 'gradFill')
  if (grad) return color(path(grad, 'gsLst', 'gs'))
  if (styleRef && num(styleRef, 'idx') > 0) return color(styleRef)
  return null
}

function lineOf(spPr, styleRef) {
  const ln = kid(spPr, 'ln')
  let stroke = null
  if (ln && kid(ln, 'noFill')) stroke = null
  else if (ln && kid(ln, 'solidFill')) stroke = color(kid(ln, 'solidFill'))
  else if (styleRef && num(styleRef, 'idx') > 0) stroke = applyMods(color(styleRef) ?? '#000000', null)
  const end = name => {
    const e = kid(ln, name)
    return Boolean(e && e.getAttribute('type') && e.getAttribute('type') !== 'none')
  }
  return {
    stroke,
    strokeW: ln?.hasAttribute('w') ? Math.max(0.75, px(ln.getAttribute('w'))) : 1,
    dash: kid(ln, 'prstDash')?.getAttribute('val') ?? null,
    head: end('headEnd'),
    tail: end('tailEnd'),
  }
}

function textOf(txBody, fontColor) {
  if (!txBody) return null
  const body = kid(txBody, 'bodyPr')
  const inset = [
    px(body?.getAttribute('lIns') ?? 91440),
    px(body?.getAttribute('tIns') ?? 45720),
    px(body?.getAttribute('rIns') ?? 91440),
    px(body?.getAttribute('bIns') ?? 45720),
  ]
  const lstDef = path(txBody, 'lstStyle', 'lvl1pPr', 'defRPr')
  const paras = []
  for (const p of kids(txBody, 'p')) {
    const align = kid(p, 'pPr')?.getAttribute('algn') ?? 'l'
    const runs = []
    const endSize = num(kid(p, 'endParaRPr'), 'sz', 0)
    const pushRun = (rPr, text) => {
      const sz = num(rPr, 'sz', 0) || num(lstDef, 'sz', 0) || endSize || 1100
      runs.push({
        text,
        size: sz / 100,
        bold: rPr?.getAttribute('b') === '1',
        italic: rPr?.getAttribute('i') === '1',
        color: color(kid(rPr, 'solidFill')) ?? fontColor ?? '#000000',
      })
    }
    for (const node of p.children) {
      if (node.localName === 'r' || node.localName === 'fld') pushRun(kid(node, 'rPr'), kid(node, 't')?.textContent ?? '')
      if (node.localName === 'br') {
        paras.push({ align, runs: [...runs] })
        runs.length = 0
      }
    }
    if (runs.length === 0) runs.push({ text: '', size: (endSize || 1100) / 100, bold: false, italic: false, color: fontColor ?? '#000000' })
    paras.push({ align, runs })
  }
  if (!paras.some(p => p.runs.some(r => r.text.trim()))) return null
  return { anchor: body?.getAttribute('anchor') ?? 't', inset, wrap: body?.getAttribute('wrap') !== 'none', paras }
}

function geometryOf(spPr) {
  const prst = kid(spPr, 'prstGeom')
  if (prst) {
    const adj = {}
    for (const gd of kids(kid(prst, 'avLst'), 'gd')) {
      const m = /val\s+(-?\d+)/.exec(gd.getAttribute('fmla') ?? '')
      if (m) adj[gd.getAttribute('name')] = Number(m[1])
    }
    return { geom: prst.getAttribute('prst'), adj }
  }
  const cust = kid(spPr, 'custGeom')
  if (!cust) return { geom: 'rect' }
  const paths = kids(kid(cust, 'pathLst'), 'path').map(p => {
    const cmds = []
    const pt = el => [px(el.getAttribute('x')), px(el.getAttribute('y'))]
    for (const c of p.children) {
      const pts = kids(c, 'pt').map(pt)
      if (c.localName === 'moveTo') cmds.push(['M', ...pts[0]])
      else if (c.localName === 'lnTo') cmds.push(['L', ...pts[0]])
      else if (c.localName === 'cubicBezTo') cmds.push(['C', ...pts[0], ...pts[1], ...pts[2]])
      else if (c.localName === 'quadBezTo') cmds.push(['C', ...pts[0], ...pts[0], ...pts[1]])
      else if (c.localName === 'close') cmds.push(['Z'])
    }
    return { w: px(p.getAttribute('w')), h: px(p.getAttribute('h')), cmds, noFill: p.getAttribute('fill') === 'none' }
  })
  return { geom: 'custom', path: paths }
}

// Affine transform from the drawing's EMU space to px: px = (emu * s) + t.
const IDENTITY = { sx: 1 / EMU, sy: 1 / EMU, tx: 0, ty: 0 }

function xfrmOf(spPr) {
  const xfrm = kid(spPr, 'xfrm')
  if (!xfrm) return null
  const off = kid(xfrm, 'off')
  const ext = kid(xfrm, 'ext')
  return {
    x: num(off, 'x'), y: num(off, 'y'), w: num(ext, 'cx'), h: num(ext, 'cy'),
    rot: num(xfrm, 'rot') / 60000,
    flipH: xfrm.getAttribute('flipH') === '1',
    flipV: xfrm.getAttribute('flipV') === '1',
    chOff: kid(xfrm, 'chOff'), chExt: kid(xfrm, 'chExt'),
  }
}

function place(xf, T) {
  return { x: xf.x * T.sx + T.tx, y: xf.y * T.sy + T.ty, w: xf.w * T.sx, h: xf.h * T.sy }
}

function readElement(el, T, ctx, out) {
  const name = el.localName
  if (name === 'grpSp') {
    const xf = xfrmOf(kid(el, 'grpSpPr'))
    let inner = T
    if (xf && xf.chExt && num(xf.chExt, 'cx') && num(xf.chExt, 'cy')) {
      const sx = (xf.w / num(xf.chExt, 'cx')) * T.sx
      const sy = (xf.h / num(xf.chExt, 'cy')) * T.sy
      inner = { sx, sy, tx: (xf.x - num(xf.chOff, 'x') * (xf.w / num(xf.chExt, 'cx'))) * T.sx + T.tx, ty: (xf.y - num(xf.chOff, 'y') * (xf.h / num(xf.chExt, 'cy'))) * T.sy + T.ty }
    }
    for (const child of el.children) readElement(child, inner, ctx, out)
    return
  }
  if (name === 'sp' || name === 'cxnSp') {
    const nv = kid(el, name === 'sp' ? 'nvSpPr' : 'nvCxnSpPr')
    const cNvPr = kid(nv, 'cNvPr')
    const shapeName = cNvPr?.getAttribute('name') ?? ''
    if (/^DXHub Note/i.test(shapeName) || cNvPr?.getAttribute('hidden') === '1') {
      ctx.notesSkipped += 1
      return
    }
    const spPr = kid(el, 'spPr')
    const xf = xfrmOf(spPr)
    if (!xf) return
    const style = kid(el, 'style')
    const box = place(xf, T)
    const fontColor = color(kid(style, 'fontRef'))
    const shape = {
      t: 'sp',
      name: shapeName,
      ...box,
      rot: xf.rot || 0,
      flipH: xf.flipH,
      flipV: xf.flipV,
      ...geometryOf(spPr),
      fill: name === 'cxnSp' ? null : fillOf(spPr, kid(style, 'fillRef')),
      ...lineOf(spPr, kid(style, 'lnRef')),
      text: name === 'sp' ? textOf(kid(el, 'txBody'), fontColor) : null,
    }
    if (shape.geom === 'custom' && shape.path.every(p => p.noFill)) shape.fill = null
    out.push(shape)
    return
  }
  if (name === 'pic') {
    const cNvPr = path(el, 'nvPicPr', 'cNvPr')
    const xf = xfrmOf(kid(el, 'spPr'))
    const embed = path(el, 'blipFill', 'blip')?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')
    const target = embed ? ctx.rels[embed] : null
    const bytes = target ? ctx.files[target] : null
    if (!xf || !bytes) return
    const ext = target.split('.').pop().toLowerCase()
    const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml' }[ext]
    if (!mime) {
      ctx.warnings.add(`A picture in .${ext} format cannot be shown; save it as PNG or JPG.`)
      return
    }
    ctx.imageBytes += bytes.length
    out.push({ t: 'pic', name: cNvPr?.getAttribute('name') ?? 'Picture', ...place(xf, T), src: `data:${mime};base64,${toBase64(bytes)}` })
    return
  }
  if (name === 'graphicFrame') ctx.warnings.add('Charts and SmartArt are not shown; draw the flow with shapes or paste it as a picture.')
}

function toBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}

function readDrawing(files, drawingPath, geometry, warnings) {
  const root = parseXml(strFromU8(files[drawingPath]))
  const ctx = { files, rels: relsFor(files, drawingPath), warnings, notesSkipped: 0, imageBytes: 0 }
  const shapes = []
  for (const anchor of root.children) {
    const content = [...anchor.children].filter(c => ['sp', 'cxnSp', 'pic', 'grpSp', 'graphicFrame'].includes(c.localName))
    if (!content.length) continue
    // Anchor box in px. Cell anchors are converted with the sheet's column widths and row heights.
    let box = null
    if (anchor.localName === 'absoluteAnchor') {
      const pos = kid(anchor, 'pos')
      const ext = kid(anchor, 'ext')
      box = { x: px(pos.getAttribute('x')), y: px(pos.getAttribute('y')), w: px(ext.getAttribute('cx')), h: px(ext.getAttribute('cy')) }
    } else {
      const at = el => ({
        x: geometry.colX(Number(kid(el, 'col').textContent)) + px(kid(el, 'colOff').textContent),
        y: geometry.rowY(Number(kid(el, 'row').textContent)) + px(kid(el, 'rowOff').textContent),
      })
      const from = at(kid(anchor, 'from'))
      if (anchor.localName === 'twoCellAnchor') {
        const to = at(kid(anchor, 'to'))
        box = { x: from.x, y: from.y, w: to.x - from.x, h: to.y - from.y }
      } else {
        const ext = kid(anchor, 'ext')
        box = { x: from.x, y: from.y, w: px(ext.getAttribute('cx')), h: px(ext.getAttribute('cy')) }
      }
    }
    for (const el of content) {
      // Map the element's own xfrm onto the anchor box (they agree in files Excel writes).
      const spPr = kid(el, 'spPr') ?? kid(el, 'grpSpPr')
      const xf = xfrmOf(spPr)
      let T = IDENTITY
      if (xf && xf.w > 0 && xf.h > 0 && box.w > 0 && box.h > 0) {
        const sx = box.w / xf.w
        const sy = box.h / xf.h
        T = { sx, sy, tx: box.x - xf.x * sx, ty: box.y - xf.y * sy }
      } else if (xf) {
        T = { sx: 1 / EMU, sy: 1 / EMU, tx: box.x - xf.x / EMU, ty: box.y - xf.y / EMU }
      }
      readElement(el, T, ctx, shapes)
    }
  }
  return { shapes, notesSkipped: ctx.notesSkipped, imageBytes: ctx.imageBytes }
}

/**
 * Read an .xlsx file (ArrayBuffer). Returns { sheets: [{ name, rows: string|number[][], flow: { shapes } | null }], warnings }.
 * Throws a readable Error for files that are not .xlsx.
 */
export function readXlsx(buffer) {
  let files
  try {
    files = unzipSync(new Uint8Array(buffer))
  } catch {
    throw new Error('This file is not an Excel workbook (.xlsx). Old .xls files must be saved as .xlsx first.')
  }
  if (!files['xl/workbook.xml']) throw new Error('This file is not an Excel workbook (.xlsx).')
  const warnings = new Set()
  const strings = sharedStrings(files)
  const workbook = parseXml(strFromU8(files['xl/workbook.xml']))
  const wbRels = relsFor(files, 'xl/workbook.xml')
  const sheets = kids(kid(workbook, 'sheets'), 'sheet').map(sheet => {
    const rid = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
    const sheetPath = wbRels[rid]
    const name = sheet.getAttribute('name')
    if (!sheetPath || !files[sheetPath]) return { name, rows: [], flow: null }
    const root = parseXml(strFromU8(files[sheetPath]))
    const rows = []
    for (const row of kids(kid(root, 'sheetData'), 'row')) {
      for (const c of kids(row, 'c')) {
        const at = refToIndex(c.getAttribute('r') ?? '')
        if (!at) continue
        const value = cellValue(c, strings)
        if (value === '') continue
        rows[at.row] ??= []
        rows[at.row][at.col] = value
      }
    }
    let flow = null
    const drawingRef = kid(root, 'drawing')
    if (drawingRef) {
      const rels = relsFor(files, sheetPath)
      const target = rels[drawingRef.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')]
      if (target && files[target]) flow = readDrawing(files, target, sheetGeometry(root), warnings)
    }
    return { name, rows: Array.from(rows, r => r ?? []), flow, hidden: sheet.getAttribute('state') === 'hidden' }
  })
  return { sheets, warnings: [...warnings] }
}

/** Excel date serial → ISO date (1900 date system). */
export function serialToIso(serial) {
  const ms = Math.round((Number(serial) - 25569) * 86400000)
  return new Date(ms).toISOString().slice(0, 10)
}
