import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { addDays, formatDate, formatShort } from '../../lib/dates.js'
import { dayOff } from '../../lib/dailyProgress.js'
import { LOAD_BANDS, heatWeeks, loadBand, weekLoad } from '../../lib/resources.js'
import { setHashParams } from '../../lib/useHashRoute.js'
import { CompanyBadge } from './ManpowerTable.jsx'

// By default the window starts two weeks before the current week.
const WEEKS_BACK = 2
const SPANS = [
  { value: '8', label: '8 weeks' },
  { value: '12', label: '12 weeks' },
]
const SORTS = [
  { value: 'company', label: 'Company and name' },
  { value: 'now', label: 'Load this week' },
  { value: 'peak', label: 'Highest week shown' },
]
const STEP = 4
const hoursText = h => `${Number.isInteger(h) ? h : h.toFixed(1)} h`

/** Monday `from` from the URL when it is a Monday, else the default window start. */
export function heatWindow(params, thisWeek) {
  const span = SPANS.some(s => s.value === params.get('weeks')) ? Number(params.get('weeks')) : 8
  const raw = params.get('from')
  const from = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) && heatWeeks(raw, 1)[0] === raw ? raw : addDays(thisWeek, -7 * WEEKS_BACK)
  return { span, from }
}

/**
 * Weekly load heatmap (PRD Module 4): one row per active person, one column per week, the average
 * load over the week's work days with its band colour (under 80% green, 80 to 100% yellow, over
 * 100% red) and the percent. The window moves by four weeks and spans 8 or 12 weeks (?from, ?weeks);
 * the last row is the average of the people shown.
 */
export default function Heatmap({ people, allocations, thisWeek, params, onOpenPerson }) {
  const [sort, setSort] = useState('company')
  const { span, from } = heatWindow(params, thisWeek)
  const weeks = heatWeeks(from, span)
  const loads = new Map(people.map(m => [m.id, weeks.map(w => weekLoad(allocations, m, w))]))
  const nowIndex = weeks.indexOf(thisWeek)
  const thisWeekLoad = m => weekLoad(allocations, m, thisWeek)?.percent ?? -1
  const peak = m => Math.max(-1, ...loads.get(m.id).map(l => l?.percent ?? -1))
  const rows = sort === 'company' ? people : [...people].sort((x, y) => (sort === 'now' ? thisWeekLoad(y) - thisWeekLoad(x) : peak(y) - peak(x)) || x.name.localeCompare(y.name))
  const isDefault = from === addDays(thisWeek, -7 * WEEKS_BACK)
  const move = weeksBy => setHashParams({ from: addDays(from, 7 * weeksBy) === addDays(thisWeek, -7 * WEEKS_BACK) ? null : addDays(from, 7 * weeksBy) })

  // Team row: average load and how many are over 100%, per week.
  const team = weeks.map((w, i) => {
    const ls = people.map(m => loads.get(m.id)[i]).filter(Boolean)
    if (!ls.length) return null
    const percent = Math.round(ls.reduce((s, l) => s + l.percent, 0) / ls.length)
    return { percent, band: loadBand(percent), over: ls.filter(l => l.band === 'over').length }
  })
  const daysOffIn = monday => Array.from({ length: 5 }, (_, d) => dayOff(addDays(monday, d))).filter(Boolean)

  return (
    <section className="card" aria-labelledby="rs-heat-title">
      <div className="panel-head">
        <div className="panel-head__text">
          <h2 id="rs-heat-title" className="card-title">Weekly load</h2>
          <span className="hint">Average load over each week's work days. Hover or focus a cell for the hours.</span>
        </div>
        <ul className="rs-legend" aria-label="Load bands">
          {Object.entries(LOAD_BANDS).map(([id, b]) => (
            <li key={id}>
              <span className={`rs-swatch rs-heat--${id}`} aria-hidden="true">{id === 'over' ? <Icon name="triangle-alert" /> : null}</span>
              {b.label}
            </li>
          ))}
        </ul>
      </div>

      <div className="rs-heatbar">
        <div className="rs-heatbar__nav" role="group" aria-label="Weeks shown">
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => move(-STEP)} aria-label={`${STEP} weeks earlier`}>
            <Icon name="arrow-left" />
            Earlier
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setHashParams({ from: null })} disabled={isDefault}>This week</button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => move(STEP)} aria-label={`${STEP} weeks later`}>
            Later
            <Icon name="arrow-right" />
          </button>
          <span className="hint" aria-live="polite">{formatDate(weeks[0])} to {formatDate(addDays(weeks.at(-1), 4))}</span>
        </div>
        <Segmented label="Weeks shown" options={SPANS} value={String(span)} onChange={value => setHashParams({ weeks: value === '8' ? null : value })} />
        <label className="rs-field">
          <span className="label-sm">Sort</span>
          <select className="select-field" value={sort} onChange={e => setSort(e.target.value)}>
            {SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
      </div>

      <div className="table-scroll" tabIndex={0} aria-label="Weekly load per person">
        <table className="data-table rs-heatmap">
          <thead>
            <tr>
              <th scope="col" className="label-sm rs-heatmap__who">Person</th>
              {weeks.map(w => {
                const off = daysOffIn(w)
                return (
                  <th key={w} scope="col" className={'label-sm num' + (w === thisWeek ? ' is-now' : '')} title={off.length ? off.map(d => `${formatShort(d.date)}: ${d.name}`).join('\n') : undefined}>
                    {w === thisWeek ? 'This week' : 'Week of'}
                    <span className="rs-week">{formatShort(w)}</span>
                    {off.length ? <span className="rs-week rs-week--short">{5 - off.length} work {5 - off.length === 1 ? 'day' : 'days'}</span> : null}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(m => (
              <tr key={m.id}>
                <th scope="row" className="rs-heatmap__who">
                  <button type="button" className="rs-person rs-person-link" onClick={() => onOpenPerson(m.id)}>{m.name}</button>
                  <span className="meta-text">{m.role} · {m.hoursPerDay} h/day</span>
                  <CompanyBadge person={m} />
                </th>
                {loads.get(m.id).map((l, i) => (
                  <td key={weeks[i]} tabIndex={l ? 0 : undefined}
                    className={'num rs-heat' + (l ? ` rs-heat--${l.band}` : ' rs-heat--none') + (weeks[i] === thisWeek ? ' is-now' : '')}
                    title={l ? `${m.name}, week of ${formatShort(weeks[i])}: ${hoursText(l.hours)} of ${hoursText(l.capacity)} over ${l.days} work days${l.peak > l.percent ? `; peaks at ${l.peak}% on one day` : ''}` : 'No work days'}>
                    {l ? (
                      <>
                        {l.band === 'over' ? <Icon name="triangle-alert" /> : null}
                        {l.percent}%
                        <span className="sr-only">, {LOAD_BANDS[l.band].text}, {hoursText(l.hours)} of {hoursText(l.capacity)}</span>
                      </>
                    ) : <><span aria-hidden="true">–</span><span className="sr-only">no work days</span></>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className="rs-heatmap__who">
                <span className="rs-person">Team average</span>
                <span className="meta-text">{people.length} {people.length === 1 ? 'person' : 'people'} shown</span>
              </th>
              {team.map((t, i) => (
                <td key={weeks[i]} className={'num rs-heat rs-heat--team' + (t ? ` rs-heat--${t.band}` : ' rs-heat--none') + (i === nowIndex ? ' is-now' : '')}>
                  {t ? (
                    <>
                      {t.percent}%
                      <span className="rs-heat__sub">{t.over ? `${t.over} over` : 'none over'}</span>
                    </>
                  ) : '–'}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}
