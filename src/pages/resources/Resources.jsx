import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { COMPANY_TYPES } from '../../data/resources.js'
import { TODAY, addDays, formatDate, formatShort, weekStart } from '../../lib/dates.js'
import { mockMode, useMockLoad } from '../../lib/mockApi.js'
import { LOAD_BANDS, allocationState, heatWeeks, isActive, weekLoad } from '../../lib/resources.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { useDb } from '../../store/db.js'
import { useState } from 'react'
import { useRole } from '../../lib/permissions.js'
import { canManageManpower } from '../../store/actions.js'
import ManpowerForm from './ManpowerForm.jsx'
import ManpowerTable, { CompanyBadge } from './ManpowerTable.jsx'
import './resources.css'

// The heatmap shows two weeks back and five ahead of the current week.
const WEEKS_BACK = 2
const WEEKS_SHOWN = 8
const STATES = { active: { label: 'Active', tone: 'positive' }, upcoming: { label: 'Upcoming', tone: 'info' }, ended: { label: 'Ended', tone: 'neutral' } }
const COMPANY_OPTIONS = [
  { value: 'all', label: 'Everyone' },
  { value: 'inhouse', label: 'In-house' },
  { value: 'vendor', label: 'Vendor' },
]
const hoursText = h => `${Number.isInteger(h) ? h : h.toFixed(1)} h`

