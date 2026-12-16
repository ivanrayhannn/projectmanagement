import { createContext, memo, useContext, type CSSProperties, type ReactNode, type RefObject } from 'react'
import type { Effect, FigNode, GradientPaint, Paint, StrokeProps } from '../../model/types'
import { BLEND_CSS, gradientStops, isGradient, isSolid, rgbaCss, visiblePaints } from './paint'
import { fontFamilyCss, fontWeight, isItalic, layoutText, letterSpacingPx } from './text'
import { networkFillPath, networkStrokePath } from './vector'

/**
 * Stable handle to the current node map. Kept in a ref so that memoised NodeViews whose
 * node object did not change can skip rendering (see applyEdits: same object = same subtree).
 */
export const NodesContext = createContext<RefObject<Record<string, FigNode>> | null>(null)

const FRAME_LIKE = new Set(['frame', 'component', 'componentSet', 'instance', 'rectangle', 'section'])
const DEFAULT_STROKE: StrokeProps = { weight: 1, align: 'inside', dashes: [] }

const n3 = (v: number) => Math.round(v * 1000) / 1000
const svgId = (kind: string, id: number, i = 0) => `fc-${kind}-${id}-${i}`

function roundedRectPath(x: number, y: number, w: number, h: number, radii: number[]): string {
  const max = Math.min(w, h) / 2
  const [tl, tr, br, bl] = radii.map((r) => Math.max(0, Math.min(r, max)))
  return [
    `M${n3(x + tl)} ${n3(y)}`,
    `H${n3(x + w - tr)}`,
    tr ? `A${n3(tr)} ${n3(tr)} 0 0 1 ${n3(x + w)} ${n3(y + tr)}` : '',
    `V${n3(y + h - br)}`,
    br ? `A${n3(br)} ${n3(br)} 0 0 1 ${n3(x + w - br)} ${n3(y + h)}` : '',
    `H${n3(x + bl)}`,
    bl ? `A${n3(bl)} ${n3(bl)} 0 0 1 ${n3(x)} ${n3(y + h - bl)}` : '',
    `V${n3(y + tl)}`,
    tl ? `A${n3(tl)} ${n3(tl)} 0 0 1 ${n3(x + tl)} ${n3(y)}` : '',
    'Z',
  ].join('')
}

function ellipsePath(node: FigNode, inset: number): string {
  const rx = Math.max(0, node.width / 2 - inset)
  const ry = Math.max(0, node.height / 2 - inset)
  const cx = node.width / 2
  const cy = node.height / 2
  const start = node.start ?? 0
  const sweep = node.sweep ?? Math.PI * 2
  const inner = node.inner ?? 0
  const pt = (a: number, k = 1) => `${n3(cx + Math.cos(a) * rx * k)} ${n3(cy + Math.sin(a) * ry * k)}`
  if (Math.abs(sweep) >= Math.PI * 2 - 1e-6) {
    const outer = `M${n3(cx - rx)} ${n3(cy)}A${n3(rx)} ${n3(ry)} 0 1 0 ${n3(cx + rx)} ${n3(cy)}A${n3(rx)} ${n3(ry)} 0 1 0 ${n3(cx - rx)} ${n3(cy)}Z`
    if (!inner) return outer
    const irx = rx * inner, iry = ry * inner
    return `${outer}M${n3(cx - irx)} ${n3(cy)}A${n3(irx)} ${n3(iry)} 0 1 1 ${n3(cx + irx)} ${n3(cy)}A${n3(irx)} ${n3(iry)} 0 1 1 ${n3(cx - irx)} ${n3(cy)}Z`
  }
  const end = start + sweep
  const large = Math.abs(sweep) > Math.PI ? 1 : 0
  const dir = sweep > 0 ? 1 : 0
  if (!inner) return `M${n3(cx)} ${n3(cy)}L${pt(start)}A${n3(rx)} ${n3(ry)} 0 ${large} ${dir} ${pt(end)}Z`
  return `M${pt(start)}A${n3(rx)} ${n3(ry)} 0 ${large} ${dir} ${pt(end)}L${pt(end, inner)}A${n3(rx * inner)} ${n3(ry * inner)} 0 ${large} ${1 - dir} ${pt(start, inner)}Z`
}

/** Outline path of a node's own shape, optionally inset (negative = outset). */
export function shapePath(node: FigNode, inset = 0): string | null {
  if (node.type === 'ellipse') return ellipsePath(node, inset)
  if (FRAME_LIKE.has(node.type)) {
    const radii = node.corners?.radii ?? [0, 0, 0, 0]
    return roundedRectPath(inset, inset, Math.max(0, node.width - inset * 2), Math.max(0, node.height - inset * 2), radii.map((r) => r - inset))
  }
  return null
}

