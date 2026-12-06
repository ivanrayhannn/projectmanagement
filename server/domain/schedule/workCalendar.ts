import { addDays } from '../portfolio/scope'

// Work-day maths of the Master Schedule (PRD business rule 5): Saturdays, Sundays and the
// calendar's holidays are not work days. The same steps as src/lib/dates.js, which counts weekends
// only; with no holidays the two agree day for day.

export type WorkCalendar = ReturnType<typeof workCalendar>

const weekday = (iso: string) => new Date(iso + 'T00:00:00Z').getUTCDay()

/** A calendar over ISO dates (YYYY-MM-DD). `holidays`: the days off besides weekends. */
export function workCalendar(holidays: Iterable<string> = []) {
  const off = new Set(holidays)

  const isWorkDay = (iso: string) => {
    const day = weekday(iso)
    return day !== 0 && day !== 6 && !off.has(iso)
  }

  /** Work days from start to end, both inclusive. */
  const workDays = (startIso: string, endIso: string) => {
    let count = 0
    for (let day = startIso; day <= endIso; day = addDays(day, 1)) {
      if (isWorkDay(day)) count += 1
    }
    return count
  }

  /** The work day `count` work days after `iso` (0: `iso` itself, or the next work day). */
  const addWorkDays = (iso: string, count: number) => {
    let day = iso
    while (!isWorkDay(day)) day = addDays(day, 1)
    for (let left = count; left > 0;) {
      day = addDays(day, 1)
      if (isWorkDay(day)) left -= 1
    }
    return day
  }

  /** The work day `count` work days before `iso` (0: `iso` itself, or the work day before). */
  const subWorkDays = (iso: string, count: number) => {
    let day = iso
    while (!isWorkDay(day)) day = addDays(day, -1)
    for (let left = count; left > 0;) {
      day = addDays(day, -1)
      if (isWorkDay(day)) left -= 1
    }
    return day
  }

  /** Signed work days from `fromIso` to `toIso`: positive when `toIso` is later, 0 on the same day. */
  const workDaysDiff = (fromIso: string, toIso: string) => {
    if (toIso > fromIso) return workDays(addDays(fromIso, 1), toIso)
    if (toIso < fromIso) return -workDays(addDays(toIso, 1), fromIso)
    return 0
  }

  /** Move `iso` by `count` work days, forwards or backwards. */
  const shiftWorkDays = (iso: string, count: number) => (count >= 0 ? addWorkDays(iso, count) : subWorkDays(iso, -count))

  return { isWorkDay, workDays, addWorkDays, subWorkDays, workDaysDiff, shiftWorkDays }
}
