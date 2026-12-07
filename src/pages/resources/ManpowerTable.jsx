import { useMemo, useState } from 'react'
import Avatar from '../../components/ui/Avatar.jsx'
import Icon from '../../components/ui/Icon.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { SendButton, useSend } from '../../components/ui/useSend.jsx'
import { COMPANY_TYPES } from '../../data/resources.js'
import { formatShort } from '../../lib/dates.js'
import { useRole } from '../../lib/permissions.js'
import { LOAD_BANDS, OVERLOAD_LOOKAHEAD_WEEKS, isActive } from '../../lib/resources.js'
import { canManageManpower, setManpowerActive } from '../../store/actions.js'
import ManpowerForm from './ManpowerForm.jsx'

/** Who a person works for: in-house (the DX team) or a vendor, with the company's name. */
export function CompanyBadge({ person }) {
  const type = COMPANY_TYPES[person.type]
  return (
    <span className={`rs-badge rs-badge--${person.type}`}>
      <Icon name={person.type === 'vendor' ? 'briefcase-business' : 'building-complex'} />
      <span className="rs-badge__type">{type.label}</span>
      <span className="rs-badge__name">{person.company}</span>
    </span>
  )
}

function SortHeader({ label, sortKey, sort, onSort, className }) {
  const state = sort.key === sortKey ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'
  return (
    <th scope="col" className={['label-sm', className].filter(Boolean).join(' ')} aria-sort={state}>
      <button type="button" className="sort-btn" onClick={() => onSort(sortKey)}>
        {label}
        <Icon name={state === 'ascending' ? 'arrow-up' : state === 'descending' ? 'arrow-down' : 'arrow-up-down'} />
      </button>
    </th>
  )
}

const SORTS = {
  name: m => m.name,
  company: m => `${m.type === 'inhouse' ? 0 : 1}${m.company}${m.name}`,
  capacity: m => m.hoursPerDay,
  assignments: (m, info) => info.active,
  load: (m, info) => info.load?.percent ?? -1,
}

/** Brings an inactive person back from their row; the button says so while it saves. */
function ReactivateButton({ person }) {
  const send = useSend(`manpower:reactivate:${person.id}`)
  return (
    <>
      <SendButton send={send} type="button" className="btn btn--ghost btn--sm" icon="user-round-check" label={send.error ? 'Try again' : 'Reactivate'} busyLabel="Reactivating…"
        onClick={() => send.run(() => setManpowerActive(person.id, true))} />
      {send.error ? <span className="field__error rs-rowerror" role="alert">Not reactivated. {send.error}</span> : null}
    </>
  )
}

/**
 * Master manpower list (PRD Module 4): name, role, company (in-house or vendor), skills, hours per
 * day, and how busy each person is this week. Search covers name, role, company and skills. A PM or
 * admin adds, changes and deactivates people here; inactive people show only on request.
 * `people` are the people the page filters let through, inactive ones included; `manpower` is
 * everyone (for the duplicate name check).
 */