function paintFill(node: FigNode, p: Paint, i: number, kind: 'f' | 's', defs: ReactNode[]): { color: string; opacity?: number } | null {
  if (isSolid(p)) return { color: rgbaCss(p.color, p.opacity ?? 1) }
  if (isGradient(p)) {
    const gp = p as GradientPaint
    const id = svgId(`g${kind}`, node.id, i)
    const h = gp.handles
    const [x1, y1, x2, y2] = h && h.length >= 2 ? [h[0].x, h[0].y, h[1].x, h[1].y] : [0, 0.5, 1, 0.5]
    const stops = gradientStops(gp).map((s, si) => (
      <stop key={si} offset={s.position} stopColor={rgbaCss({ ...s.color, a: 1 })} stopOpacity={s.color.a ?? 1} />
    ))
    defs.push(
      /radial/i.test(gp.type)
        ? <radialGradient key={id} id={id} cx={x1} cy={y1} r={Math.hypot(x2 - x1, y2 - y1) || 0.5}>{stops}</radialGradient>
        : <linearGradient key={id} id={id} x1={x1} y1={y1} x2={x2} y2={y2}>{stops}</linearGradient>,
    )
    return { color: `url(#${id})`, opacity: gp.opacity ?? 1 }
  }
  return null
}

function effectsFilter(node: FigNode, defs: ReactNode[]): string | undefined {
  const effects = (node.effects ?? []).filter((e: Effect) => e.visible !== false)
  const shadows = effects.filter((e) => e.type === 'dropShadow')
  const blur = effects.find((e) => e.type === 'layerBlur')
  if (!shadows.length && !blur) return undefined
  const id = svgId('fx', node.id)
  const pad = Math.max(0, ...effects.map((e) => e.radius * 2 + Math.abs(e.offset?.[0] ?? 0) + Math.abs(e.offset?.[1] ?? 0) + Math.abs(e.spread ?? 0))) + 4
  const prims: ReactNode[] = []
  const merge: string[] = []
  shadows.forEach((s, i) => {
    const r = `s${i}`
    const spread = s.spread ?? 0
    const src = spread ? `sp${i}` : 'SourceAlpha'
    if (spread) prims.push(<feMorphology key={`m${i}`} in="SourceAlpha" operator={spread > 0 ? 'dilate' : 'erode'} radius={Math.abs(spread)} result={src} />)
    prims.push(
      <feGaussianBlur key={`b${i}`} in={src} stdDeviation={s.radius / 2} result={`${r}b`} />,
      <feOffset key={`o${i}`} in={`${r}b`} dx={s.offset?.[0] ?? 0} dy={s.offset?.[1] ?? 0} result={`${r}o`} />,
      <feFlood key={`f${i}`} floodColor={rgbaCss({ ...(s.color ?? { r: 0, g: 0, b: 0, a: 0.25 }), a: 1 })} floodOpacity={s.color?.a ?? 0.25} result={`${r}c`} />,
      <feComposite key={`c${i}`} in={`${r}c`} in2={`${r}o`} operator="in" result={r} />,
    )
    merge.push(r)
  })
  let source = 'SourceGraphic'
  if (blur) {
    prims.push(<feGaussianBlur key="lb" in="SourceGraphic" stdDeviation={blur.radius / 2} result="lb" />)
    source = 'lb'
  }
  prims.push(
    <feMerge key="mg">
      {merge.map((m) => <feMergeNode key={m} in={m} />)}
      <feMergeNode in={source} />
    </feMerge>,
  )
  defs.push(
    <filter key={id} id={id} filterUnits="userSpaceOnUse" x={-pad} y={-pad} width={node.width + pad * 2} height={node.height + pad * 2} colorInterpolationFilters="sRGB">
      {prims}
    </filter>,
  )
  return `url(#${id})`
}

function renderFills(node: FigNode, d: string, defs: ReactNode[], fillRule?: 'nonzero' | 'evenodd'): ReactNode[] {
  return visiblePaints(node.fills).map((p, i) => {
    const pf = paintFill(node, p, i, 'f', defs)
    if (!pf) return null
    return <path key={`f${i}`} d={d} fill={pf.color} fillOpacity={pf.opacity} fillRule={fillRule} style={blendStyle(p.blend as string)} />
  })
}

function strokeProps(node: FigNode): StrokeProps {
  return { ...DEFAULT_STROKE, ...(node.stroke ?? {}) }
}

