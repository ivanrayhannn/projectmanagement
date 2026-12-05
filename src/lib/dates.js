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
