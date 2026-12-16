import type { ColorStop, GradientPaint, Paint, RGBA, SolidPaint } from '../../model/types'

const to255 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255)

export function rgbaCss(c: RGBA, opacity = 1): string {
  const a = Math.round((c.a ?? 1) * opacity * 1000) / 1000
  return `rgba(${to255(c.r)}, ${to255(c.g)}, ${to255(c.b)}, ${a})`
}

export function rgbaHex(c: RGBA): string {
  const h = (v: number) => to255(v).toString(16).padStart(2, '0').toUpperCase()
  const a = c.a ?? 1
  return `#${h(c.r)}${h(c.g)}${h(c.b)}${a < 1 ? h(a) : ''}`
}

export function visiblePaints(paints: Paint[] | null | undefined): Paint[] {
  return (paints ?? []).filter((p) => p && p.visible !== false && (p.opacity ?? 1) > 0)
}

export function isSolid(p: Paint): p is SolidPaint {
  return p.type === 'solid'
}

export function isGradient(p: Paint): p is GradientPaint {
  return /gradient|linear|radial/i.test(p.type) && Array.isArray((p as GradientPaint).stops ?? (p as GradientPaint).gradient_stops)
}

export function gradientStops(p: GradientPaint): ColorStop[] {
  return p.stops ?? p.gradient_stops ?? []
}

export const BLEND_CSS: Record<string, string> = {
  normal: 'normal', multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken',
  lighten: 'lighten', colorDodge: 'color-dodge', colorBurn: 'color-burn', hardLight: 'hard-light',
  softLight: 'soft-light', difference: 'difference', exclusion: 'exclusion', hue: 'hue',
  saturation: 'saturation', color: 'color', luminosity: 'luminosity',
}