function renderStrokes(node: FigNode, defs: ReactNode[]): ReactNode[] {
  const paints = visiblePaints(node.strokes)
  if (!paints.length) return []
  const sp = strokeProps(node)
  if (!sp.weight) return []
  let d: string | null
  if (node.type === 'vector' && node.network) d = networkStrokePath(node.network)
  else {
    const align = node.type === 'vector' ? 'center' : sp.align
    const inset = align === 'inside' ? sp.weight / 2 : align === 'outside' ? -sp.weight / 2 : 0
    d = shapePath(node, inset)
  }
  if (!d) return []
  const cap = sp.cap_start === 'round' || sp.cap_end === 'round' ? 'round' : sp.cap_start === 'square' ? 'square' : 'butt'
  const join = sp.join === 'round' ? 'round' : sp.join === 'bevel' ? 'bevel' : 'miter'
  return paints.map((p, i) => {
    const pf = paintFill(node, p, i, 's', defs)
    if (!pf) return null
    return (
      <path
        key={`s${i}`}
        d={d!}
        fill="none"
        stroke={pf.color}
        strokeOpacity={pf.opacity}
        strokeWidth={sp.weight}
        strokeDasharray={sp.dashes?.length ? sp.dashes.join(' ') : undefined}
        strokeLinecap={cap}
        strokeLinejoin={join}
        strokeMiterlimit={sp.miter_limit}
      />
    )
  })
}

function blendStyle(blend: string | undefined): CSSProperties | undefined {
  if (!blend || blend === 'normal' || blend === 'passThrough') return undefined
  const css = BLEND_CSS[blend]
  return css ? { mixBlendMode: css as CSSProperties['mixBlendMode'] } : undefined
}

function TextContent({ node }: { node: FigNode }) {
  const style = node.style
  if (!style) return null
  const layout = layoutText(node)
  const paints = visiblePaints(style.fills?.length ? style.fills : node.fills)
  const decoration = style.decoration === 'underline' ? 'underline' : style.decoration === 'strikethrough' ? 'line-through' : undefined
  const ls = letterSpacingPx(style)
  return (
    <>
      {paints.map((p, i) => {
        const color = isSolid(p) ? rgbaCss(p.color, p.opacity ?? 1) : '#000'
        return (
          <text
            key={i}
            fill={color}
            fontFamily={fontFamilyCss(style.font_family)}
            fontWeight={fontWeight(style.font_style)}
            fontStyle={isItalic(style.font_style) ? 'italic' : undefined}
            fontSize={style.font_size}
            letterSpacing={ls || undefined}
            textAnchor={layout.anchor}
            textDecoration={decoration}
            style={{ whiteSpace: 'pre' }}
          >
            {layout.lines.map((l, li) => (
              <tspan key={li} x={l.x} y={l.baseline}>{l.text || ' '}</tspan>
            ))}
          </text>
        )
      })}
    </>
  )
}

export interface NodeViewProps {
  node: FigNode
  /** Bumped when fonts finish loading so text is laid out again. */
  fontsVersion: number
}

function NodeViewImpl({ node, fontsVersion }: NodeViewProps) {
  const nodesRef = useContext(NodesContext)
  if (node.visible === false) return null
  const defs: ReactNode[] = []
  const body: ReactNode[] = []
  const m = node.transform
  const transform = m && !(m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0)
    ? `matrix(${m.map(n3).join(' ')})`
    : undefined

  const childViews = () =>
    (node.children ?? []).map((cid) => {
      const child = nodesRef?.current?.[String(cid)]
      return child ? <NodeView key={cid} node={child} fontsVersion={fontsVersion} /> : null
    })

  if (node.type === 'text') {
    body.push(<TextContent key="t" node={node} />)
    // Transparent hit area so the whole text box is clickable.
    body.push(<rect key="hit" width={node.width} height={node.height} fill="transparent" />)
  } else if (node.type === 'vector') {
    const net = node.network
    if (net) {
      const fill = networkFillPath(net)
      if (fill) body.push(...renderFills(node, fill.d, defs, fill.rule))
      body.push(...renderStrokes(node, defs))
      // Thin lines are hard to hit; add a transparent box.
      body.push(<rect key="hit" width={Math.max(node.width, 1)} height={Math.max(node.height, 1)} fill="transparent" />)
    } else {
      body.push(<rect key="ph" width={node.width} height={node.height} fill="rgba(128,128,128,0.15)" stroke="rgba(128,128,128,0.6)" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />)
    }
  } else {
    const d = shapePath(node)
    if (d) body.push(...renderFills(node, d, defs))
    if (node.children?.length) {
      if (node.clip && d) {
        const clipId = svgId('clip', node.id)
        defs.push(<clipPath key={clipId} id={clipId}><path d={d} /></clipPath>)
        body.push(<g key="c" clipPath={`url(#${clipId})`}>{childViews()}</g>)
      } else {
        body.push(<g key="c">{childViews()}</g>)
      }
    }
    body.push(...renderStrokes(node, defs))
  }

  const filter = effectsFilter(node, defs)
  const opacity = node.opacity != null && node.opacity < 1 ? node.opacity : undefined
  return (
    <g data-node-id={node.id} data-node-type={node.type} transform={transform} opacity={opacity} filter={filter} style={blendStyle(node.blend)}>
      {defs.length > 0 && <defs>{defs}</defs>}
      {body}
    </g>
  )
}

export const NodeView = memo(NodeViewImpl, (a, b) => a.node === b.node && a.fontsVersion === b.fontsVersion)
