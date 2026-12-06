import { useId } from 'react'
import { flowBounds } from '../../lib/flow/shapes.js'

// Renders a flow (shapes, arrows, pictures from the Excel template or an uploaded workbook) as SVG.
// Covers the shapes used in process flows; anything unknown falls back to a rectangle.

const PT = 96 / 72

function presetPath(geom, x, y, w, h, adj = {}) {
  const r = x + w
  const b = y + h
  const cx = x + w / 2
  const cy = y + h / 2
  const ss = Math.min(w, h)
  switch (geom) {
    case 'line':
    case 'straightConnector1':
      return { d: `M${x},${y} L${r},${b}`, open: true }
    case 'bentConnector2':
      return { d: `M${x},${y} L${r},${y} L${r},${b}`, open: true }
    case 'bentConnector3':
    case 'bentConnector4':
    case 'bentConnector5': {
      const a = x + (w * (adj.adj1 ?? 50000)) / 100000
      return { d: `M${x},${y} L${a},${y} L${a},${b} L${r},${b}`, open: true }
    }
    case 'curvedConnector2':
    case 'curvedConnector3':
    case 'curvedConnector4':
    case 'curvedConnector5':
      return { d: `M${x},${y} C${cx},${y} ${cx},${b} ${r},${b}`, open: true }
    case 'ellipse':
    case 'flowChartConnector':
      return { d: `M${x},${cy} A${w / 2},${h / 2} 0 1 0 ${r},${cy} A${w / 2},${h / 2} 0 1 0 ${x},${cy} Z` }
    case 'diamond':
    case 'flowChartDecision':
      return { d: `M${cx},${y} L${r},${cy} L${cx},${b} L${x},${cy} Z` }
    case 'roundRect':
    case 'flowChartAlternateProcess': {
      const rr = (ss * (adj.adj ?? 16667)) / 100000
      return { d: `M${x + rr},${y} H${r - rr} Q${r},${y} ${r},${y + rr} V${b - rr} Q${r},${b} ${r - rr},${b} H${x + rr} Q${x},${b} ${x},${b - rr} V${y + rr} Q${x},${y} ${x + rr},${y} Z` }
    }
    case 'flowChartTerminator': {
      const rr = Math.min(h / 2, w / 2)
      return { d: `M${x + rr},${y} H${r - rr} A${rr},${h / 2} 0 0 1 ${r - rr},${b} H${x + rr} A${rr},${h / 2} 0 0 1 ${x + rr},${y} Z` }
    }
    case 'parallelogram':
    case 'flowChartInputOutput': {
      const o = geom === 'parallelogram' ? (ss * (adj.adj ?? 25000)) / 100000 : w / 5
      return { d: `M${x + o},${y} L${r},${y} L${r - o},${b} L${x},${b} Z` }
    }
    case 'hexagon':
    case 'flowChartPreparation': {
      const o = geom === 'hexagon' ? (ss * (adj.adj ?? 25000)) / 100000 : w / 5
      return { d: `M${x + o},${y} L${r - o},${y} L${r},${cy} L${r - o},${b} L${x + o},${b} L${x},${cy} Z` }
    }
    case 'triangle':
    case 'flowChartExtract':
      return { d: `M${cx},${y} L${r},${b} L${x},${b} Z` }
    case 'flowChartMerge':
      return { d: `M${x},${y} L${r},${y} L${cx},${b} Z` }
    case 'flowChartDocument':
    case 'flowChartMultidocument': {
      const wave = h * 0.1
      return { d: `M${x},${y} H${r} V${b - wave} C${x + w * 0.75},${b - wave * 3} ${x + w * 0.5},${b + wave} ${x},${b - wave} Z` }
    }
    case 'flowChartManualInput':
      return { d: `M${x},${y + h / 5} L${r},${y} L${r},${b} L${x},${b} Z` }
    case 'flowChartManualOperation':
      return { d: `M${x},${y} L${r},${y} L${r - w / 5},${b} L${x + w / 5},${b} Z` }
    case 'flowChartDelay':
      return { d: `M${x},${y} H${cx} A${w / 2},${h / 2} 0 0 1 ${cx},${b} H${x} Z` }
    case 'flowChartOffpageConnector':
      return { d: `M${x},${y} H${r} V${y + h * 0.8} L${cx},${b} L${x},${y + h * 0.8} Z` }
    case 'homePlate': {
      const o = (ss * (adj.adj ?? 50000)) / 100000
      return { d: `M${x},${y} H${r - o} L${r},${cy} L${r - o},${b} H${x} Z` }
    }
    case 'chevron': {
      const o = (ss * (adj.adj ?? 50000)) / 100000
      return { d: `M${x},${y} H${r - o} L${r},${cy} L${r - o},${b} H${x} L${x + o},${cy} Z` }
    }
    case 'rightArrow': {
      const head = Math.min(w, (ss * (adj.adj2 ?? 50000)) / 100000)
      const t = (h * (100000 - (adj.adj1 ?? 50000))) / 200000
      return { d: `M${x},${y + t} H${r - head} V${y} L${r},${cy} L${r - head},${b} V${b - t} H${x} Z` }
    }
    case 'leftArrow': {
      const head = Math.min(w, (ss * (adj.adj2 ?? 50000)) / 100000)
      const t = (h * (100000 - (adj.adj1 ?? 50000))) / 200000
      return { d: `M${r},${y + t} H${x + head} V${y} L${x},${cy} L${x + head},${b} V${b - t} H${r} Z` }
    }
    case 'downArrow': {
      const head = Math.min(h, (ss * (adj.adj2 ?? 50000)) / 100000)
      const t = (w * (100000 - (adj.adj1 ?? 50000))) / 200000
      return { d: `M${x + t},${y} H${r - t} V${b - head} H${r} L${cx},${b} L${x},${b - head} H${x + t} Z` }
    }
    case 'upArrow': {
      const head = Math.min(h, (ss * (adj.adj2 ?? 50000)) / 100000)
      const t = (w * (100000 - (adj.adj1 ?? 50000))) / 200000
      return { d: `M${x + t},${b} H${r - t} V${y + head} H${r} L${cx},${y} L${x},${y + head} H${x + t} Z` }
    }
    default:
      return { d: `M${x},${y} H${r} V${b} H${x} Z` }
  }
}

