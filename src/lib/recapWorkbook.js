// Excel export of the Daily Progress weekly recap: the hours per person per day of a report week
// on the work calendar, and the entries behind them. Built in the browser with the shared writer.
import { buildXlsx, colName } from './xlsx/write.js'
import { DAILY_TASKS } from '../data/dailyProgress.js'
import { formatDate, toDate } from './dates.js'
import { calendarDays, lockOf, weeklyRecap } from './dailyProgress.js'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const LOCK = { open: 'Open (H+1)', locked: 'Locked', pending: 'Change waiting for PM' }
const taskById = Object.fromEntries(DAILY_TASKS.map(t => [t.id, t]))
const dayLabel = iso => `${WEEKDAYS[toDate(iso).getUTCDay()]} ${formatDate(iso)}`

/**
 * The recap of one report week (`start` to `end`) as .xlsx bytes. Hours are the values that count
 * now: a change waiting for the PM is listed on the Entries sheet but not added to the hours.
 */
export function buildRecapWorkbook({ project, team, entries, start, end, today, labels }) {
  const days = calendarDays(start, end).filter(d => !d.weekend)
  const work = days.filter(d => d.work).map(d => d.date)
  const past = work.filter(d => d <= today)
  const off = days.filter(d => d.off)
  const recap = weeklyRecap(entries, team, work)
  const available = member => (member.capacity / 5) * past.length
  const missed = r => work.filter((d, i) => d < today && !r.perDay[i]).length
  const hoursOn = (r, d) => r.perDay[work.indexOf(d.date)]
  const running = end >= today

  const header = ['Person', 'Role', ...days.map(d => (d.off ? `${dayLabel(d.date)} (${d.off.name})` : dayLabel(d.date))), 'Logged (h)', 'Available (h)', 'Logged vs available (%)', 'Days logged', 'Days missed', 'Blockers']
  const cols = [24, 20, ...days.map(d => (d.off ? 22 : 13)), 12, 13, 14, 12, 12, 10]
  const pct = (h, of) => (of ? Math.round((h / of) * 100) : '')
  const totalOn = d => recap.reduce((s, r) => s + hoursOn(r, d), 0)

  const rows = recap.map(r => ({
    cells: [
      r.member.name,
      r.member.role,
      ...days.map(d => (d.off ? 'Day off' : d.date > today ? '' : hoursOn(r, d))),
      r.total,
      available(r.member),
      pct(r.total, available(r.member)),
      `${r.filled} of ${past.length}`,
      missed(r),
      r.blockers,
    ],
  }))
  const teamTotal = recap.reduce((s, r) => s + r.total, 0)
  const teamAvailable = recap.reduce((s, r) => s + available(r.member), 0)
  const totalRow = {
    cells: [
      'Team', '',
      ...days.map(d => (d.off ? 'Day off' : d.date > today ? '' : totalOn(d))),
      teamTotal,
      teamAvailable,
      pct(teamTotal, teamAvailable),
      `${recap.reduce((s, r) => s + r.filled, 0)} of ${past.length * recap.length}`,
      recap.reduce((s, r) => s + missed(r), 0),
      recap.reduce((s, r) => s + r.blockers, 0),
    ].map(v => ({ v, s: 'label' })),
  }

  const inWeek = entries
    .filter(e => work.includes(e.date))
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date < b.date ? -1 : 1))
  const nameOf = id => team.find(m => m.id === id)?.name ?? id
  const entryRows = inWeek.map(e => {
    const task = taskById[e.taskId]
    return {
      cells: [
        e.id,
        dayLabel(e.date),
        nameOf(e.member),
        e.taskId,
        task?.title ?? '',
        task ? labels[task.phase] ?? task.phase : '',
        e.hours,
        e.progress,
        e.activity,
        e.blocker ?? '',
        LOCK[lockOf(e, today)],
        e.change ? `${e.change.hours} h, ${e.change.progress}%: ${e.change.reason}` : '',
      ],
    }
  })

  const period = `${formatDate(start)} to ${formatDate(end)}`
  const note = [
    `${running ? 'Week still running, so far' : 'Report week'} ${period}, up to the day before the weekly meeting.`,
    `${work.length} work days${off.length ? `; days off not counted: ${off.map(d => `${formatDate(d.date)} ${d.off.name}`).join(', ')}` : ''}.`,
    `Available hours are each person's weekly capacity over five days, times the work days up to ${formatDate(past.at(-1) ?? start)}.`,
    `Exported ${formatDate(today)}. Changes still waiting for the PM are not in the hours.`,
  ].join(' ')
  const last = colName(header.length - 1)

  return buildXlsx([
    {
      name: 'Weekly recap',
      tabColor: '#1F3864',
      cols,
      freezeRows: 3,
      merges: [`A1:${last}1`, `A2:${last}2`],
      rows: [
        { ht: 26, cells: [{ v: `Weekly recap: ${project.code} ${project.name}`, s: 'title' }] },
        { ht: 42, cells: [{ v: note, s: 'hint' }] },
        { ht: 30, cells: header.map(v => ({ v, s: 'header' })) },
        ...rows,
        totalRow,
      ],
    },
    {
      name: 'Entries',
      cols: [10, 18, 20, 12, 36, 14, 8, 11, 48, 32, 20, 40],
      freezeRows: 1,
      rows: [
        { ht: 30, cells: ['Entry', 'Date', 'Person', 'Task', 'Task title', 'Phase', 'Hours', 'Progress (%)', 'Activity', 'Blocker', 'Status', 'Change waiting'].map(v => ({ v, s: 'header' })) },
        ...entryRows,
      ],
    },
  ], { title: `${project.code} weekly recap ${period}` })
}
