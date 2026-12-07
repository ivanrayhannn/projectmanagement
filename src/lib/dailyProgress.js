// Rules of the Daily Progress page (data/dailyProgress.js): the marks and status of a document
// function, the counts of the summaries, the weekly report period and the H+1 lock of an entry.
import { DOC_STEPS, MEETING_DAY } from '../data/dailyProgress.js'
import { DAYS_OFF } from '../data/calendar.js'
import { addDays, toDate } from './dates.js'

const weekday = iso => toDate(iso).getUTCDay()

// ---------- Work calendar ----------
// Work days skip Saturdays, Sundays and the company's days off (data/calendar.js). The H+1 window,
// the "who has logged" days and the weekly recap all count work days on this calendar.
const daysOff = new Map(DAYS_OFF.map(d => [d.date, d]))

/** The day off on a date ({ date, name, kind }), or null. */
export const dayOff = date => daysOff.get(date) ?? null

/** Whether people are expected to work on a date. */
export const isWorkDay = date => weekday(date) % 6 !== 0 && !daysOff.has(date)

/** The first work day after `date`. */
export function nextWorkDay(date) {
  let d = addDays(date, 1)
  while (!isWorkDay(d)) d = addDays(d, 1)
  return d
}

/** The last work day before `date`. */
export function previousWorkDay(date) {
  let d = addDays(date, -1)
  while (!isWorkDay(d)) d = addDays(d, -1)
  return d
}

/** A step's name inside a sentence: "finish", "user review", but "IS review". */
export const stepName = step => (step.label.startsWith('IS') ? step.label : step.label.toLowerCase())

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
export const editableUntil = date => nextWorkDay(date)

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

/** Work days from `from` to `to`, on the work calendar. */
export function workDaysIn(from, to) {
  const days = []
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkDay(d)) days.push(d)
  return days
}

/** Every day from `from` to `to`, with what it is: { date, work, off (day off or null), weekend }. */
export function calendarDays(from, to) {
  const days = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push({ date: d, work: isWorkDay(d), off: dayOff(d), weekend: weekday(d) % 6 === 0 })
  return days
}

// ---------- Input (Log progress, Record progress) ----------

export const ACTIVITY_MAX = 500
export const BLOCKER_MAX = 300
export const DAY_HOURS_MAX = 24

/** Days an entry can still be made or changed on `today` without approval: the work day before, and today. */
export function openDays(today) {
  return [previousWorkDay(today), today].filter((d, i, all) => all.indexOf(d) === i && today <= editableUntil(d))
}

/**
 * Problems with a daily entry draft ({ id?, member, date, taskId, hours, progress, activity, blocker }),
 * by field; empty when it can be saved. `entries` are the project's entries, the draft's own included.
 */
export function entryErrors(draft, entries, today) {
  const errors = {}
  const others = entries.filter(e => e.id !== draft.id && e.member === draft.member && e.date === draft.date)
  if (!draft.date || draft.date > today || today > editableUntil(draft.date)) errors.date = 'Pick today or the work day before; older days need PM approval.'
  if (!draft.taskId) errors.taskId = 'Choose the task you worked on.'
  else if (others.some(e => e.taskId === draft.taskId)) errors.taskId = 'You already logged this task on that day; edit that entry instead.'
  const hours = Number(draft.hours)
  if (draft.hours === '' || draft.hours == null || Number.isNaN(hours)) errors.hours = 'Enter the hours you spent.'
  else if (hours <= 0) errors.hours = 'Enter more than 0 hours.'
  else if (Math.round(hours * 4) !== hours * 4) errors.hours = 'Use quarter hours, like 1.25 or 2.5.'
  else {
    const day = others.reduce((s, e) => s + e.hours, 0) + hours
    if (day > DAY_HOURS_MAX) errors.hours = `That makes ${day} h on one day; ${DAY_HOURS_MAX} h is the most.`
  }
  const progress = Number(draft.progress)
  if (draft.progress === '' || draft.progress == null || Number.isNaN(progress)) errors.progress = 'Enter the task’s progress after this work.'
  else if (!Number.isInteger(progress) || progress < 0 || progress > 100) errors.progress = 'Use a whole number from 0 to 100.'
  const activity = (draft.activity ?? '').trim()
  if (!activity) errors.activity = 'Say what you did.'
  else if (activity.length > ACTIVITY_MAX) errors.activity = `Keep it to ${ACTIVITY_MAX} characters.`
  if ((draft.blocker ?? '').trim().length > BLOCKER_MAX) errors.blocker = `Keep it to ${BLOCKER_MAX} characters.`
  return errors
}

/** The last entry on a task before `date` (for "last logged 80% on 24 Nov"), or null. */
export function lastOnTask(entries, taskId, date, exceptId) {
  return entries.filter(e => e.taskId === taskId && e.id !== exceptId && e.date <= date).sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null
}

/**
 * Problems with the result dates of a function ({ start, finish, isReview, userReview }), by step:
 * a step needs the steps before it, on the same day or earlier.
 */
