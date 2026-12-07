import { useState } from 'react'
import Avatar from '../../components/ui/Avatar.jsx'
import Icon from '../../components/ui/Icon.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { DAILY_TASKS } from '../../data/dailyProgress.js'
import { addDays, formatDate, formatShort, shiftWorkDays, toDate } from '../../lib/dates.js'
import { editableUntil, lockOf, lockedSince, openDays, teamDay, weeklyRecap, workDaysIn } from '../../lib/dailyProgress.js'
import { useRole } from '../../lib/permissions.js'
import { CURRENT_MEMBER_ID } from '../../data/team.js'
import { canLogProgress, withdrawEntryChange } from '../../store/actions.js'
import ChangeRequest from './ChangeRequest.jsx'
import EntryForm from './EntryForm.jsx'
import TeamStatus from './TeamStatus.jsx'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const taskById = Object.fromEntries(DAILY_TASKS.map(t => [t.id, t]))

const LOCK = {
  open: { label: 'Open', tone: 'info', icon: 'pencil' },
  pending: { label: 'Change waiting', tone: 'warning', icon: 'hourglass' },
  locked: { label: 'Locked', tone: 'neutral', icon: 'lock' },
}

const hoursText = h => `${Number.isInteger(h) ? h : h.toFixed(1)} h`

/**
 * Daily log of the phases after Design: what each person did per day and task (hours, progress,
 * blocker), who has not logged yet, and the report week's hours. `date` is the day shown.
 */
