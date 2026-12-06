// Flow diagram model shared by the Excel template writer, the Excel reader and the SVG renderer.
// Units are screen pixels at 96 dpi (1 px = 9525 EMU in Excel); font sizes are points.
//
// Shape:   { t: 'sp', name, geom, x, y, w, h, rot?, flipH?, flipV?, fill, stroke, strokeW, dash?,
//            head?, tail?, path?: [{ w, h, cmds: [['M',x,y] | ['L',x,y] | ['C',x1,y1,x2,y2,x,y] | ['Z']] }],
//            text?: { anchor: 't'|'ctr'|'b', inset: [l,t,r,b], wrap, paras: [{ align: 'l'|'ctr'|'r', runs: [{ text, size, bold, italic, color }] }] } }
// Picture: { t: 'pic', name, x, y, w, h, src }   (src is a data: URL)
// Flow:    { shapes: [...], source }

export const FLOW_COLORS = {
  navy: '#1F3864',
  text: '#262626',
  muted: '#595959',
  line: '#404040',
  laneBorder: '#7F7F7F',
  process: '#FFFFFF',
  screen: '#DEEBF7',
  master: '#E2EFDA',
  decision: '#FFF2CC',
  data: '#E7E6E6',
  step: '#C00000',
  masterStep: '#375623',
  yes: '#00703C',
  no: '#C00000',
  reference: '#2F5597',
  note: '#FFF8D6',
}

const run = (text, opts = {}) => ({ text, size: opts.size ?? 9.5, bold: Boolean(opts.bold), italic: Boolean(opts.italic), color: opts.color ?? FLOW_COLORS.text })
const para = (runs, align = 'ctr') => ({ align, runs: Array.isArray(runs) ? runs : [runs] })

function text(paras, anchor = 'ctr', inset = [5, 5, 5, 5]) {
  return { anchor, inset, wrap: true, paras }
}

function shape(geom, x, y, w, h, opts = {}) {
  return {
    t: 'sp',
    name: opts.name ?? 'Shape',
    geom,
    x, y, w, h,
    fill: opts.fill === undefined ? FLOW_COLORS.process : opts.fill,
    stroke: opts.stroke === undefined ? FLOW_COLORS.muted : opts.stroke,
    strokeW: opts.strokeW ?? 1.5,
    dash: opts.dash ?? null,
    text: opts.text ?? null,
  }
}

/** Swimlane: white body with a navy header band on the left (horizontal lanes). */
export function lane(x, y, w, h, title, headerW = 120) {
  return [
    shape('rect', x, y, w, h, { name: 'Lane', stroke: FLOW_COLORS.laneBorder, strokeW: 1.5 }),
    shape('rect', x, y, headerW, h, {
      name: 'Lane header',
      fill: FLOW_COLORS.navy,
      stroke: FLOW_COLORS.navy,
      text: text([para(run(title, { bold: true, size: 10.5, color: '#FFFFFF' }))], 'ctr', [8, 6, 8, 6]),
    }),
  ]
}

/** Process box: bold title plus an optional "by …" line. kind: process | screen | master. */
export function box(x, y, w, h, title, by, kind = 'process') {
  const fill = { process: FLOW_COLORS.process, screen: FLOW_COLORS.screen, master: FLOW_COLORS.master }[kind]
  const paras = [para(run(title, { bold: true }))]
  if (by) paras.push(para(run(by, { size: 8, italic: true, color: FLOW_COLORS.muted })))
  return shape('rect', x, y, w, h, { name: 'Process', fill, text: text(paras) })
}

export function decision(x, y, w, h, label) {
  return shape('flowChartDecision', x, y, w, h, {
    name: 'Decision',
    fill: FLOW_COLORS.decision,
    stroke: '#BF9000',
    text: text(label.split('\n').map(line => para(run(line, { bold: true, size: 9 }))), 'ctr', [2, 2, 2, 2]),
  })
}

export function data(x, y, w, h, label) {
  return shape('flowChartMagneticDisk', x, y, w, h, {
    name: 'Data',
    fill: FLOW_COLORS.data,
    text: text([para(run(label, { bold: true, size: 9 }))]),
  })
}

