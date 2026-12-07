import { useMemo, useState } from 'react'
import Avatar from '../../components/ui/Avatar.jsx'
import Icon from '../../components/ui/Icon.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { COMPANY_TYPES } from '../../data/resources.js'
import { LOAD_BANDS } from '../../lib/resources.js'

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

/**
 * Master manpower list (PRD Module 4): name, role, company (in-house or vendor), skills, hours per
 * day, and how busy each person is this week. Search covers name, role, company and skills.
 */
export default function ManpowerTable({ people, info }) {
  const [query, setQuery] = useState('')
  const [skill, setSkill] = useState('')
  const [sort, setSort] = useState({ key: 'company', dir: 'asc' })
  const skills = useMemo(() => [...new Set(people.flatMap(m => m.skills))].sort((x, y) => x.localeCompare(y)), [people])
  const activeSkill = skills.includes(skill) ? skill : ''

  const q = query.trim().toLowerCase()
  const rows = people
    .filter(m => !activeSkill || m.skills.includes(activeSkill))
    .filter(m => !q || [m.name, m.role, m.company, COMPANY_TYPES[m.type].label, ...m.skills].some(t => t.toLowerCase().includes(q)))
    .sort((x, y) => {
      const a = SORTS[sort.key](x, info.get(x.id))
      const b = SORTS[sort.key](y, info.get(y.id))
      const order = typeof a === 'number' ? a - b : String(a).localeCompare(String(b))
      return (sort.dir === 'asc' ? order : -order) || x.name.localeCompare(y.name)
    })
  const filtered = Boolean(q || activeSkill)
  const onSort = key => setSort(s => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }))
  const clear = () => {
    setQuery('')
    setSkill('')
  }
  const vendors = new Set(people.filter(m => m.type === 'vendor').map(m => m.company))

  return (
    <section className="card" aria-labelledby="rs-people-title">
      <div className="panel-head">
        <div className="panel-head__text">
          <h2 id="rs-people-title" className="card-title">Manpower</h2>
          <span className="hint">
            {people.filter(m => m.type === 'inhouse').length} in-house and {people.length - people.filter(m => m.type === 'inhouse').length} from {vendors.size} {vendors.size === 1 ? 'vendor' : 'vendors'}, with what they can do and the hours they work per day.
          </span>
        </div>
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
        <span className="hint" aria-live="polite">{filtered ? `${rows.length} of ${people.length} people` : `${people.length} people`}</span>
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
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="rs-norows">
                  No one matches {q ? `"${query.trim()}"` : ''}{q && activeSkill ? ' with ' : ''}{activeSkill ? `the skill ${activeSkill}` : ''}.{' '}
                  <button type="button" className="link-btn" onClick={clear}>Clear the search</button>
                </td>
              </tr>
            ) : rows.map(m => {
              const { load, active, upcoming } = info.get(m.id)
              return (
                <tr key={m.id}>
                  <th scope="row">
                    <span className="rs-who">
                      <Avatar name={m.name} size="sm" />
                      <span>
                        <span className="rs-person">{m.name}</span>
                        <span className="meta-text">{m.role}</span>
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
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
