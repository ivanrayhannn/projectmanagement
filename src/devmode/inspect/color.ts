import type { RGBA } from '../model/types'

// Pure colour conversions for the Inspect panel and code generation.
// Channels in RGBA are 0..1 (as stored in document.json).

export type ColorFormat = 'hex' | 'rgb' | 'hsl'
export const COLOR_FORMATS: ColorFormat[] = ['hex', 'rgb', 'hsl']

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0))
const to255 = (v: number) => Math.round(clamp01(v) * 255)
const round = (v: number, digits = 2) => {
  const f = 10 ** digits
  return Math.round(v * f) / f
}

/** Colour with a paint/layer opacity folded into alpha. */
export function withOpacity(c: RGBA, opacity = 1): RGBA {
  return { r: c.r, g: c.g, b: c.b, a: clamp01((c.a ?? 1) * opacity) }
}

/** #RRGGBB, or #RRGGBBAA when alpha < 1. */
export function toHex(c: RGBA): string {
  const h = (v: number) => to255(v).toString(16).padStart(2, '0').toUpperCase()
  const a = clamp01(c.a ?? 1)
  return `#${h(c.r)}${h(c.g)}${h(c.b)}${to255(a) < 255 ? h(a) : ''}`
}

/** rgb(r, g, b) or rgba(r, g, b, a). */
export function toRgb(c: RGBA): string {
  const a = round(clamp01(c.a ?? 1))
  const rgb = `${to255(c.r)}, ${to255(c.g)}, ${to255(c.b)}`
  return a < 1 ? `rgba(${rgb}, ${a})` : `rgb(${rgb})`
}

export interface Hsla { h: number; s: number; l: number; a: number } // h 0..360, s/l 0..100, a 0..1

export function rgbToHsl(c: RGBA): Hsla {
  const r = clamp01(c.r), g = clamp01(c.g), b = clamp01(c.b)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  let h = 0
  let s = 0
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1))
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
    h *= 60
    if (h < 0) h += 360
  }
  return { h: Math.round(h) % 360, s: Math.round(s * 100), l: Math.round(l * 100), a: clamp01(c.a ?? 1) }
}

/** hsl(h, s%, l%) or hsla(h, s%, l%, a). */
export function toHsl(c: RGBA): string {
  const { h, s, l, a } = rgbToHsl(c)
  const ra = round(a)
  return ra < 1 ? `hsla(${h}, ${s}%, ${l}%, ${ra})` : `hsl(${h}, ${s}%, ${l}%)`
}

export function formatColor(c: RGBA, format: ColorFormat): string {
  switch (format) {
    case 'rgb': return toRgb(c)
    case 'hsl': return toHsl(c)
    default: return toHex(c)
  }
}

/** CSS colour usable for swatches (always rgba so alpha is honoured). */
export function cssColor(c: RGBA): string {
  return `rgba(${to255(c.r)}, ${to255(c.g)}, ${to255(c.b)}, ${round(clamp01(c.a ?? 1), 3)})`
}

export function isRGBA(v: unknown): v is RGBA {
  const o = v as RGBA
  return !!o && typeof o === 'object' && typeof o.r === 'number' && typeof o.g === 'number' && typeof o.b === 'number'
}