export function resultErrors(result) {
  const errors = {}
  DOC_STEPS.forEach((step, i) => {
    const date = result[step.id]
    if (!date || i === 0) return
    const before = DOC_STEPS[i - 1]
    if (!result[before.id]) errors[step.id] = `Record the ${stepName(before)} first.`
    else if (result[before.id] > date) errors[step.id] = `${step.label} cannot be before the ${stepName(before)}.`
  })
  return errors
}

// ---------- Team filling status ----------

/**
 * Who logged on which day: per member and day, 'logged' (with the hours), 'open' (nothing yet, but
 * the day can still be logged, H+1) or 'missed' (nothing, and the day is locked). Also the number
 * of people who logged per day.
 */
export function fillStatus(entries, team, days, today) {
  const rows = team.map(member => ({
    member,
    cells: days.map(date => {
      const hours = entries.filter(e => e.member === member.id && e.date === date).reduce((s, e) => s + e.hours, 0)
      return { date, hours, state: hours > 0 ? 'logged' : today <= editableUntil(date) ? 'open' : 'missed' }
    }),
  }))
  const perDay = days.map((date, i) => ({ date, logged: rows.filter(r => r.cells[i].state === 'logged').length }))
  return { rows, perDay }
}

// ---------- Locked entries (after H+1) ----------

export const REASON_MAX = 300

/** First day an entry is locked: the day after its H+1. */
export const lockedSince = date => addDays(editableUntil(date), 1)

/**
 * Problems with a change asked for a locked entry ({ hours, progress, activity, reason }), by field.
 * The day's hours stay within 24 with the person's other entries, and something must change.
 */
export function changeErrors(draft, entry, entries) {
  const errors = {}
  const hours = Number(draft.hours)
  if (draft.hours === '' || Number.isNaN(hours)) errors.hours = 'Enter the hours.'
  else if (hours <= 0) errors.hours = 'Enter more than 0 hours.'
  else if (Math.round(hours * 4) !== hours * 4) errors.hours = 'Use quarter hours, like 1.25 or 2.5.'
  else {
    const day = entries.filter(e => e.id !== entry.id && e.member === entry.member && e.date === entry.date).reduce((s, e) => s + e.hours, 0) + hours
    if (day > DAY_HOURS_MAX) errors.hours = `That makes ${day} h on one day; ${DAY_HOURS_MAX} h is the most.`
  }
  const progress = Number(draft.progress)
  if (draft.progress === '' || Number.isNaN(progress)) errors.progress = 'Enter the progress.'
  else if (!Number.isInteger(progress) || progress < 0 || progress > 100) errors.progress = 'Use a whole number from 0 to 100.'
  const activity = (draft.activity ?? '').trim()
  if (!activity) errors.activity = 'Say what you did.'
  else if (activity.length > ACTIVITY_MAX) errors.activity = `Keep it to ${ACTIVITY_MAX} characters.`
  const reason = (draft.reason ?? '').trim()
  if (!reason) errors.reason = 'Tell the PM why the entry should change.'
  else if (reason.length > REASON_MAX) errors.reason = `Keep it to ${REASON_MAX} characters.`
  if (!Object.keys(errors).length && hours === entry.hours && progress === entry.progress && activity === entry.activity) {
    errors.hours = 'Nothing changes yet: change the hours, progress or activity.'
  }
  return errors
}

/**
 * Problems with a change asked for a locked result of a document function ({ step, to, reason }),
 * by field. `to` is the corrected day, or '' when the step was not done after all.
 */
export function resultChangeErrors(fn, draft, today) {
  const errors = {}
  const step = DOC_STEPS.find(s => s.id === draft.step)
  if (!step) errors.step = 'Choose the step to change.'
  else {
    const from = fn.result[step.id] ?? ''
    if (!from || today <= editableUntil(from)) errors.step = 'Only a locked result needs approval; change an open one directly.'
    else if (draft.to && draft.to > today) errors.to = 'Pick a day up to today.'
    else if ((draft.to ?? '') === from) errors.to = 'Pick a different day, or mark the step as not done.'
    else if (!draft.to && DOC_STEPS.slice(DOC_STEPS.indexOf(step) + 1).some(s => fn.result[s.id])) {
      const later = DOC_STEPS.slice(DOC_STEPS.indexOf(step) + 1).find(s => fn.result[s.id])
      errors.to = `The ${stepName(later)} is recorded, so the ${stepName(step)} cannot be undone.`
    } else {
      const order = resultErrors({ ...fn.result, [step.id]: draft.to || null })
      const problem = order[step.id] ?? Object.values(order)[0]
      if (problem) errors.to = problem
    }
  }
  const reason = (draft.reason ?? '').trim()
  if (!reason) errors.reason = 'Tell the PM why the result should change.'
  else if (reason.length > REASON_MAX) errors.reason = `Keep it to ${REASON_MAX} characters.`
  return errors
}