export default function DailyLog({ project, entries, team, date, today, cutoff, labels, onDate }) {
  const role = useRole()
  const canLog = canLogProgress(role.id) && team.some(m => m.id === CURRENT_MEMBER_ID)
  // The entry form: null when closed, { entry } to edit one, {} for a new entry.
  const [form, setForm] = useState(null)
  // The change request panel for a locked entry: its id, or null.
  const [asking, setAsking] = useState(null)
  const own = e => canLog && e.member === CURRENT_MEMBER_ID
  const dayOpen = today <= editableUntil(date)
  const rows = teamDay(entries, team, date)
  const filled = rows.filter(r => r.entries.length)
  const weekDays = workDaysIn(addDays(cutoff, -6), cutoff)
  const recap = weeklyRecap(entries, team, weekDays)
  const waiting = entries.filter(e => e.change)
  const openBlockers = entries.filter(e => e.blocker && weekDays.concat(today).includes(e.date))
  const isToday = date === today

  return (
    <div className="dp-log">
      <section className="dp-stats" aria-label={`Daily progress on ${formatDate(date)}`}>
        <div className="dp-stat">
          <span className="label-sm">Logged</span>
          <span className="dp-stat__value">{filled.length}<span className="dp-stat__of"> of {team.length}</span></span>
          <span className="hint">people on {isToday ? 'today' : formatShort(date)}</span>
        </div>
        <div className="dp-stat">
          <span className="label-sm">Hours</span>
          <span className="dp-stat__value">{hoursText(rows.reduce((s, r) => s + r.hours, 0))}</span>
          <span className="hint">logged on {isToday ? 'today' : formatShort(date)}</span>
        </div>
        <div className={'dp-stat' + (openBlockers.length ? ' dp-stat--delay' : '')}>
          <span className="label-sm">Blockers</span>
          <span className="dp-stat__value">{openBlockers.length}</span>
          <span className="hint">raised since {formatShort(weekDays[0])}</span>
        </div>
        <div className={'dp-stat' + (waiting.length ? ' dp-stat--waiting' : '')}>
          <span className="label-sm">Changes waiting</span>
          <span className="dp-stat__value">{waiting.length}</span>
          <span className="hint">for PM approval</span>
        </div>
      </section>

      <TeamStatus entries={entries} team={team} days={workDaysIn(addDays(cutoff, -6), today)} date={date} today={today} onDate={onDate} />

      <section className="card" aria-labelledby="dp-day-title">
        <div className="panel-head">
          <div className="panel-head__text">
            <h2 id="dp-day-title" className="card-title">
              {WEEKDAYS[toDate(date).getUTCDay()]}, {formatDate(date)}
            </h2>
            <span className="hint">
              An entry can be changed until the next work day (H+1). After that a change needs PM approval and is kept in the activity log.
            </span>
          </div>
          <div className="wrap-row">
          {canLog ? (
            <button type="button" className="btn btn--primary btn--sm" onClick={() => setForm({})}>
              <Icon name="plus" />
              Log progress
            </button>
          ) : null}
          <div className="dp-pager" role="group" aria-label="Day shown">
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => onDate(shiftWorkDays(date, -1))}>
              <Icon name="arrow-left" />
              Previous day
            </button>
            <button type="button" className="btn btn--secondary btn--sm" disabled={isToday} onClick={() => onDate(today)}>
              <Icon name="calendar-days" />
              Today
            </button>
            <button type="button" className="btn btn--secondary btn--sm" disabled={date >= today} onClick={() => onDate(shiftWorkDays(date, 1))}>
              Next day
              <Icon name="arrow-right" />
            </button>
          </div>
          </div>
        </div>

        <p className={'dp-daylock' + (dayOpen ? '' : ' is-locked')}>
          <Icon name={dayOpen ? 'pencil' : 'lock'} />
          {dayOpen
            ? `Entries of ${formatShort(date)} can be logged and changed until the end of ${formatShort(editableUntil(date))}.`
            : `Entries of ${formatShort(date)} are locked since ${formatShort(lockedSince(date))}. To change one, ask the PM; the request and the decision are kept in the activity log.`}
        </p>
        <div className="table-scroll" tabIndex={0} aria-label={`Entries on ${formatDate(date)}`}>
          <table className="data-table dp-entries">
            <thead>
              <tr>
                <th scope="col" className="label-sm">Person</th>
                <th scope="col" className="label-sm">Task</th>
                <th scope="col" className="label-sm num">Hours</th>
                <th scope="col" className="label-sm num">Progress</th>
                <th scope="col" className="label-sm">Activity and blocker</th>
                <th scope="col" className="label-sm">Edit</th>
              </tr>
            </thead>
            {rows.map(r => (
              <tbody key={r.member.id} className="dp-person">
                {r.entries.length ? (
                  r.entries.map((e, i) => (
                    <EntryRow key={e.id} entry={e} person={i === 0 ? r : null} span={r.entries.length} today={today} labels={labels} own={own(e)} onEdit={() => setForm({ entry: e })} onAsk={() => setAsking(e.id)} />
                  ))
                ) : (
                  <tr className="dp-missing">
                    <Person row={r} />
                    <td colSpan={5}>
                      <span className="dp-missing__text">
                        <Icon name="clock" />
                        {isToday ? 'Not logged yet today' : `Nothing logged on ${formatShort(date)}`}
                      </span>
                      {canLog && r.member.id === CURRENT_MEMBER_ID && openDays(today).includes(date) ? (
                        <button type="button" className="btn btn--secondary btn--sm dp-missing__action" onClick={() => setForm({})}>
                          <Icon name="plus" />
                          Log your day
                        </button>
                      ) : null}
                    </td>
                  </tr>
                )}
              </tbody>
            ))}
          </table>
        </div>
      </section>

      <ChangeRequest open={asking !== null} onClose={() => setAsking(null)} project={project} entry={entries.find(e => e.id === asking) ?? null} entries={entries} />

      <EntryForm
        open={form !== null}
        onClose={() => setForm(null)}
        project={project}
        member={CURRENT_MEMBER_ID}
        entry={form?.entry ?? null}
        date={date}
        entries={entries}
        today={today}
        labels={labels}
      />

      <section className="card" aria-labelledby="dp-week-title">
        <div className="panel-head">
          <div className="panel-head__text">
            <h2 id="dp-week-title" className="card-title">Report week, {formatDate(addDays(cutoff, -6))} to {formatDate(cutoff)}</h2>
            <span className="hint">Hours per work day up to the day before the weekly meeting, for the weekly report.</span>
          </div>
        </div>
        <div className="table-scroll" tabIndex={0} aria-label="Hours in the report week">
          <table className="data-table dp-recap">
            <thead>
              <tr>
                <th scope="col" className="label-sm">Person</th>
                {weekDays.map(d => (
                  <th key={d} scope="col" className="label-sm num">{WEEKDAYS[toDate(d).getUTCDay()]} {toDate(d).getUTCDate()}</th>
                ))}
                <th scope="col" className="label-sm num">Total</th>
                <th scope="col" className="label-sm num">Days logged</th>
                <th scope="col" className="label-sm num">Blockers</th>
              </tr>
            </thead>
            <tbody>
              {recap.map(r => (
                <tr key={r.member.id}>
                  <th scope="row">{r.member.name}</th>
                  {r.perDay.map((h, i) => (
                    <td key={weekDays[i]} className={'num' + (h ? '' : ' dp-gap')}>
                      {h ? hoursText(h) : <><span aria-hidden="true">–</span><span className="sr-only">nothing logged</span></>}
                    </td>
                  ))}
                  <td className="num strong">{hoursText(r.total)}</td>
                  <td className={'num' + (r.filled < weekDays.length ? ' dp-late' : '')}>{r.filled} of {weekDays.length}</td>
                  <td className="num">{r.blockers}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="dp-total">
                <th scope="row">Team</th>
                {weekDays.map((d, i) => (
                  <td key={d} className="num">{hoursText(recap.reduce((s, r) => s + r.perDay[i], 0))}</td>
                ))}
                <td className="num strong">{hoursText(recap.reduce((s, r) => s + r.total, 0))}</td>
                <td className="num">{recap.reduce((s, r) => s + r.filled, 0)} of {weekDays.length * recap.length}</td>
                <td className="num">{recap.reduce((s, r) => s + r.blockers, 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  )
}

function Person({ row, span = 1 }) {
  return (
    <th scope="row" rowSpan={span} className="dp-person__cell">
      <span className="dp-person__who">
        <Avatar name={row.member.name} size="sm" />
        <span>
          <span className="dp-person__name">{row.member.name}</span>
          <span className="meta-text">{row.member.role}</span>
        </span>
      </span>
    </th>
  )
}

function EntryRow({ entry, person, span, today, labels, own, onEdit, onAsk }) {
  const task = taskById[entry.taskId]
  const lock = lockOf(entry, today)
  const meta = LOCK[lock]
  const change = entry.change
  return (
    <tr className={lock === 'locked' ? 'is-locked' : undefined}>
      {person ? <Person row={person} span={span} /> : null}
      <td>
        <span className="dp-task">
          <span className="mono">{entry.taskId}</span>
          <span>{task?.title ?? 'Task not found'}</span>
          {task ? <span className="meta-text">{labels[task.phase] ?? task.phase}</span> : null}
        </span>
      </td>
      <td className="num">{hoursText(entry.hours)}</td>
      <td className="num">{entry.progress}%</td>
      <td>
        <span className="dp-activity">
          <span>{entry.activity}</span>
          {entry.blocker ? (
            <span className="dp-blocker">
              <Icon name="octagon-exclamation-point" />
              <span><span className="sr-only">Blocker: </span>{entry.blocker}</span>
            </span>
          ) : null}
          {change ? (
            <span className="dp-change">
              <span className="dp-change__head">
                Asked on {formatShort(change.requestedAt)}: {hoursText(change.hours)}, {change.progress}%
                {change.hours !== entry.hours ? <span className="meta-text"> (was {hoursText(entry.hours)})</span> : null}
              </span>
              {change.activity && change.activity !== entry.activity ? <span>“{change.activity}”</span> : null}
              <span className="meta-text">Reason: {change.reason}</span>
            </span>
          ) : null}
        </span>
      </td>
      <td>
        <span className="dp-lock">
          <Tag tone={meta.tone} icon={meta.icon}>{meta.label}</Tag>
          <span className="meta-text">
            {lock === 'open' ? `until ${formatShort(editableUntil(entry.date))}` : lock === 'locked' ? `since ${formatShort(lockedSince(entry.date))}` : 'for PM approval'}
          </span>
          {own && lock === 'open' ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={onEdit} aria-label={`Edit ${entry.id}, ${entry.taskId}`}>
              <Icon name="pencil" />
              Edit
            </button>
          ) : null}
          {own && lock === 'locked' ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={onAsk} aria-label={`Ask to change ${entry.id}, ${entry.taskId}`}>
              <Icon name="file-diff" />
              Ask to change
            </button>
          ) : null}
          {own && lock === 'pending' ? (
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => withdrawEntryChange(entry.id)} aria-label={`Withdraw the change request for ${entry.id}`}>
              <Icon name="rotate-ccw" />
              Withdraw
            </button>
          ) : null}
        </span>
      </td>
    </tr>
  )
}
