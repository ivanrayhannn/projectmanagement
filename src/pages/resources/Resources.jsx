import { useEffect, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { COMPANY_TYPES } from '../../data/resources.js'
import { TODAY, formatDate, weekStart } from '../../lib/dates.js'
import { mockMode, useMockLoad } from '../../lib/mockApi.js'
import { allocationState, companiesByType, filterManpower, isActive, overloadAhead, weekLoad } from '../../lib/resources.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { toast, useDb } from '../../store/db.js'
import { useRole } from '../../lib/permissions.js'
import { canManageManpower } from '../../store/actions.js'
import AllocationForm from './AllocationForm.jsx'
import Heatmap from './Heatmap.jsx'
import ManpowerForm from './ManpowerForm.jsx'
import PersonPanel from './PersonPanel.jsx'
import WeekPanel from './WeekPanel.jsx'
import ManpowerTable from './ManpowerTable.jsx'
import './resources.css'

const STATES = { active: { label: 'Active', tone: 'positive' }, upcoming: { label: 'Upcoming', tone: 'info' }, ended: { label: 'Ended', tone: 'neutral' } }
const COMPANY_OPTIONS = [
  { value: 'all', label: 'Everyone' },
  { value: 'inhouse', label: 'In-house' },
  { value: 'vendor', label: 'Vendor' },
]

/** Route "/resources": master manpower, who is assigned to what, and the weekly load heatmap. */
export default function Resources() {
  const db = useDb()
  const canManage = canManageManpower(useRole().id)
  const [adding, setAdding] = useState(false)
  // Which assignment the side panel edits: null when closed, 'new' to assign people.
  const [allocating, setAllocating] = useState(null)
  // A new assignment started from a person's panel starts with that person.
  const [assignFor, setAssignFor] = useState(null)
  const { params } = useHashRoute()
  const mock = mockMode(params)
  const manpower = mock === 'empty' ? [] : db.manpower
  const allocations = mock === 'empty' ? [] : db.allocations
  const projects = db.projects.filter(p => db.allocations.some(a => a.projectId === p.id))
  const projectId = projects.some(p => p.id === params.get('project')) ? params.get('project') : 'all'
  // `company` in the URL is the company type (in-house or vendor); `org` is one company by name.
  const company = COMPANY_TYPES[params.get('company')] ? params.get('company') : 'all'
  const companies = companiesByType(manpower)
  const orgs = company === 'all' ? [...companies.inhouse, ...companies.vendor] : companies[company]
  const org = orgs.includes(params.get('org')) ? params.get('org') : 'all'
  const roles = [...new Set(manpower.map(m => m.role))].sort((x, y) => x.localeCompare(y))
  const role = roles.includes(params.get('role')) ? params.get('role') : 'all'
  // The person whose held items are open in the side panel (?person=id), once the page has loaded.
  const personParam = params.get('person')
  const load = useMockLoad(`resources:${projectId}:${company}:${org}:${role}`, mock)
  const openPerson = load.status === 'ready' ? manpower.find(m => m.id === personParam) ?? null : null
  // The heatmap cell open in the week panel (?cell=person:monday); a date that is not a Monday is ignored.
  const cellParam = params.get('cell')
  const [cellId, cellMonday] = (cellParam ?? '').split(':')
  const cellPerson = load.status === 'ready' && /^\d{4}-\d{2}-\d{2}$/.test(cellMonday ?? '') && weekStart(cellMonday) === cellMonday ? manpower.find(m => m.id === cellId) ?? null : null
  const unknownLink = load.status === 'ready' && ((personParam && !openPerson) || (cellParam && !cellPerson))
  useEffect(() => {
    if (!unknownLink) return
    setHashParams({ person: null, cell: null })
    toast('That link points to no one in the manpower list, or to a day that is not a Monday', 'warning')
  }, [unknownLink])

  // Everyone the filters let through, inactive people included (the manpower table can show them);
  // the load tiles and heatmap count active people only.
  const listed = filterManpower(manpower, allocations, { projectId, type: company, company: org, role })
  const people = listed.filter(isActive)
  const thisWeek = weekStart(TODAY)
  const loads = new Map(listed.map(m => [m.id, weekLoad(allocations, m, thisWeek)]))
  const now = people.map(m => loads.get(m.id)).filter(Boolean)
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
      load: loads.get(m.id),
      ahead: isActive(m) ? overloadAhead(allocations, m, TODAY) : null,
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
  // The filters that are on, each with what removing it means; the empty state lists them.
  const selectedProject = db.projects.find(p => p.id === projectId)
  const activeFilters = [
    projectId !== 'all' && { key: 'project', label: `Project ${selectedProject?.code ?? projectId}`, clear: { project: null } },
    company !== 'all' && { key: 'company', label: COMPANY_TYPES[company].label, clear: { company: null } },
    org !== 'all' && { key: 'org', label: org, clear: { org: null } },
    role !== 'all' && { key: 'role', label: role, clear: { role: null } },
  ].filter(Boolean)
  const filtered = activeFilters.length > 0
  const clearAll = () => setHashParams({ project: null, company: null, org: null, role: null })
  // A filter that leaves people is worth suggesting: how many would show without each one.
  const without = f => filterManpower(manpower, allocations, {
    projectId: f.key === 'project' ? 'all' : projectId,
    type: f.key === 'company' ? 'all' : company,
    company: f.key === 'org' ? 'all' : org,
    role: f.key === 'role' ? 'all' : role,
  }).length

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
          <label className="rs-field">
            <span className="label-sm">Role</span>
            <select className="select-field" value={role} onChange={e => setHashParams({ role: e.target.value === 'all' ? null : e.target.value })}>
              <option value="all">All roles</option>
              {roles.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <Segmented label="Company type" options={COMPANY_OPTIONS} value={company} onChange={value => setHashParams({ company: value === 'all' ? null : value })} />
          <label className="rs-field">
            <span className="label-sm">Company</span>
            <select className="select-field" value={org} onChange={e => setHashParams({ org: e.target.value === 'all' ? null : e.target.value })}>
              <option value="all">{company === 'vendor' ? 'All vendors' : 'All companies'}</option>
              {Object.entries(companies).filter(([type, list]) => (company === 'all' || company === type) && list.length).map(([type, list]) => (
                <optgroup key={type} label={COMPANY_TYPES[type].label}>
                  {list.map(c => <option key={c} value={c}>{c}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="rs-filters__end">
            <span className="hint" aria-live="polite">
              {load.status === 'ready' && manpower.length ? (filtered ? `${listed.length} of ${manpower.length} people` : `${manpower.length} people`) : ''}
            </span>
            {filtered ? (
              <button type="button" className="btn btn--ghost btn--sm" onClick={clearAll}>
                <Icon name="x" />
                Clear filters
              </button>
            ) : null}
          </div>
          <p className="hint rs-filters__note">
            Load always counts every project a person is on, so an overload shows even when one project is selected.
          </p>
        </section>

        {load.status === 'loading' ? <Skeleton /> : null}
        {load.status === 'error' ? (
          <div className="card rs-state rs-state--error" role="alert">
            <Icon name="triangle-exclamation-point" />
            <p><strong>Resources could not be loaded.</strong> {load.error} Your filters are kept; try again.</p>
            <button type="button" className="btn btn--primary btn--sm" onClick={load.retry}>
              <Icon name="rotate-ccw" />
              Retry
            </button>
          </div>
        ) : null}
        {load.status !== 'ready' ? null : listed.length === 0 ? (
          <section className="card rs-state" aria-labelledby="rs-empty-title">
            <Icon name={filtered && manpower.length ? 'filter' : 'users-round'} />
            <h2 id="rs-empty-title" className="rs-state__title">{filtered && manpower.length ? 'No one matches these filters.' : 'No manpower yet.'}</h2>
            <p>
              {filtered && manpower.length
                ? 'Nobody fits all of the filters below together. Remove one to widen the list.'
                : canManage
                  ? 'Add the in-house and vendor people who work on projects, with their role, skills and hours per day, to plan their assignments and see their load.'
                  : 'A PM or an admin adds the in-house and vendor people who work on projects. Their load shows here once they are listed.'}
            </p>
            {filtered && manpower.length ? (
              <>
                <ul className="rs-chips" aria-label="Filters on">
                  {activeFilters.map(f => (
                    <li key={f.key}>
                      <button type="button" className="rs-chip" onClick={() => setHashParams(f.clear)} aria-label={`Remove filter ${f.label}, shows ${without(f)} ${without(f) === 1 ? 'person' : 'people'}`}>
                        {f.label}
                        <span className="rs-chip__count">{without(f)}</span>
                        <Icon name="x" />
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="hint">The number on each filter is how many people show without it.</p>
                <button type="button" className="btn btn--secondary btn--sm" onClick={clearAll}>Show everyone</button>
              </>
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
                <span className="rs-stat__value">{now.length ? `${average}%` : '–'}</span>
                <span className="hint">this week, of the people shown</span>
              </div>
            </section>

            {people.length ? (
              <Heatmap people={people} allocations={allocations} thisWeek={thisWeek} params={params} openCell={cellParam}
                onOpenPerson={id => setHashParams({ person: id })} onOpenCell={(id, monday) => setHashParams({ cell: `${id}:${monday}` })} />
            ) : (
              <section className="card rs-state" aria-labelledby="rs-heat-title">
                <Icon name="user-round-x" />
                <h2 id="rs-heat-title" className="rs-state__title">Everyone shown is inactive.</h2>
                <p>Inactive people have no weekly load. Reactivate someone in the manpower list below, or change the filters.</p>
              </section>
            )}

            <ManpowerTable people={listed} info={info} manpower={manpower} allocations={allocations} onOpenPerson={id => setHashParams({ person: id })} />

            <section className="card" aria-labelledby="rs-assign-title">
              <div className="panel-head">
                <div className="panel-head__text">
                  <h2 id="rs-assign-title" className="card-title">Assignments</h2>
                  <span className="hint">Each line takes a share of the person's work days from its start to its end.</span>
                </div>
                {canManage ? (
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => setAllocating('new')}>
                    <Icon name="plus" />
                    Assign people
                  </button>
                ) : null}
              </div>
              {shownAllocations.length === 0 ? (
                <div className="rs-empty rs-empty--assign">
                  <p className="hint">
                    {projectId !== 'all'
                      ? `No assignments on ${selectedProject?.code ?? 'this project'} for the people shown.`
                      : 'No assignments for the people shown yet. An assignment gives a person a share of their work days on a function or task, and fills the heatmap.'}
                  </p>
                  {canManage ? (
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => setAllocating('new')}>
                      <Icon name="plus" />
                      Assign people
                    </button>
                  ) : null}
                </div>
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
                        {canManage ? <th scope="col" className="label-sm"><span className="sr-only">Actions</span></th> : null}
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
                            <td>
                              <Tag tone={STATES[state].tone}>{STATES[state].label}</Tag>
                              {a.overload ? (
                                <span className="meta-text rs-sub rs-ack" title={a.overload.reason ?? undefined}>
                                  Over 100% accepted{a.overload.reason ? `: ${a.overload.reason}` : ''}
                                </span>
                              ) : null}
                            </td>
                            {canManage ? (
                              <td className="rs-actions">
                                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAllocating(a.id)} aria-label={`Edit ${a.id}`}>
                                  <Icon name="pencil" />
                                  Edit
                                </button>
                              </td>
                            ) : null}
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
        {load.status === 'ready' ? (
          <>
            <WeekPanel person={cellPerson} monday={cellPerson ? cellMonday : null} db={db} thisWeek={thisWeek} canManage={canManage}
              onClose={() => setHashParams({ cell: null })} onWeek={monday => setHashParams({ cell: `${cellPerson.id}:${monday}` })}
              onOpenPerson={id => setHashParams({ cell: null, person: id })} onEditAllocation={id => setAllocating(id)} />
            <PersonPanel person={openPerson} db={db} today={TODAY} canManage={canManage} onClose={() => setHashParams({ person: null })}
              onAssign={id => { setAssignFor(id); setAllocating('new') }} onEditAllocation={id => setAllocating(id)} />
            <AllocationForm open={Boolean(allocating) && (allocating === 'new' || db.allocations.some(a => a.id === allocating))} onClose={() => { setAllocating(null); setAssignFor(null) }}
              allocation={allocating && allocating !== 'new' ? db.allocations.find(a => a.id === allocating) : null} projectId={projectId} person={assignFor} db={db} today={TODAY} />
          </>
        ) : null}
      </div>
    </main>
  )
}

/** Placeholder in the shape of the page while it loads: load tiles, the heatmap grid, the people list. */
function Skeleton() {
  const cells = 8
  return (
    <div className="rs-skeleton" role="status" aria-busy="true" aria-label="Loading resources">
      <div className="rs-stats" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="rs-stat">
            <span className="skeleton" style={{ width: 72, height: 10 }}></span>
            <span className="skeleton" style={{ width: 48, height: 22 }}></span>
            <span className="skeleton" style={{ width: 110, height: 10 }}></span>
          </div>
        ))}
      </div>
      <div className="card rs-skeleton__card" aria-hidden="true">
        <div className="rs-skeleton__head">
          <span className="skeleton" style={{ width: 120, height: 14 }}></span>
          <span className="skeleton" style={{ width: 280, height: 10 }}></span>
        </div>
        <div className="rs-skeleton__grid" style={{ '--cells': cells }}>
          {Array.from({ length: 6 }, (_, r) => (
            <div key={r} className="rs-skeleton__gridrow">
              <span className="rs-skeleton__who">
                <span className="skeleton" style={{ width: 120 + (r % 3) * 16, height: 12 }}></span>
                <span className="skeleton" style={{ width: 90, height: 10 }}></span>
              </span>
              {Array.from({ length: cells }, (_, c) => <span key={c} className="skeleton rs-skeleton__cell"></span>)}
            </div>
          ))}
        </div>
      </div>
      <div className="card rs-skeleton__card" aria-hidden="true">
        <div className="rs-skeleton__head">
          <span className="skeleton" style={{ width: 100, height: 14 }}></span>
          <span className="skeleton" style={{ width: 320, height: 10 }}></span>
        </div>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="rs-skeleton__row">
            <span className="skeleton" style={{ width: 160, height: 12 }}></span>
            <span className="skeleton" style={{ width: `${40 + (i % 3) * 15}%`, height: 12 }}></span>
          </div>
        ))}
      </div>
      <span className="sr-only">Loading manpower and load…</span>
    </div>
  )
}
