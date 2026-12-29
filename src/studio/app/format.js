// Formatting for Studio screens, in Indonesian: dates like the mockups ("hari ini 14.03",
// "kemarin 16.40", "21 Des 2026"), initials and avatar colours, sizes, roles.

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

const pad = n => String(n).padStart(2, '0')
const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** 14.03 */
export const time = value => {
  const d = new Date(value)
  return `${pad(d.getHours())}.${pad(d.getMinutes())}`
}

/** 14.03.12 */
export const timeSeconds = value => {
  const d = new Date(value)
  return `${time(d)}.${pad(d.getSeconds())}`
}

/** 21 Des 2026 */
export const date = value => {
  const d = new Date(value)
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/**
 * "hari ini 14.03", "kemarin 16.40", otherwise "21 Des 2026" (withTime adds the time:
 * "21 Des 2026 10.31"). capital: "Hari ini", "Kemarin".
 */
export function relative(value, { now = new Date(), withTime = false, capital = false } = {}) {
  if (!value) return ''
  const d = new Date(value)
  const days = Math.round((dayStart(now) - dayStart(d)) / 86400000)
  const cap = s => (capital ? s[0].toUpperCase() + s.slice(1) : s)
  if (days === 0) return cap(`hari ini ${time(d)}`)
  if (days === 1) return cap(`kemarin ${time(d)}`)
  return withTime ? `${date(d)} ${time(d)}` : date(d)
}

/** Log time: "25 Des 14.03.12" (year added when it is not this year). */
export function logTime(value, now = new Date()) {
  const d = new Date(value)
  const year = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year} ${timeSeconds(d)}`
}

/** Dimas Prasetyo -> DP; one word -> its first two letters. */
export function initials(name) {
  const words = String(name ?? '').trim().split(/[\s._-]+/).filter(Boolean)
  if (!words.length) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

const AVATARS = ['', 'g', 'b', 'o', 'r']
/** A stable avatar colour class for a person (same id, same colour). */
export function avatarClass(id) {
  let h = 0
  for (const c of String(id ?? '')) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return AVATARS[h % AVATARS.length]
}

/** 1,8 MB */
export function bytes(n) {
  if (n === null || n === undefined) return ''
  if (n < 1024) return `${n} B`
  const units = ['KB', 'MB', 'GB']
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(v < 10 ? 1 : 0).replace('.', ',')} ${units[i]}`
}

export const ROLE_LABELS = { admin: 'Admin', pm: 'PM', member: 'User', vendor: 'Vendor', viewer: 'Viewer' }
export const roleLabel = role => ROLE_LABELS[role] ?? role

export const FILE_ROLE_LABELS = { owner: 'Pemilik', editor: 'Editor', viewer: 'Viewer' }

/** "dashboard.fig" -> "dashboard"; the extension decides nothing (the server reads the bytes). */
export const baseName = filename => String(filename ?? '').replace(/\.(figcraft|fig)$/i, '') || 'Tanpa judul'
