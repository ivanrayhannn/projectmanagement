import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import { addDays, formatDate, formatShort, toDate } from '../../lib/dates.js'
import { calendarDays, weeklyRecap } from '../../lib/dailyProgress.js'
import { toast } from '../../store/db.js'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const hoursText = h => `${Number.isInteger(h) ? h : h.toFixed(1)} h`
// Weeks back the recap can go.
const WEEKS_BACK = 8

// The workbook code loads on first use, outside the main bundle.
async function exportRecap(args) {
  try {
    const [{ buildRecapWorkbook }, { downloadBytes }] = await Promise.all([import('../../lib/recapWorkbook.js'), import('../../lib/xlsx/write.js')])
    downloadBytes(`${args.project.code}-weekly-recap-${args.start}-to-${args.end}.xlsx`, buildRecapWorkbook(args))
    toast(`Weekly recap ${formatShort(args.start)} to ${formatShort(args.end)} exported`, 'info')
  } catch {
    toast('The recap could not be exported. Try again.', 'warning')
  }
}

/**
 * Weekly recap for the weekly report (PRD Module 5), on the work calendar: per person the hours of
 * each day of a report week (from the day after a meeting to the day before the next), the hours
 * available on its work days, and the days logged. Days off show as such and do not count.
 */
export default function WeeklyRecap({ project, entries, team, cutoff, today, labels }) {
  // 0: the last closed report week (ends on the cutoff); 1: the week running now.
  const [offset, setOffset] = useState(0)
  const end = addDays(cutoff, 7 * offset)
  const start = addDays(end, -6)
  const days = calendarDays(start, end).filter(d => !d.weekend)
  const work = days.filter(d => d.work).map(d => d.date)
  const past = work.filter(d => d <= today)
  const recap = weeklyRecap(entries, team, work)
  const running = offset === 1
  const off = days.filter(d => d.off)
  // Hours a person can log in the week: their weekly capacity spread over five days, per work day so far.
  const available = member => (member.capacity / 5) * past.length
  // Work days already closed with nothing logged; today is still open, so it is not missed yet.
  const missed = r => work.filter((d, i) => d < today && !r.perDay[i]).length

  return (
    <section className="card" aria-labelledby="dp-week-title">
      <div className="panel-head">
        <div className="panel-head__text">
          <h2 id="dp-week-title" className="card-title">
            {running ? 'This week so far' : 'Report week'}, {formatDate(start)} to {formatDate(end)}
          </h2>
          <span className="hint">
            {work.length} work {work.length === 1 ? 'day' : 'days'}
            {off.length ? `; ${off.map(d => `${formatShort(d.date)} is ${d.off.name}`).join(', ')}` : ''}.
            {running ? ` Closes on ${formatShort(end)}, the day before the weekly meeting.` : ' This is what the weekly report shows.'}
          </span>
        </div>
        <div className="wrap-row">
        <button type="button" className="btn btn--primary btn--sm" onClick={() => exportRecap({ project, team, entries, start, end, today, labels })}>
          <Icon name="download" />
          Export Excel
        </button>
        <div className="dp-pager" role="group" aria-label="Report week shown">
          <button type="button" className="btn btn--secondary btn--sm" disabled={offset <= -WEEKS_BACK} onClick={() => setOffset(offset - 1)}>
            <Icon name="arrow-left" />
            Earlier week
          </button>
          <button type="button" className="btn btn--secondary btn--sm" disabled={offset === 0} onClick={() => setOffset(0)}>
            <Icon name="calendar-days" />
            Last report
          </button>
          <button type="button" className="btn btn--secondary btn--sm" disabled={offset >= 1} onClick={() => setOffset(offset + 1)}>
            {offset === 0 ? 'This week' : 'Later week'}
            <Icon name="arrow-right" />
          </button>
        </div>
        </div>
      </div>
      {work.length === 0 ? (
        <p className="dp-empty hint">No work days in this week, so there is nothing to recap. The next report week counts from {formatShort(addDays(end, 1))}.</p>
      ) : (
      <div className="table-scroll" tabIndex={0} aria-label="Hours in the report week">
        <table className="data-table dp-recap">
          <thead>
            <tr>
              <th scope="col" className="label-sm">Person</th>
              {days.map(d => (
                <th key={d.date} scope="col" className={'label-sm num' + (d.off ? ' dp-off' : '') + (d.date === today ? ' is-today' : '')}>
                  {WEEKDAYS[toDate(d.date).getUTCDay()]} {toDate(d.date).getUTCDate()}
                  {d.off ? <span className="dp-off__name">{d.off.kind === 'national' ? 'Holiday' : 'Day off'}</span> : null}
                </th>
              ))}
              <th scope="col" className="label-sm num">Logged</th>
              <th scope="col" className="label-sm num">Available</th>
              <th scope="col" className="label-sm num">Days logged</th>
              <th scope="col" className="label-sm num">Blockers</th>
            </tr>
          </thead>
          <tbody>
            {recap.map(r => {
              const open = available(r.member)
              return (
                <tr key={r.member.id}>
                  <th scope="row">{r.member.name}</th>
                  {days.map(d => {
                    if (d.off) return <td key={d.date} className="num dp-off"><span className="sr-only">{d.off.name}</span><span aria-hidden="true">·</span></td>
                    const h = r.perDay[work.indexOf(d.date)]
                    const future = d.date > today
                    return (
                      <td key={d.date} className={'num' + (h ? '' : ' dp-gap') + (d.date === today ? ' is-today' : '')}>
                        {h ? hoursText(h) : future ? '' : <><span aria-hidden="true">–</span><span className="sr-only">nothing logged</span></>}
                      </td>
                    )
                  })}
                  <td className="num strong">{hoursText(r.total)}</td>
                  <td className="num">
                    {hoursText(open)}
                    {open ? <span className="meta-text"> · {Math.round((r.total / open) * 100)}%</span> : null}
                  </td>
                  <td className={'num' + (missed(r) ? ' dp-late' : '')}>
                    {r.filled} of {past.length}
                    {missed(r) ? <span className="sr-only">, {missed(r)} missed</span> : null}
                  </td>
                  <td className="num">{r.blockers}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr className="dp-total">
              <th scope="row">Team</th>
              {days.map(d => (
                <td key={d.date} className={'num' + (d.off ? ' dp-off' : '')}>
                  {d.off ? '' : d.date > today ? '' : hoursText(recap.reduce((s, r) => s + r.perDay[work.indexOf(d.date)], 0))}
                </td>
              ))}
              <td className="num strong">{hoursText(recap.reduce((s, r) => s + r.total, 0))}</td>
              <td className="num">{hoursText(recap.reduce((s, r) => s + available(r.member), 0))}</td>
              <td className="num">{recap.reduce((s, r) => s + r.filled, 0)} of {past.length * recap.length}</td>
              <td className="num">{recap.reduce((s, r) => s + r.blockers, 0)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      )}
    </section>
  )
}