/** Route "/resources": master manpower, who is assigned to what, and the weekly load heatmap. */
export default function Resources() {
  const db = useDb()
  const canManage = canManageManpower(useRole().id)
  const [adding, setAdding] = useState(false)
  const { params } = useHashRoute()
  const mock = mockMode(params)
  const manpower = mock === 'empty' ? [] : db.manpower
  const allocations = mock === 'empty' ? [] : db.allocations
  const projects = db.projects.filter(p => db.allocations.some(a => a.projectId === p.id))
  const projectId = projects.some(p => p.id === params.get('project')) ? params.get('project') : 'all'
  const company = COMPANY_TYPES[params.get('company')] ? params.get('company') : 'all'
  const load = useMockLoad(`resources:${projectId}:${company}`, mock)

  // Everyone the filters let through, inactive people included (the manpower table can show them);
  // the load tiles and heatmap count active people only.
  const listed = manpower.filter(m => (company === 'all' || m.type === company) && (projectId === 'all' || allocations.some(a => a.person === m.id && a.projectId === projectId)))
  const people = listed.filter(isActive)
  const weeks = heatWeeks(addDays(TODAY, -7 * WEEKS_BACK), WEEKS_SHOWN)
  const thisWeek = weekStart(TODAY)
  const loads = new Map(listed.map(m => [m.id, weeks.map(w => weekLoad(allocations, m, w))]))
  const now = people.map(m => loads.get(m.id)[WEEKS_BACK]).filter(Boolean)
  const over = now.filter(l => l.band === 'over').length
  const full = now.filter(l => l.band === 'full').length
  const average = now.length ? Math.round(now.reduce((s, l) => s + l.percent, 0) / now.length) : 0
  const shownAllocations = allocations
    .filter(a => listed.some(m => m.id === a.person) && (projectId === 'all' || a.projectId === projectId))
    .sort((x, y) => (x.person === y.person ? x.from.localeCompare(y.from) : listed.findIndex(m => m.id === x.person) - listed.findIndex(m => m.id === y.person)))

  // Per person: this week's load and how many assignments run now or start later (all projects).
  const info = new Map(listed.map(m => {
    const own = allocations.filter(a => a.person === m.id)
    return [m.id, {
      load: loads.get(m.id)[WEEKS_BACK],
      active: own.filter(a => allocationState(a, TODAY) === 'active').length,
      upcoming: own.filter(a => allocationState(a, TODAY) === 'upcoming').length,
    }]
  }))
  const projectName = id => db.projects.find(p => p.id === id)
  const targetOf = t => {
    if (t.type === 'function') {
      const f = db.functions.find(x => x.id === t.id)
      return { kind: 'Function', code: f?.code ?? t.id, name: f?.name ?? 'Function not found' }
    }
    const task = db.tasks.find(x => x.id === t.id)
    return { kind: 'Task', code: t.id, name: task?.title ?? 'Task not found' }
  }
  const filtered = projectId !== 'all' || company !== 'all'

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Delivery · Resources"
          eyebrowIcon="gauge"
          title="Resources"
          summary={`Who works on what, and how full their weeks are. Load is the share of each work day that a person's assignments take, on the company calendar; week of ${formatDate(thisWeek)} is the current week.`}
        />

        <section className="card rs-filters" aria-label="Filter people">
          <label className="rs-field">
            <span className="label-sm">Project</span>
            <select className="select-field" value={projectId} onChange={e => setHashParams({ project: e.target.value === 'all' ? null : e.target.value })}>
              <option value="all">All projects</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
            </select>
          </label>
          <Segmented label="Company" options={COMPANY_OPTIONS} value={company} onChange={value => setHashParams({ company: value === 'all' ? null : value })} />
          <p className="hint rs-filters__note">
            Load always counts every project a person is on, so an overload shows even when one project is selected.
          </p>
        </section>

        {load.status === 'loading' ? <Skeleton /> : null}
        {load.status === 'error' ? (
          <div className="card rs-state rs-state--error" role="alert">
            <Icon name="triangle-exclamation-point" />
            <p><strong>Resources could not be loaded.</strong> {load.error}</p>
            <button type="button" className="btn btn--primary btn--sm" onClick={load.retry}>
              <Icon name="rotate-ccw" />
              Retry
            </button>
          </div>
        ) : null}
        {load.status !== 'ready' ? null : listed.length === 0 ? (
          <section className="card rs-state" aria-labelledby="rs-empty-title">
            <Icon name="users-round" />
            <h2 id="rs-empty-title" className="rs-state__title">{filtered && manpower.length ? 'No one matches these filters.' : 'No manpower yet.'}</h2>
            <p>
              {filtered && manpower.length
                ? 'Nobody of this company type is assigned to the selected project. Show everyone, or pick another project.'
                : 'Add the in-house and vendor people who work on projects, with their role, skills and hours per day, to plan their assignments and see their load.'}
            </p>
            {filtered && manpower.length ? (
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setHashParams({ project: null, company: null })}>Show everyone</button>
            ) : canManage ? (
              <button type="button" className="btn btn--primary btn--sm" onClick={() => setAdding(true)}>
                <Icon name="user-round-plus" />
                Add person
              </button>
            ) : null}
            <ManpowerForm open={adding} onClose={() => setAdding(false)} manpower={db.manpower} allocations={db.allocations} />
          </section>
        ) : (
          <>
            <section className="rs-stats" aria-label={`Load in the week of ${formatDate(thisWeek)}`}>
              <div className="rs-stat">
                <span className="label-sm">People</span>
                <span className="rs-stat__value">{people.length}</span>
                <span className="hint">{people.filter(m => m.type === 'inhouse').length} in-house, {people.filter(m => m.type === 'vendor').length} vendor</span>
              </div>
              <div className={'rs-stat' + (over ? ' rs-stat--over' : '')}>
                <span className="label-sm">Overloaded</span>
                <span className="rs-stat__value">{over}</span>
                <span className="hint">over 100% this week</span>
              </div>
              <div className={'rs-stat' + (full ? ' rs-stat--full' : '')}>
                <span className="label-sm">Fully booked</span>
                <span className="rs-stat__value">{full}</span>
                <span className="hint">80 to 100% this week</span>
              </div>
              <div className="rs-stat">
                <span className="label-sm">Average load</span>
                <span className="rs-stat__value">{average}%</span>
                <span className="hint">this week, of the people shown</span>
              </div>
            </section>

            {people.length ? (
            <section className="card" aria-labelledby="rs-heat-title">
              <div className="panel-head">
                <div className="panel-head__text">
                  <h2 id="rs-heat-title" className="card-title">Weekly load</h2>
                  <span className="hint">Average load over each week's work days. Hover a cell for the hours.</span>
                </div>
                <ul className="rs-legend" aria-label="Load bands">
                  {Object.entries(LOAD_BANDS).map(([id, b]) => (
                    <li key={id}><span className={`rs-swatch rs-heat--${id}`} aria-hidden="true"></span>{b.label}</li>
                  ))}
                </ul>
              </div>
              <div className="table-scroll" tabIndex={0} aria-label="Weekly load per person">
                <table className="data-table rs-heatmap">
                  <thead>
                    <tr>
                      <th scope="col" className="label-sm">Person</th>
                      {weeks.map(w => (
                        <th key={w} scope="col" className={'label-sm num' + (w === thisWeek ? ' is-now' : '')}>
                          {w === thisWeek ? 'This week' : 'Week of'}
                          <span className="rs-week">{formatShort(w)}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {people.map(m => (
                      <tr key={m.id}>
                        <th scope="row">
                          <span className="rs-person">{m.name}</span>
                          <span className="meta-text">{m.role}</span>
                          <CompanyBadge person={m} />
                        </th>
                        {loads.get(m.id).map((l, i) => (
                          <td key={weeks[i]} className={'num rs-heat' + (l ? ` rs-heat--${l.band}` : ' rs-heat--none') + (weeks[i] === thisWeek ? ' is-now' : '')}
                            title={l ? `${hoursText(l.hours)} of ${hoursText(l.capacity)} over ${l.days} work days${l.peak > l.percent ? `; peaks at ${l.peak}%` : ''}` : 'No work days'}>
                            {l ? <>{l.percent}%<span className="sr-only">, {LOAD_BANDS[l.band].text}</span></> : <><span aria-hidden="true">–</span><span className="sr-only">no work days</span></>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            ) : (
              <section className="card rs-state" aria-labelledby="rs-heat-title">
                <Icon name="user-round-x" />
                <h2 id="rs-heat-title" className="rs-state__title">Everyone shown is inactive.</h2>
                <p>Inactive people have no weekly load. Reactivate someone in the manpower list below, or change the filters.</p>
              </section>
            )}

            <ManpowerTable people={listed} info={info} manpower={manpower} allocations={allocations} />

            <section className="card" aria-labelledby="rs-assign-title">
              <div className="panel-head">
                <div className="panel-head__text">
                  <h2 id="rs-assign-title" className="card-title">Assignments</h2>
                  <span className="hint">Each line takes a share of the person's work days from its start to its end.</span>
                </div>
              </div>
              {shownAllocations.length === 0 ? (
                <p className="rs-empty hint">No assignments for the people shown.</p>
              ) : (
                <div className="table-scroll" tabIndex={0} aria-label="Assignments">
                  <table className="data-table rs-assign">
                    <thead>
                      <tr>
                        <th scope="col" className="label-sm">Person</th>
                        <th scope="col" className="label-sm">Project</th>
                        <th scope="col" className="label-sm">Assigned to</th>
                        <th scope="col" className="label-sm num">Allocation</th>
                        <th scope="col" className="label-sm">Period</th>
                        <th scope="col" className="label-sm">State</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownAllocations.map(a => {
                        const target = targetOf(a.target)
                        const project = projectName(a.projectId)
                        const state = allocationState(a, TODAY)
                        return (
                          <tr key={a.id}>
                            <th scope="row">
                              {manpower.find(m => m.id === a.person)?.name ?? a.person}
                              {listed.find(m => m.id === a.person && !isActive(m)) ? <span className="meta-text rs-sub">Inactive</span> : null}
                            </th>
                            <td>{project ? project.code : a.projectId}</td>
                            <td>
                              <span className="rs-target">
                                <span><span className="meta-text">{target.kind} {target.code}</span> {target.name}</span>
                                {a.note ? <span className="meta-text">{a.note}</span> : null}
                              </span>
                            </td>
                            <td className="num">{a.percent}%</td>
                            <td className="rs-period">{formatDate(a.from)} to {formatDate(a.to)}</td>
                            <td><Tag tone={STATES[state].tone}>{STATES[state].label}</Tag></td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  )
}

/** Placeholder in the shape of the page while it loads: load tiles, then the heatmap. */
function Skeleton() {
  return (
    <div className="rs-skeleton" aria-busy="true" aria-label="Loading resources">
      <div className="rs-stats" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="rs-stat">
            <span className="skeleton" style={{ width: 72, height: 10 }}></span>
            <span className="skeleton" style={{ width: 48, height: 22 }}></span>
            <span className="skeleton" style={{ width: 110, height: 10 }}></span>
          </div>
        ))}
      </div>
      <div className="card rs-skeleton__rows" aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="rs-skeleton__row">
            <span className="skeleton" style={{ width: 160, height: 12 }}></span>
            <span className="skeleton" style={{ width: `${40 + (i % 3) * 15}%`, height: 12 }}></span>
          </div>
        ))}
      </div>
    </div>
  )
}