// Extra outline details drawn on top of the body (cylinder lid, predefined-process bars).
function presetDetail(geom, x, y, w, h, adj = {}) {
  if (geom === 'flowChartMagneticDisk' || geom === 'can') {
    const ry = geom === 'can' ? (Math.min(w, h) * (adj.adj ?? 25000)) / 200000 : h / 6
    return { body: `M${x},${y + ry} A${w / 2},${ry} 0 0 1 ${x + w},${y + ry} V${y + h - ry} A${w / 2},${ry} 0 0 1 ${x},${y + h - ry} Z`, detail: `M${x},${y + ry} A${w / 2},${ry} 0 0 0 ${x + w},${y + ry}` }
  }
  if (geom === 'flowChartPredefinedProcess') {
    return { detail: `M${x + w / 8},${y} V${y + h} M${x + (w * 7) / 8},${y} V${y + h}` }
  }
  return null
}

// Area inside a shape where text goes (approximates Office's text rectangles).
function textRect(shape) {
  const { geom, x, y, w, h } = shape
  if (geom === 'flowChartDecision' || geom === 'diamond') return { x: x + w / 4, y: y + h / 4, w: w / 2, h: h / 2 }
  if (geom === 'ellipse' || geom === 'flowChartConnector') return { x: x + w * 0.146, y: y + h * 0.146, w: w * 0.708, h: h * 0.708 }
  if (geom === 'flowChartMagneticDisk' || geom === 'can') return { x, y: y + h / 3, w, h: h / 2 }
  return { x, y, w, h }
}

function customPath(shape) {
  return shape.path.map(p => {
    const sx = p.w ? shape.w / p.w : 1
    const sy = p.h ? shape.h / p.h : 1
    const X = v => shape.x + v * sx
    const Y = v => shape.y + v * sy
    return p.cmds.map(([op, ...v]) => {
      if (op === 'M' || op === 'L') return `${op}${X(v[0])},${Y(v[1])}`
      if (op === 'C') return `C${X(v[0])},${Y(v[1])} ${X(v[2])},${Y(v[3])} ${X(v[4])},${Y(v[5])}`
      return 'Z'
    }).join(' ')
  }).join(' ')
}

const DASH = { dash: '6 4', lgDash: '10 5', sysDash: '4 2', sysDot: '1.5 2', dot: '1.5 3', dashDot: '6 3 1.5 3', lgDashDot: '10 4 2 4', sysDashDot: '4 2 1.5 2' }

// Greedy word wrap with an average glyph width; good enough for flow labels.
function layoutText(text, rect) {
  const [l, t, r, b] = text.inset ?? [4, 4, 4, 4]
  const maxW = Math.max(10, rect.w - l - r)
  const lines = []
  for (const para of text.paras) {
    const tokens = []
    for (const run of para.runs) {
      for (const part of run.text.split(/(\s+)/)) if (part) tokens.push({ ...run, text: part })
    }
    let line = { align: para.align, tokens: [], width: 0, size: para.runs[0]?.size ?? 10 }
    const charW = tok => tok.size * PT * (tok.bold ? 0.58 : 0.53)
    for (const tok of tokens) {
      const width = tok.text.length * charW(tok)
      if (text.wrap !== false && line.width + width > maxW && line.tokens.length && tok.text.trim()) {
        lines.push(line)
        line = { align: para.align, tokens: [], width: 0, size: tok.size }
      }
      if (!line.tokens.length && !tok.text.trim()) continue
      line.tokens.push(tok)
      line.width += width
      line.size = Math.max(line.size, tok.size)
    }
    lines.push(line)
  }
  const lineH = line => line.size * PT * 1.2
  const total = lines.reduce((s, line) => s + lineH(line), 0)
  const top = rect.y + t
  const avail = rect.h - t - b
  let cursor = text.anchor === 'ctr' ? top + (avail - total) / 2 : text.anchor === 'b' ? top + avail - total : top
  return lines.map(line => {
    const h = lineH(line)
    const baseline = cursor + h * 0.8
    cursor += h
    const anchor = line.align === 'ctr' ? 'middle' : line.align === 'r' ? 'end' : 'start'
    const x = line.align === 'ctr' ? rect.x + l + maxW / 2 : line.align === 'r' ? rect.x + rect.w - r : rect.x + l
    return { ...line, x, y: baseline, anchor }
  })
}

