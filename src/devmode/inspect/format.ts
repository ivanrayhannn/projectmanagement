import { isRGBA, formatColor, type ColorFormat } from './color'
import { formatNumber } from './measure'
import type { LetterSpacingInfo, LineHeightInfo, Padding, ShadowInfo, TokenRef } from './properties'

// Display strings for Inspect values. Pure.

export const px = (v: number) => `${formatNumber(v)}px`

export function formatLineHeight(lh: LineHeightInfo): string {
  if (lh.unit === 'auto') return 'Auto'
  return lh.unit === 'percent' ? `${formatNumber(lh.value ?? 0)}%` : px(lh.value ?? 0)
}

export function formatLetterSpacing(ls: LetterSpacingInfo): string {
  return ls.unit === 'percent' ? `${formatNumber(ls.value)}%` : px(ls.value)
}

/** CSS-style shorthand: "12px", "0 16px", "4px 8px 12px", or all four. */
export function formatPadding(p: Padding): string {
  const { top: t, right: r, bottom: b, left: l } = p
  const f = (v: number) => (v === 0 ? '0' : px(v))
  if (t === r && r === b && b === l) return f(t)
  if (t === b && r === l) return `${f(t)} ${f(r)}`
  if (r === l) return `${f(t)} ${f(r)} ${f(b)}`
  return `${f(t)} ${f(r)} ${f(b)} ${f(l)}`
}

export function formatShadow(s: ShadowInfo, format: ColorFormat): string {
  return `${s.type === 'inner' ? 'inset ' : ''}${px(s.x)} ${px(s.y)} ${px(s.blur)} ${px(s.spread)} ${formatColor(s.color, format)}`
}

export function formatTokenValue(t: TokenRef, format: ColorFormat): string {
  const v = t.resolvedValue
  if (v == null) return '—'
  if (isRGBA(v)) return formatColor({ ...v, a: v.a ?? 1 }, format)
  if (typeof v === 'number') return formatNumber(v)
  if (typeof v === 'string' || typeof v === 'boolean') return String(v)
  try {
    return JSON.stringify(v)
  } catch {
    return String(v)
  }
}

export function formatPercent(v: number): string {
  return `${formatNumber(v * 100)}%`
}
