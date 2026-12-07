import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { addDays, formatDate, formatShort } from '../../lib/dates.js'
import { dayOff } from '../../lib/dailyProgress.js'
import { LOAD_BANDS, LOAD_FILTERS, QUICK_RANGES, RANGE_MAX_WEEKS, heatRange, loadBand, weekLoad } from '../../lib/resources.js'
import { setHashParams } from '../../lib/useHashRoute.js'
import { CompanyBadge } from './ManpowerTable.jsx'

const SORTS = [
  { value: 'company', label: 'Company and name' },
  { value: 'now', label: 'Load this week' },
  { value: 'peak', label: 'Highest week shown' },
]
const SHOW_OPTIONS = Object.entries(LOAD_FILTERS).map(([value, f]) => ({ value, label: f.label }))
const hoursText = h => `${Number.isInteger(h) ? h : h.toFixed(1)} h`

/**
 * Weekly load heatmap (PRD Module 4): one row per active person, one column per week, the average
 * load over the week's work days with its band colour (under 80% green, 80 to 100% yellow, over
 * 100% red) and the percent. The weeks come from a range picker (?from, ?to; up to 26 weeks) with
 * quick ranges and Earlier/Later steps of the range's own length; "Show" keeps only people who
 * reach 80% or go over 100% in some week of the range (?load). The last row is the team average.
 */
