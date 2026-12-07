import Icon from '../../components/ui/Icon.jsx'
import { formatDate, formatShort, toDate } from '../../lib/dates.js'
import { editableUntil, fillStatus } from '../../lib/dailyProgress.js'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const STATE = {
  logged: { icon: 'circle-check', label: 'Logged' },
  open: { icon: 'clock', label: 'Not yet, still open' },
  missed: { icon: 'x', label: 'Missed, locked' },
}

const names = list => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`)

/**
 * Who has logged on which day (PRD Module 5: "siapa sudah/belum mengisi"), one column per work day
 * from the start of the report week to today. A day header opens that day below.
 */
export default function TeamStatus({ entries, team, days, date, today, onDate }) {
  const { rows, perDay } = fillStatus(entries, team, days, today)
  const missing = rows.filter(r => r.cells.find(c => c.date === date)?.state !== 'logged').map(r => r.member.name.split(' ')[0])
  const shown = days.includes(date)

  return (
    <section className="card" aria-labelledby="dp-team-title">
      <div className="panel-head">
        <div className="panel-head__text">
          <h2 id="dp-team-title" className="card-title">Who has logged</h2>
          <span className="hint">
            {shown
              ? missing.length
                ? `${names(missing)} ${missing.length === 1 ? 'has' : 'have'} not logged ${date === today ? 'today' : `on ${formatShort(date)}`}.`
                : `Everyone logged ${date === today ? 'today' : `on ${formatShort(date)}`}.`
              : `From ${formatDate(days[0])} to today. Pick a day to see its entries.`}
          </span>
        </div>
        <ul className="dp-team-legend" aria-label="Legend">
          {Object.entries(STATE).map(([id, s]) => (
            <li key={id}><span className={'dp-fill dp-fill--' + id} aria-hidden="true"><Icon name={s.icon} /></span>{s.label}</li>
          ))}
        </ul>
      </div>
      <div className="table-scroll" tabIndex={0} aria-label="Who has logged, per day">
        <table className="data-table dp-team">
          <thead>
            <tr>
              <th scope="col" className="label-sm">Person</th>
              {days.map(d => (
                <th key={d} scope="col" className={'label-sm dp-team__day' + (d === date ? ' is-selected' : '')}>
                  <button type="button" className="dp-team__pick" aria-pressed={d === date} onClick={() => onDate(d)}>
                    <span>{WEEKDAYS[toDate(d).getUTCDay()]}</span>
                    <span className="dp-team__num">{formatShort(d)}</span>
                    <span className="sr-only">{d === today ? ', today' : ''}, show this day</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.member.id}>
                <th scope="row">{r.member.name}</th>
                {r.cells.map(c => (
                  <td key={c.date} className={'dp-team__cell' + (c.date === date ? ' is-selected' : '')}>
                    <span className={'dp-fill dp-fill--' + c.state} title={`${STATE[c.state].label}${c.hours ? `, ${c.hours} h` : ''}`}>
                      <Icon name={STATE[c.state].icon} />
                      {c.hours ? <span className="dp-fill__hours">{c.hours}</span> : null}
                      <span className="sr-only">{STATE[c.state].label}{c.hours ? `, ${c.hours} hours` : ''}</span>
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="dp-total">
              <th scope="row">Logged</th>
              {perDay.map(p => (
                <td key={p.date} className={'dp-team__cell' + (p.date === date ? ' is-selected' : '') + (p.logged < team.length && today > editableUntil(p.date) ? ' dp-late' : '')}>
                  {p.logged} of {team.length}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}