export default function ManpowerTable({ people, info, manpower, allocations, onOpenPerson }) {
  const role = useRole()
  const canManage = canManageManpower(role.id)
  const [query, setQuery] = useState('')
  const [skill, setSkill] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [overOnly, setOverOnly] = useState(false)
  const [sort, setSort] = useState({ key: 'company', dir: 'asc' })
  // Which person the side panel edits: null when closed, 'new' to add someone.
  const [editing, setEditing] = useState(null)
  const inactive = people.filter(m => !isActive(m)).length
  const overloaded = people.filter(m => info.get(m.id)?.ahead).length
  const listed = (showInactive ? people : people.filter(isActive)).filter(m => !overOnly || info.get(m.id)?.ahead)
  const current = people.filter(isActive)
  const skills = useMemo(() => [...new Set(listed.flatMap(m => m.skills))].sort((x, y) => x.localeCompare(y)), [listed])
  const activeSkill = skills.includes(skill) ? skill : ''

  const q = query.trim().toLowerCase()
  const rows = listed
    .filter(m => !activeSkill || m.skills.includes(activeSkill))
    .filter(m => !q || [m.name, m.role, m.company, COMPANY_TYPES[m.type].label, ...m.skills].some(t => t.toLowerCase().includes(q)))
    .sort((x, y) => {
      const a = SORTS[sort.key](x, info.get(x.id))
      const b = SORTS[sort.key](y, info.get(y.id))
      const order = typeof a === 'number' ? a - b : String(a).localeCompare(String(b))
      return (sort.dir === 'asc' ? order : -order) || x.name.localeCompare(y.name)
    })
  const filtered = Boolean(q || activeSkill || overOnly)
  const editPerson = editing && editing !== 'new' ? manpower.find(m => m.id === editing) : null
  const onSort = key => setSort(s => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }))
  const clear = () => {
    setQuery('')
    setSkill('')
    setOverOnly(false)
  }
  const vendors = new Set(current.filter(m => m.type === 'vendor').map(m => m.company))
  const inhouse = current.filter(m => m.type === 'inhouse').length
  const columns = canManage ? 7 : 6

  return (
    <section className="card" aria-labelledby="rs-people-title">
      <div className="panel-head">
        <div className="panel-head__text">
          <h2 id="rs-people-title" className="card-title">Manpower</h2>
          <span className="hint">
            {inhouse} in-house and {current.length - inhouse} from {vendors.size} {vendors.size === 1 ? 'vendor' : 'vendors'}, with what they can do and the hours they work per day.
          </span>
        </div>
        {canManage ? (
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setEditing('new')}>
            <Icon name="user-round-plus" />
            Add person
          </button>
        ) : null}
      </div>

      <div className="rs-tablebar" role="search" aria-label="Find people">
        <label className="search-field rs-tablebar__search">
          <Icon name="search" />
          <input type="search" placeholder="Name, role, company, skill" aria-label="Search manpower" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <select className="select-field" aria-label="Filter by skill" value={activeSkill} onChange={e => setSkill(e.target.value)}>
          <option value="">All skills</option>
          {skills.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        {overloaded || overOnly ? (
          <label className="rs-check">
            <input type="checkbox" checked={overOnly} onChange={e => setOverOnly(e.target.checked)} />
            Overloaded in the next {OVERLOAD_LOOKAHEAD_WEEKS} weeks ({overloaded})
          </label>
        ) : null}
        {inactive ? (
          <label className="rs-check">
            <input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} />
            Show inactive ({inactive})
          </label>
        ) : null}
        <span className="hint" aria-live="polite">{filtered ? `${rows.length} of ${listed.length} people` : `${listed.length} people`}</span>
        {filtered ? (
          <button type="button" className="btn btn--ghost btn--sm" onClick={clear}>
            <Icon name="x" />
            Clear
          </button>
        ) : null}
      </div>

      <div className="table-scroll" tabIndex={0} aria-label="Manpower">
        <table className="data-table rs-people">
          <thead>
            <tr>
              <SortHeader label="Name" sortKey="name" sort={sort} onSort={onSort} />
              <SortHeader label="Company" sortKey="company" sort={sort} onSort={onSort} />
              <th scope="col" className="label-sm">Skills</th>
              <SortHeader label="Capacity" sortKey="capacity" sort={sort} onSort={onSort} className="num" />
              <SortHeader label="Assignments" sortKey="assignments" sort={sort} onSort={onSort} className="num" />
              <SortHeader label="This week" sortKey="load" sort={sort} onSort={onSort} className="num" />
              {canManage ? <th scope="col" className="label-sm"><span className="sr-only">Actions</span></th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns} className="rs-norows">
                  No one {overOnly ? 'overloaded ' : ''}matches {q ? `"${query.trim()}"` : ''}{q && activeSkill ? ' with ' : ''}{activeSkill ? `the skill ${activeSkill}` : ''}{!q && !activeSkill ? 'these filters' : ''}.{' '}
                  <button type="button" className="link-btn" onClick={clear}>Clear the search</button>
                </td>
              </tr>
            ) : rows.map(m => {
              const { load, active, upcoming } = info.get(m.id)
              const on = isActive(m)
              const ahead = info.get(m.id).ahead
              return (
                <tr key={m.id} className={[on ? null : 'is-inactive', ahead?.now ? 'is-over' : null].filter(Boolean).join(' ') || undefined}>
                  <th scope="row">
                    <span className="rs-who">
                      <Avatar name={m.name} size="sm" />
                      <span>
                        <span className="rs-person-line">
                          <button type="button" className="rs-person rs-person-link" onClick={() => onOpenPerson(m.id)}>{m.name}</button>
                          {ahead ? (
                            <span className={'rs-overflag' + (ahead.now ? ' is-now' : '')} title={ahead.now ? 'Over 100% this week' : `Over 100% from ${formatShort(ahead.first)}`}>
                              <Icon name="triangle-alert" />
                              <span className="sr-only">{ahead.now ? 'Overloaded this week' : `Overloaded from ${formatShort(ahead.first)}`}</span>
                            </span>
                          ) : null}
                        </span>
                        <span className="meta-text">{m.role}</span>
                        {on ? null : (
                          <span className="rs-inactive" title={m.inactiveReason ?? undefined}>
                            <Tag tone="neutral">Inactive</Tag>
                            <span className="meta-text">since {formatShort(m.inactiveSince)}</span>
                          </span>
                        )}
                      </span>
                    </span>
                  </th>
                  <td><CompanyBadge person={m} /></td>
                  <td>
                    <ul className="rs-skills" aria-label={`Skills of ${m.name}`}>
                      {m.skills.map(s => <li key={s} className={s === activeSkill ? 'is-match' : undefined}>{s}</li>)}
                    </ul>
                  </td>
                  <td className="num">
                    {m.hoursPerDay} h/day
                    <span className="meta-text rs-sub">{m.hoursPerDay * 5} h/week</span>
                  </td>
                  <td className="num">
                    {active} active
                    {upcoming ? <span className="meta-text rs-sub">{upcoming} upcoming</span> : null}
                  </td>
                  <td className="num">
                    {load ? (
                      <Tag tone={LOAD_BANDS[load.band].tone}>
                        {load.percent}%<span className="sr-only">, {LOAD_BANDS[load.band].text}</span>
                      </Tag>
                    ) : '–'}
                    {ahead ? (
                      <span className="meta-text rs-sub rs-overnote">
                        {ahead.now
                          ? `${ahead.days.length} ${ahead.days.length === 1 ? 'day' : 'days'} over to ${formatShort(ahead.last)}, peak ${ahead.peak}%`
                          : `Over from ${formatShort(ahead.first)}, peak ${ahead.peak}%`}
                      </span>
                    ) : null}
                  </td>
                  {canManage ? (
                    <td className="rs-actions">
                      <span className="action-row">
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(m.id)} aria-label={`Edit ${m.name}`}>
                          <Icon name="pencil" />
                          Edit
                        </button>
                        {on ? null : <ReactivateButton person={m} />}
                      </span>
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <ManpowerForm open={Boolean(editing) && (editing === 'new' || Boolean(editPerson))} onClose={() => setEditing(null)} person={editPerson} manpower={manpower} allocations={allocations} />
    </section>
  )
}
