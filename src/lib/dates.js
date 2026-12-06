// Date helpers for mock data. Dates are ISO strings (YYYY-MM-DD); display uses Indonesian month abbreviations.
export const TODAY = '2026-11-26'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const DAY = 86400000

export function toDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d || 1))
}

/** 29-Jan-2027 */
export function formatDate(iso) {
  const d = toDate(iso)
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`
}

/** 24 Nov */
export function formatShort(iso) {
  const d = toDate(iso)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}

/** 15 Okt 2026 */
export function formatLong(iso) {
  const d = toDate(iso)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/** "2026-11" → "Nov" or "November 2026" */
export function monthLabel(ym, long = false) {
  const [y, m] = ym.split('-').map(Number)
  return long ? `${MONTHS_LONG[m - 1]} ${y}` : MONTHS[m - 1]
}

export function daysBetween(fromIso, toIso) {
  return Math.round((toDate(toIso) - toDate(fromIso)) / DAY)
}

/** Months (YYYY-MM) from start to end inclusive. */
export function monthRange(startYm, endYm) {
  const out = []
  let [y, m] = startYm.split('-').map(Number)
  const [ey, em] = endYm.split('-').map(Number)
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m += 1
    if (m > 12) { m = 1; y += 1 }
  }
  return out
}

/** Last day of a YYYY-MM month as ISO. */
export function monthEnd(ym) {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

/** ISO date `days` after `iso` (negative goes back). */
export function addDays(iso, days) {
  return new Date(toDate(iso).getTime() + days * DAY).toISOString().slice(0, 10)
}

/** Monday of the week that holds `iso`. */
export function weekStart(iso) {
  const weekday = (toDate(iso).getUTCDay() + 6) % 7
  return addDays(iso, -weekday)
}

/**
 * Work days from start to end inclusive: Saturdays and Sundays do not count (PRD business rule 5).
 * National holidays join once the company calendar exists in Settings.
 */
export function workDays(startIso, endIso) {
  let count = 0
  for (let day = startIso; day <= endIso; day = addDays(day, 1)) {
    if (isWorkDay(day)) count += 1
  }
  return count
}

function isWorkDay(iso) {
  const weekday = toDate(iso).getUTCDay()
  return weekday !== 0 && weekday !== 6
}

/** The work day `count` work days after `iso` (count 0: `iso` itself, or the next work day if it is a weekend). */
export function addWorkDays(iso, count) {
  let day = iso
  while (!isWorkDay(day)) day = addDays(day, 1)
  for (let left = count; left > 0;) {
    day = addDays(day, 1)
    if (isWorkDay(day)) left -= 1
  }
  return day
}

/** Signed work days from `fromIso` to `toIso`: positive when `toIso` is later, 0 on the same day. */
export function workDaysDiff(fromIso, toIso) {
  if (toIso > fromIso) return workDays(addDays(fromIso, 1), toIso)
  if (toIso < fromIso) return -workDays(addDays(toIso, 1), fromIso)
  return 0
}

/** The work day `count` work days before `iso` (count 0: `iso` itself, or the work day before a weekend). */
export function subWorkDays(iso, count) {
  let day = iso
  while (!isWorkDay(day)) day = addDays(day, -1)
  for (let left = count; left > 0;) {
    day = addDays(day, -1)
    if (isWorkDay(day)) left -= 1
  }
  return day
}

/** Move `iso` by `count` work days, forwards or backwards. */
export function shiftWorkDays(iso, count) {
  return count >= 0 ? addWorkDays(iso, count) : subWorkDays(iso, -count)
}
