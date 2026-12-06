// Time scale of the Master Schedule timeline: day, week or month zoom. buildRange gives the visible
// window, x(iso) in px, the two header rows (groups on top, ticks under them) and the grid drawn
// behind the rows.
import { TODAY, addDays, daysBetween, monthLabel, monthRange, toDate, weekStart } from '../../lib/dates.js'

// dayPx: width of one day. A label shorter than its cell is left out rather than cut.
export const ZOOMS = {
  day: { label: 'Day', dayPx: 28, unit: 'day' },
  week: { label: 'Week', dayPx: 5, unit: 'week' },
  month: { label: 'Month', dayPx: 1.6, unit: 'month' },
}

export const ZOOM_OPTIONS = Object.entries(ZOOMS).map(([value, z]) => ({ value, label: z.label }))

const MIN_LABEL_PX = 56
const nextMonth = ym => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)
}

// Month spans between start and end (end exclusive), clipped to the window.
function monthSpans(start, end, x) {
  return monthRange(start.slice(0, 7), addDays(end, -1).slice(0, 7)).map(ym => {
    const from = ym + '-01' < start ? start : ym + '-01'
    const to = nextMonth(ym) > end ? end : nextMonth(ym)
    const [y, m] = ym.split('-').map(Number)
    return { key: ym, ym, y, m, left: x(from), width: x(to) - x(from) }
  })
}

// Month names; the first named month and every January carry the year.
function labelMonths(spans, withYear = true) {
  const firstNamed = spans.findIndex(s => s.width >= MIN_LABEL_PX)
  return spans.map((s, i) => ({
    ...s,
    label: s.width < MIN_LABEL_PX ? (s.width >= 28 && !withYear ? monthLabel(s.ym) : '')
      : withYear && (i === firstNamed || s.m === 1) ? `${monthLabel(s.ym)} ${s.y}` : monthLabel(s.ym),
  }))
}

// One hairline per boundary, as a single background image (cheap for hundreds of rows).
function linesImage(lefts, color) {
  if (!lefts.length) return 'none'
  const stops = lefts.map(l => `transparent ${l}px, ${color} ${l}px, ${color} ${l + 1}px, transparent ${l + 1}px`)
  return `linear-gradient(to right, ${stops.join(', ')})`
}

/**
 * Window around every date of the rows (baseline and current) and today, padded so bars never touch
 * the edges: a spare week before and two after (day, week zoom), or a spare month each side (month zoom).
 * Month zoom stretches to `room` (the px the timeline has on screen) so the whole project fits.
 */
export function buildRange(rows, zoom = 'week', room = 0) {
  const scale = ZOOMS[zoom] ?? ZOOMS.week
  const dates = rows.flatMap(r => [r.baselineStart, r.current.start, r.baselineEnd, r.current.end])
  const first = dates.reduce((min, d) => (d < min ? d : min), TODAY)
  const last = dates.reduce((max, d) => (d > max ? d : max), TODAY)

  let start
  let end // exclusive
  if (scale.unit === 'month') {
    start = addDays(first.slice(0, 7) + '-01', -1).slice(0, 7) + '-01'
    end = nextMonth(nextMonth(last.slice(0, 7)).slice(0, 7))
  } else {
    start = addDays(weekStart(first), -7)
    end = addDays(weekStart(last), 21)
  }
  const dayPx = scale.unit === 'month' ? Math.max(scale.dayPx, Math.floor((room / daysBetween(start, end)) * 100) / 100) : scale.dayPx
  const x = iso => daysBetween(start, iso) * dayPx
  const width = x(end)
  const border = 'var(--color-border)'

  let groups
  let ticks
  let grid
  if (scale.unit === 'day') {
    groups = labelMonths(monthSpans(start, end, x))
    ticks = []
    for (let day = start; day < end; day = addDays(day, 1)) {
      const weekday = toDate(day).getUTCDay()
      ticks.push({ key: day, left: x(day), width: dayPx, label: String(toDate(day).getUTCDate()), weekend: weekday === 0 || weekday === 6 })
    }
    // Day lines, and Saturday + Sunday shaded (the window starts on a Monday).
    grid = [
      `repeating-linear-gradient(to right, ${border} 0 1px, transparent 1px ${dayPx}px)`,
      `repeating-linear-gradient(to right, transparent 0 ${dayPx * 5}px, color-mix(in srgb, var(--color-text) 4%, transparent) ${dayPx * 5}px ${dayPx * 7}px)`,
    ].join(', ')
  } else if (scale.unit === 'week') {
    groups = labelMonths(monthSpans(start, end, x))
    ticks = []
    for (let day = start; day < end; day = addDays(day, 7)) {
      ticks.push({ key: day, left: x(day), width: dayPx * 7, label: String(toDate(day).getUTCDate()) })
    }
    grid = `repeating-linear-gradient(to right, ${border} 0 1px, transparent 1px ${dayPx * 7}px)`
  } else {
    const months = monthSpans(start, end, x)
    const years = [...new Set(months.map(m => m.y))].map(y => {
      const inYear = months.filter(m => m.y === y)
      const left = inYear[0].left
      const right = inYear[inYear.length - 1].left + inYear[inYear.length - 1].width
      return { key: String(y), left, width: right - left, label: right - left >= 36 ? String(y) : '' }
    })
    groups = years
    ticks = labelMonths(months, false)
    grid = linesImage(months.map(m => Math.round(m.left)), border)
  }

  return { zoom, start, end, dayPx, width, x, groups, ticks, grid }
}
