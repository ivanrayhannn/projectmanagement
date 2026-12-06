import { describe, expect, it } from 'vitest'
import { workCalendar } from './workCalendar'

describe('workCalendar', () => {
  // Thursday 24 to Tuesday 29 December 2026; the 25th is a holiday on the second calendar.
  const plain = workCalendar()
  const withHoliday = workCalendar(['2026-12-25'])

  it('skips weekends, and holidays when the calendar has them', () => {
    expect(plain.workDays('2026-12-24', '2026-12-29')).toBe(4)
    expect(withHoliday.workDays('2026-12-24', '2026-12-29')).toBe(3)
    expect(withHoliday.isWorkDay('2026-12-25')).toBe(false)
    expect(withHoliday.isWorkDay('2026-12-26')).toBe(false)
  })

  it('moves by work days across a holiday and a weekend', () => {
    expect(plain.addWorkDays('2026-12-24', 1)).toBe('2026-12-25')
    expect(withHoliday.addWorkDays('2026-12-24', 1)).toBe('2026-12-28')
    expect(withHoliday.addWorkDays('2026-12-25', 0)).toBe('2026-12-28')
    expect(withHoliday.subWorkDays('2026-12-28', 1)).toBe('2026-12-24')
    expect(withHoliday.shiftWorkDays('2026-12-28', -1)).toBe('2026-12-24')
    expect(withHoliday.workDaysDiff('2026-12-24', '2026-12-28')).toBe(1)
    expect(withHoliday.workDaysDiff('2026-12-28', '2026-12-24')).toBe(-1)
    expect(withHoliday.workDaysDiff('2026-12-28', '2026-12-28')).toBe(0)
  })
})