export function terminator(x, y, w, h, label) {
  return shape('flowChartTerminator', x, y, w, h, {
    name: 'Terminator',
    fill: '#F2F2F2',
    text: text([para(run(label, { bold: true, size: 9 }))]),
  })
}

/** Numbered step marker (red circle; green for master steps such as M1). */
export function step(x, y, label, master = false) {
  return shape('ellipse', x, y, 26, 26, {
    name: 'Step',
    fill: master ? FLOW_COLORS.masterStep : FLOW_COLORS.step,
    stroke: '#FFFFFF',
    strokeW: 1.5,
    text: text([para(run(String(label), { bold: true, size: 9, color: '#FFFFFF' }))], 'ctr', [0, 0, 0, 0]),
  })
}

/** Free text (no fill, no border). tone: yes | no | reference | muted | title. */
export function label(x, y, w, h, value, tone = 'muted', align = 'l') {
  const color = { yes: FLOW_COLORS.yes, no: FLOW_COLORS.no, reference: FLOW_COLORS.reference, muted: FLOW_COLORS.muted, title: FLOW_COLORS.navy }[tone]
  const size = tone === 'title' ? 13 : 8.5
  return shape('rect', x, y, w, h, {
    name: 'TextBox',
    fill: null,
    stroke: null,
    text: text(value.split('\n').map(line => para(run(line, { bold: tone !== 'muted', size, color }), align)), 't', [2, 2, 2, 2]),
  })
}

/** Instruction box. Named "DXHub Note" so the importer leaves it out of the flow. */
export function note(x, y, w, h, lines) {
  return {
    ...shape('rect', x, y, w, h, {
      name: 'DXHub Note',
      fill: FLOW_COLORS.note,
      stroke: '#BF9000',
      strokeW: 1,
      dash: 'dash',
      text: text(lines.map((line, i) => para(run(line, { bold: i === 0, size: 9, color: '#7F6000' }), 'l')), 't', [8, 6, 8, 6]),
    }),
  }
}

/** Arrow through the given points (absolute px). Drawn as a polyline with an arrowhead at the end. */
export function arrow(points, opts = {}) {
  const xs = points.map(p => p[0])
  const ys = points.map(p => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  const w = Math.max(1, Math.max(...xs) - x)
  const h = Math.max(1, Math.max(...ys) - y)
  const cmds = points.map((p, i) => [i === 0 ? 'M' : 'L', p[0] - x, p[1] - y])
  return {
    t: 'sp',
    name: 'Arrow',
    geom: 'custom',
    x, y, w, h,
    fill: null,
    stroke: opts.color ?? FLOW_COLORS.line,
    strokeW: opts.strokeW ?? 1.5,
    dash: opts.dash ?? null,
    tail: opts.tail ?? true,
    head: opts.head ?? false,
    path: [{ w, h, cmds }],
    text: null,
  }
}

/** Legend row under a flow. */
export function legend(x, y) {
  const items = [
    ['rect', FLOW_COLORS.process, 'Process'],
    ['rect', FLOW_COLORS.screen, 'System screen'],
    ['rect', FLOW_COLORS.master, 'Master'],
    ['flowChartDecision', FLOW_COLORS.decision, 'Decision'],
    ['flowChartMagneticDisk', FLOW_COLORS.data, 'Data'],
    ['ellipse', FLOW_COLORS.step, 'Step no.'],
  ]
  const out = [label(x, y, 60, 20, 'Legend:', 'muted')]
  items.forEach(([geom, fill, name], i) => {
    const ix = x + 64 + i * 118
    out.push(shape(geom, ix, y + 2, geom === 'ellipse' ? 16 : 30, 16, { name: 'Legend', fill, stroke: geom === 'ellipse' ? fill : FLOW_COLORS.muted, strokeW: 1 }))
    out.push(label(ix + 36, y, 80, 20, name, 'muted'))
  })
  return out
}

/** Bounding box of a flow, in px. */
export function flowBounds(shapes) {
  if (!shapes.length) return { x: 0, y: 0, w: 0, h: 0 }
  const x0 = Math.min(...shapes.map(s => s.x))
  const y0 = Math.min(...shapes.map(s => s.y))
  const x1 = Math.max(...shapes.map(s => s.x + s.w))
  const y1 = Math.max(...shapes.map(s => s.y + s.h))
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