function ShapeText({ shape }) {
  const lines = layoutText(shape.text, textRect(shape))
  const rot = shape.rot ? `rotate(${shape.rot} ${shape.x + shape.w / 2} ${shape.y + shape.h / 2})` : undefined
  return (
    <g transform={rot}>
      {lines.map((line, i) => (
        <text key={i} x={line.x} y={line.y} textAnchor={line.anchor} fontFamily="Arial, Helvetica, sans-serif">
          {line.tokens.map((tok, k) => (
            <tspan key={k} fontSize={tok.size * PT} fontWeight={tok.bold ? 700 : 400} fontStyle={tok.italic ? 'italic' : undefined} fill={tok.color} xmlSpace="preserve">
              {tok.text}
            </tspan>
          ))}
        </text>
      ))}
    </g>
  )
}

function Shape({ shape, markerId }) {
  if (shape.t === 'pic') {
    return <image href={shape.src} x={shape.x} y={shape.y} width={shape.w} height={shape.h} preserveAspectRatio="none" />
  }
  const { x, y, w, h } = shape
  const cx = x + w / 2
  const cy = y + h / 2
  const transforms = []
  if (shape.rot) transforms.push(`rotate(${shape.rot} ${cx} ${cy})`)
  if (shape.flipH || shape.flipV) transforms.push(`translate(${cx} ${cy}) scale(${shape.flipH ? -1 : 1} ${shape.flipV ? -1 : 1}) translate(${-cx} ${-cy})`)
  const geo = shape.geom === 'custom' ? { d: customPath(shape), open: !shape.fill } : presetPath(shape.geom, x, y, w, h, shape.adj)
  const extra = shape.geom === 'custom' ? null : presetDetail(shape.geom, x, y, w, h, shape.adj)
  const stroke = shape.stroke ?? 'none'
  const strokeProps = {
    stroke,
    strokeWidth: shape.stroke ? shape.strokeW : 0,
    strokeDasharray: shape.dash ? DASH[shape.dash] ?? '6 4' : undefined,
    strokeLinejoin: 'round',
  }
  const markers = shape.stroke ? {
    markerStart: shape.head ? `url(#${markerId(shape.stroke)})` : undefined,
    markerEnd: shape.tail ? `url(#${markerId(shape.stroke)})` : undefined,
  } : {}
  return (
    <g>
      <g transform={transforms.join(' ') || undefined}>
        <path d={extra?.body ?? geo.d} fill={geo.open ? 'none' : shape.fill ?? 'none'} {...strokeProps} {...markers} />
        {extra?.detail ? <path d={extra.detail} fill="none" {...strokeProps} /> : null}
      </g>
      {shape.text ? <ShapeText shape={shape} /> : null}
    </g>
  )
}

/** SVG flow diagram. fit: scale to the container width; otherwise natural size (scrolls). */
export default function FlowDiagram({ flow, title, fit = true, className = '' }) {
  const uid = useId().replace(/:/g, '')
  const shapes = flow?.shapes ?? []
  if (!shapes.length) return null
  const bounds = flowBounds(shapes)
  const pad = 12
  const colors = [...new Set(shapes.filter(s => s.stroke && (s.head || s.tail)).map(s => s.stroke))]
  const markerId = c => `${uid}-arrow-${colors.indexOf(c)}`
  return (
    <svg
      className={'flow-diagram ' + className}
      viewBox={`${bounds.x - pad} ${bounds.y - pad} ${bounds.w + pad * 2} ${bounds.h + pad * 2}`}
      width={fit ? '100%' : bounds.w + pad * 2}
      height={fit ? undefined : bounds.h + pad * 2}
      role="img"
      aria-label={title}
    >
      <defs>
        {colors.map((c, i) => (
          <marker key={c} id={`${uid}-arrow-${i}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" markerUnits="strokeWidth" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 Z" fill={c} />
          </marker>
        ))}
      </defs>
      <rect x={bounds.x - pad} y={bounds.y - pad} width={bounds.w + pad * 2} height={bounds.h + pad * 2} fill="#FFFFFF" />
      {shapes.map((shape, i) => <Shape key={i} shape={shape} markerId={markerId} />)}
    </svg>
  )
}
