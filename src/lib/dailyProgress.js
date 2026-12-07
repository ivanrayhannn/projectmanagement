// Rules of the Daily Progress page (data/dailyProgress.js): the marks and status of a document
// function, the counts of the summaries, the weekly report period and the H+1 lock of an entry.
import { DOC_STEPS, MEETING_DAY } from '../data/dailyProgress.js'
import { addDays, addWorkDays, toDate } from './dates.js'

const weekday = iso => toDate(iso).getUTCDay()

/** Weekday (0 Sunday … 6 Saturday) of a project's weekly meeting. */
export const meetingDayOf = projectId => MEETING_DAY[projectId] ?? 4

/**
 * Last day the weekly report counts: the latest day before the weekly meeting that is already
 * over on `asOf`. On the meeting day itself that is yesterday.
 */
export function reportCutoff(asOf, meetingDay) {
  const target = (meetingDay + 6) % 7
  let day = addDays(asOf, -1)
  while (weekday(day) !== target) day = addDays(day, -1)
  return day
}

/** Report weeks ({ start, end }, end = the day before a meeting) that cover `from` to `to`. */
export function reportWeeks(from, to, meetingDay) {
  const target = (meetingDay + 6) % 7
  let end = from
  while (weekday(end) !== target) end = addDays(end, 1)
  const weeks = []
  for (; ; end = addDays(end, 7)) {
    weeks.push({ start: addDays(end, -6), end })
    if (end >= to) return weeks
  }
}

/** First and last date a document plan touches, planned or actual. */
export function planSpan(plan) {
  const dates = plan.functions.flatMap(f => DOC_STEPS.flatMap(s => [f.plan[s.id], f.result[s.id]])).filter(Boolean)
  return { start: dates.reduce((a, b) => (b < a ? b : a)), end: dates.reduce((a, b) => (b > a ? b : a)) }
}

/**
 * Grid marks of one function, by date: [{ kind: 'plan' | 'result', code }]. A start and finish on
 * the same day make one mark: SPP for the plan, SRR for the result.
 */
export function marksOf(fn) {
  const byDate = new Map()
  const add = (date, kind, code) => {
    if (!date) return
    if (!byDate.has(date)) byDate.set(date, [])
    byDate.get(date).push({ kind, code })
  }
  for (const kind of ['plan', 'result']) {
    const dates = fn[kind]
    for (const step of DOC_STEPS) {
      const code = step[kind]
      if (step.id === 'start' && dates.start && dates.start === dates.finish) add(dates.start, kind, kind === 'plan' ? 'SPP' : 'SRR')
      else if (step.id === 'finish' && dates.start === dates.finish) continue
      else add(dates[step.id], kind, code)
    }
  }
  return byDate
}

/**
 * Status of a function on `asOf`: finished when every planned step has a result; delay when a
 * planned step before `asOf` has none; advance when a step was done before its planned day.
 */
export function docStatus(fn, asOf) {
  const planned = DOC_STEPS.filter(s => fn.plan[s.id])
  if (planned.every(s => fn.result[s.id])) return 'finished'
  if (planned.some(s => fn.plan[s.id] < asOf && !fn.result[s.id])) return 'delay'
  if (planned.some(s => fn.result[s.id] && fn.result[s.id] < fn.plan[s.id])) return 'advance'
  return 'on-schedule'
}

/** Steps of a function that are late on `asOf`: planned before it and not done. */
export const lateSteps = (fn, asOf) => DOC_STEPS.filter(s => fn.plan[s.id] && fn.plan[s.id] < asOf && !fn.result[s.id])

const countIn = (functions, kind, step, from, to) =>
  functions.filter(f => {
    const date = f[kind][step]
    return date && (!from || date >= from) && (!to || date <= to)
  }).length

/**
 * Summary of plan and result per step: { step, label, kind, accum (up to the cutoff), overall (the
 * whole plan, or every result so far), weeks: count per report week }. A week after the cutoff has
 * no result yet (null); the week of the cutoff counts results up to it.
 */
export function docRollup(plan, cutoff, weeks) {
  return DOC_STEPS.flatMap(step =>
    ['plan', 'result'].map(kind => ({
      step: step.id,
      label: step.label,
      kind,
      accum: countIn(plan.functions, kind, step.id, null, cutoff),
      overall: countIn(plan.functions, kind, step.id),
      weeks: weeks.map(w => (kind === 'result' && w.start > cutoff ? null : countIn(plan.functions, kind, step.id, w.start, kind === 'result' && w.end > cutoff ? cutoff : w.end))),
    })),
  )
}

/** Documents finished per day: { plan, result } for each date. */
export function finishesOn(plan, dates) {
  return dates.map(date => ({
    date,
    plan: plan.functions.filter(f => f.plan.finish === date).length,
    result: plan.functions.filter(f => f.result.finish === date).length,
  }))
}

/**
 * Per vendor PIC: functions, effort (days), documents planned and finished up to the cutoff, and
 * how many functions are delayed on `asOf`. Sorted by name, with a total row last.
 */
export function picSummary(plan, cutoff, asOf) {
  const rows = new Map()
  const blank = pic => ({ pic, functions: 0, effort: 0, plan: 0, result: 0, delay: 0 })
  for (const f of plan.functions) {
    const row = rows.get(f.vendorPic) ?? blank(f.vendorPic)
    row.functions += 1
    row.effort += f.effort
    if (f.plan.finish && f.plan.finish <= cutoff) row.plan += 1
    if (f.result.finish && f.result.finish <= cutoff) row.result += 1
    if (docStatus(f, asOf) === 'delay') row.delay += 1
    rows.set(f.vendorPic, row)
  }
  const list = [...rows.values()].sort((a, b) => a.pic.localeCompare(b.pic))
  const total = list.reduce((t, r) => ({ ...t, functions: t.functions + r.functions, effort: t.effort + r.effort, plan: t.plan + r.plan, result: t.result + r.result, delay: t.delay + r.delay }), blank('Total'))
  return { rows: list, total }
}

// ---------- Daily log (Development to Hypercare) ----------

/** Last day an entry can be changed without approval: the next work day after it (H+1). */
export const editableUntil = date => addWorkDays(addDays(date, 1), 0)

/** Lock of an entry on `today`: open (H+1), pending (a change waits for a PM) or locked. */
export function lockOf(entry, today) {
  if (entry.change) return 'pending'
  return today <= editableUntil(entry.date) ? 'open' : 'locked'
}

/** Who logged what on a day: one row per team member, with their entries and hours. */
export function teamDay(entries, team, date) {
  return team.map(member => {
    const own = entries.filter(e => e.member === member.id && e.date === date)
    return { member, entries: own, hours: own.reduce((s, e) => s + e.hours, 0), blockers: own.filter(e => e.blocker).length }
  })
}

/** Hours per member per work day of a report week, with totals and the days with an entry. */
export function weeklyRecap(entries, team, days) {
  return team.map(member => {
    const own = entries.filter(e => e.member === member.id && days.includes(e.date))
    const perDay = days.map(d => own.filter(e => e.date === d).reduce((s, e) => s + e.hours, 0))
    return {
      member,
      perDay,
      total: perDay.reduce((s, h) => s + h, 0),
      filled: perDay.filter(h => h > 0).length,
      blockers: own.filter(e => e.blocker).length,
    }
  })
}

/** Work days (Monday to Friday) from `from` to `to`. */
export function workDaysIn(from, to) {
  const days = []
  for (let d = from; d <= to; d = addDays(d, 1)) if (weekday(d) % 6 !== 0) days.push(d)
  return days
}