export default function Heatmap({ people: all, allocations, thisWeek, params, onOpenPerson, onOpenCell, openCell }) {
  const [sort, setSort] = useState('company')
  const range = heatRange(params.get('from'), params.get('to'), thisWeek)
  const weeks = range.weeks
  const show = LOAD_FILTERS[params.get('load')] ? params.get('load') : 'all'
  const loads = new Map(all.map(m => [m.id, weeks.map(w => weekLoad(allocations, m, w))]))
  const people = all.filter(m => LOAD_FILTERS[show].test(loads.get(m.id)))
  const nowIndex = weeks.indexOf(thisWeek)
  const thisWeekLoad = m => weekLoad(allocations, m, thisWeek)?.percent ?? -1
  const peak = m => Math.max(-1, ...loads.get(m.id).map(l => l?.percent ?? -1))
  // Weeks of the range in which a person goes over 100%, on average or on some day.
  const overWeeks = m => loads.get(m.id).filter(l => l && (l.band === 'over' || l.peak > 100)).length
  const rows = sort === 'company' ? people : [...people].sort((x, y) => (sort === 'now' ? thisWeekLoad(y) - thisWeekLoad(x) : peak(y) - peak(x)) || x.name.localeCompare(y.name))

  const setRange = (from, to) => {
    const next = heatRange(from, to, thisWeek)
    setHashParams(next.isDefault ? { from: null, to: null } : { from: next.from, to: next.to })
  }
  const move = dir => setRange(addDays(range.from, dir * 7 * weeks.length), addDays(range.to, dir * 7 * weeks.length))
  const quick = QUICK_RANGES.find(q => {
    const r = q.range(thisWeek)
    return r.from === range.from && r.to === range.to
  })
  const daysOffIn = monday => Array.from({ length: 5 }, (_, d) => dayOff(addDays(monday, d))).filter(Boolean)

  // Team row: average load and how many are over 100%, per week.
  const team = weeks.map((w, i) => {
    const ls = people.map(m => loads.get(m.id)[i]).filter(Boolean)
    if (!ls.length) return null
    const percent = Math.round(ls.reduce((s, l) => s + l.percent, 0) / ls.length)
    return { percent, band: loadBand(percent), over: ls.filter(l => l.band === 'over').length }
  })
  return (
    <section className="card" aria-labelledby="rs-heat-title">
      <div className="panel-head">
        <div className="panel-head__text">
          <h2 id="rs-heat-title" className="card-title">Weekly load</h2>
          <span className="hint">Average load over each week's work days. Select a cell to see the week day by day.</span>
        </div>
        <ul className="rs-legend" aria-label="Load bands">
          {Object.entries(LOAD_BANDS).map(([id, b]) => (
            <li key={id}>
              <span className={`rs-swatch rs-heat--${id}`} aria-hidden="true">{id === 'over' ? <Icon name="triangle-alert" /> : null}</span>
              {b.label}
            </li>
          ))}
          <li><span className="rs-peakmark rs-peakmark--legend" aria-hidden="true">120%</span>A day over 100%</li>
        </ul>
      </div>

      <div className="rs-heatbar">
        <div className="rs-heatbar__range" role="group" aria-labelledby="rs-range-label">
          <span id="rs-range-label" className="label-sm">Weeks</span>
          <label className="rs-field">
            <span className="sr-only">Quick range</span>
            <select className="select-field" value={quick?.id ?? 'custom'} onChange={e => {
              const q = QUICK_RANGES.find(x => x.id === e.target.value)
              if (q) setRange(q.range(thisWeek).from, q.range(thisWeek).to)
            }}>
              {QUICK_RANGES.map(q => <option key={q.id} value={q.id}>{q.label}</option>)}
              {quick ? null : <option value="custom">Custom: {weeks.length} {weeks.length === 1 ? 'week' : 'weeks'}</option>}
            </select>
          </label>
          <label className="rs-field rs-field--date">
            <span className="hint">From week of</span>
            <input className="input rs-date" type="date" value={range.from} onChange={e => e.target.value && setRange(e.target.value, range.to)} aria-describedby="rs-range-note" />
          </label>
          <label className="rs-field rs-field--date">
            <span className="hint">to week of</span>
            <input className="input rs-date" type="date" value={range.to} onChange={e => e.target.value && setRange(range.from, e.target.value)} aria-describedby="rs-range-note" />
          </label>
          <span className="rs-heatbar__step">
            <button type="button" className="icon-btn" onClick={() => move(-1)} aria-label={`${weeks.length} weeks earlier`} title={`${weeks.length} weeks earlier`}>
              <Icon name="arrow-left" />
            </button>
            <button type="button" className="icon-btn" onClick={() => move(1)} aria-label={`${weeks.length} weeks later`} title={`${weeks.length} weeks later`}>
              <Icon name="arrow-right" />
            </button>
          </span>
          <span id="rs-range-note" className={range.cut ? 'field__error' : 'hint'} aria-live="polite">
            {range.cut ? `Cut to ${RANGE_MAX_WEEKS} weeks, ${formatDate(range.from)} to ${formatDate(addDays(range.to, 4))}.` : `${formatDate(range.from)} to ${formatDate(addDays(range.to, 4))}; any day picks its week.`}
          </span>
        </div>
        <div className="rs-heatbar__filters">
          <Segmented label="Show" options={SHOW_OPTIONS} value={show} onChange={value => setHashParams({ load: value === 'all' ? null : value })} />
          <label className="rs-field">
            <span className="label-sm">Sort</span>
            <select className="select-field" value={sort} onChange={e => setSort(e.target.value)}>
              {SORTS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <span className="hint" aria-live="polite">{show === 'all' ? `${all.length} people` : `${people.length} of ${all.length} people`}</span>
        </div>
      </div>

      {people.length === 0 ? (
        <div className="rs-state rs-heat-empty">
          <Icon name="circle-check" />
          <p className="rs-state__title">{show === 'over' ? 'Nobody goes over 100%' : 'Nobody reaches 80%'} from {formatShort(range.from)} to {formatShort(addDays(range.to, 4))}.</p>
          <p className="hint">Of the {all.length} {all.length === 1 ? 'person' : 'people'} the page filters show. Try other weeks, or show everyone.</p>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => setHashParams({ load: null })}>Show everyone</button>
        </div>
      ) : (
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
                  <span className="rs-person-line">
                    <button type="button" className="rs-person rs-person-link" onClick={() => onOpenPerson(m.id)}>{m.name}</button>
                    {overWeeks(m) ? (
                      <span className="rs-overflag is-now" title={`Over 100% in ${overWeeks(m)} of the weeks shown`}>
                        <Icon name="triangle-alert" />
                        <span className="rs-overflag__text">{overWeeks(m)} {overWeeks(m) === 1 ? 'week' : 'weeks'}</span>
                        <span className="sr-only"> over 100% in the weeks shown</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="meta-text">{m.role} · {m.hoursPerDay} h/day</span>
                  <CompanyBadge person={m} />
                </th>
                {loads.get(m.id).map((l, i) => (
                  <td key={weeks[i]}
                    className={'num rs-heat' + (l ? ` rs-heat--${l.band}` : ' rs-heat--none') + (weeks[i] === thisWeek ? ' is-now' : '') + (openCell === `${m.id}:${weeks[i]}` ? ' is-open' : '')}
                    title={l ? `${m.name}, week of ${formatShort(weeks[i])}: ${hoursText(l.hours)} of ${hoursText(l.capacity)} over ${l.days} work days${l.peak > l.percent ? `; peaks at ${l.peak}%` : ''}` : 'No work days'}>
                    <button type="button" className="rs-cellbtn" onClick={() => onOpenCell(m.id, weeks[i])}
                      aria-label={`${m.name}, week of ${formatShort(weeks[i])}: ${l ? `${l.percent}%, ${LOAD_BANDS[l.band].text}${l.band !== 'over' && l.peak > 100 ? `, but some days go over 100%, up to ${l.peak}%` : ''}, ${hoursText(l.hours)} of ${hoursText(l.capacity)}` : 'no work days'}. Show the week.`}>
                      {l ? (
                        <>
                          {l.band === 'over' ? <Icon name="triangle-alert" /> : null}
                          {l.percent}%
                          {l.band !== 'over' && l.peak > 100 ? <span className="rs-peakmark" aria-hidden="true">{l.peak}%</span> : null}
                        </>
                      ) : <span aria-hidden="true">–</span>}
                    </button>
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
      )}
    </section>
  )
}
