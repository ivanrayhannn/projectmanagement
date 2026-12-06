import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { FormModal, Field } from '../../components/ui/Modal.jsx'
import { STAKEHOLDER_ROLES } from '../../data/stakeholders.js'
import { useDb } from '../../store/db.js'
import { deleteDepartment, deleteStakeholder, saveDepartment, saveStakeholder } from '../../store/actions.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import './stakeholders.css'

const ROLE_TONE = { 'Decision maker': 'brand', 'Process owner': 'info', 'Key user': 'positive', 'Technical PIC': 'warning', Informed: 'neutral' }

/** Department select grouped by organisation: this is where a stakeholder is mapped. */
export function DepartmentSelect({ departments, name = 'departmentId', defaultValue, required = true }) {
  const orgs = [...new Set(departments.map(d => d.organisation))]
  return (
    <select className="input" name={name} defaultValue={defaultValue ?? ''} required={required}>
      <option value="" disabled>Choose a department</option>
      {orgs.map(org => (
        <optgroup key={org} label={org}>
          {departments.filter(d => d.organisation === org).map(d => <option key={d.id} value={d.id}>{d.code} · {d.name}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

/** Route "/stakeholders": master data. Departments and the stakeholders mapped to them, used by meetings. */
export default function Stakeholders() {
  const db = useDb()
  const { params } = useHashRoute()
  const view = params.get('view') ?? 'mapping'
  const org = params.get('org') ?? 'all'
  const [query, setQuery] = useState('')
  const [editDept, setEditDept] = useState(null) // { id? } — id null = new
  const [editPerson, setEditPerson] = useState(null) // { id?, departmentId? }

  const orgs = [...new Set(db.departments.map(d => d.organisation))]
  const departments = db.departments.filter(d => org === 'all' || d.organisation === org)
  const deptById = Object.fromEntries(db.departments.map(d => [d.id, d]))
  const meetingsOf = id => db.meetings.filter(m => m.stakeholderIds.includes(id)).length
  const q = query.trim().toLowerCase()
  const matches = s => !q || `${s.name} ${s.position} ${s.email} ${deptById[s.departmentId]?.name ?? ''}`.toLowerCase().includes(q)
  const people = db.stakeholders.filter(s => (org === 'all' || deptById[s.departmentId]?.organisation === org) && matches(s))
  const unmapped = db.stakeholders.filter(s => !deptById[s.departmentId])

  const dept = editDept?.id ? deptById[editDept.id] : null
  const person = editPerson?.id ? db.stakeholders.find(s => s.id === editPerson.id) : null

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Master data"
          eyebrowIcon="building-2"
          title="Stakeholders & Departments"
          summary={`${db.departments.length} departments · ${db.stakeholders.length} stakeholders · each stakeholder is mapped to one department; meetings invite by department`}
          actions={
            <>
              <button type="button" className="btn btn--secondary" onClick={() => setEditDept({ id: null })}>
                <Icon name="building-2" />
                New department
              </button>
              <button type="button" className="btn btn--primary" onClick={() => setEditPerson({ id: null })}>
                <Icon name="plus" />
                New stakeholder
              </button>
            </>
          }
        />

        <div className="sh-toolbar">
          <Segmented
            label="View"
            options={[{ value: 'mapping', label: 'Mapping by department', count: departments.length }, { value: 'list', label: 'Stakeholder list', count: people.length }]}
            value={view}
            onChange={value => setHashParams({ view: value === 'mapping' ? null : value })}
          />
          <div className="sh-toolbar__filters">
            <select className="select-field" aria-label="Organisation" value={org} onChange={e => setHashParams({ org: e.target.value === 'all' ? null : e.target.value })}>
              <option value="all">All organisations</option>
              {orgs.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
            <label className="search-field">
              <Icon name="search" />
              <span className="sr-only">Search stakeholders</span>
              <input type="search" placeholder="Search name, position, email" value={query} onChange={e => setQuery(e.target.value)} />
            </label>
          </div>
        </div>

        {unmapped.length ? <p className="hint sh-warn"><Icon name="triangle-alert" /> {unmapped.length} stakeholders have no department. Edit them to map a department.</p> : null}

        {view === 'mapping' ? (
          <section className="sh-grid" aria-label="Departments and their stakeholders">
            {departments.map(d => {
              const members = db.stakeholders.filter(s => s.departmentId === d.id && matches(s))
              const head = db.stakeholders.find(s => s.id === d.head)
              const meetings = db.meetings.filter(m => m.departmentIds.includes(d.id)).length
              return (
                <article key={d.id} className="sh-dept card" aria-labelledby={`dept-${d.id}`}>
                  <header className="sh-dept__head">
                    <span className="sh-dept__code mono-faint">{d.code}</span>
                    <div className="sh-dept__titles">
                      <h2 id={`dept-${d.id}`} className="card-title">{d.name}</h2>
                      <span className="hint">{d.organisation}{head ? ` · Head: ${head.name}` : ''}</span>
                    </div>
                    <button type="button" className="icon-btn" aria-label={`Edit ${d.name}`} onClick={() => setEditDept({ id: d.id })}>
                      <Icon name="pencil" />
                    </button>
                  </header>
                  <ul className="sh-members">
                    {members.map(s => (
                      <li key={s.id}>
                        <button type="button" className="sh-member" onClick={() => setEditPerson({ id: s.id })}>
                          <Avatar name={s.name} size="sm" />
                          <span className="sh-member__text">
                            <strong>{s.name}</strong>
                            <span className="mono-faint">{s.position}</span>
                          </span>
                          <Tag tone={ROLE_TONE[s.role] ?? 'neutral'}>{s.role}</Tag>
                        </button>
                      </li>
                    ))}
                    {members.length === 0 ? <li className="hint">{q ? 'No match in this department.' : 'No stakeholders mapped yet.'}</li> : null}
                  </ul>
                  <footer className="sh-dept__foot">
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditPerson({ id: null, departmentId: d.id })}>
                      <Icon name="plus" />
                      Add stakeholder
                    </button>
                    <a className="link-chip" href={`#/meetings?department=${d.id}`}>
                      <Icon name="calendar-clock" />
                      <span>{meetings} {meetings === 1 ? 'meeting' : 'meetings'}</span>
                    </a>
                  </footer>
                </article>
              )
            })}
            {departments.length === 0 ? <p className="empty">No departments for this organisation.</p> : null}
          </section>
        ) : (
          <section className="card sh-list" aria-label="Stakeholder list">
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col" className="label-mono">Stakeholder</th>
                    <th scope="col" className="label-mono">Position</th>
                    <th scope="col" className="label-mono">Department</th>
                    <th scope="col" className="label-mono">Organisation</th>
                    <th scope="col" className="label-mono">Role</th>
                    <th scope="col" className="label-mono num">Meetings</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {people.length === 0 ? <tr><td colSpan={7} className="empty">No stakeholders match.</td></tr> : null}
                  {people.map(s => {
                    const d = deptById[s.departmentId]
                    return (
                      <tr key={s.id}>
                        <td>
                          <span className="sh-person">
                            <Avatar name={s.name} size="sm" />
                            <span className="sh-member__text">
                              <strong>{s.name}</strong>
                              <span className="mono-faint">{s.email}</span>
                            </span>
                          </span>
                        </td>
                        <td>{s.position}</td>
                        <td>{d ? <span><span className="mono-faint">{d.code}</span> {d.name}</span> : <Tag tone="warning">Not mapped</Tag>}</td>
                        <td>{d?.organisation ?? '—'}</td>
                        <td><Tag tone={ROLE_TONE[s.role] ?? 'neutral'}>{s.role}</Tag></td>
                        <td className="num mono">{meetingsOf(s.id)}</td>
                        <td>
                          <span className="row-actions">
                            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditPerson({ id: s.id })}>
                              <Icon name="pencil" />
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn--ghost btn--sm"
                              aria-label={`Delete ${s.name}`}
                              onClick={() => { if (window.confirm(`Delete ${s.name}?`)) deleteStakeholder(s.id) }}
                            >
                              <Icon name="trash-2" />
                            </button>
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      <FormModal
        open={Boolean(editDept)}
        onClose={() => setEditDept(null)}
        eyebrow="Master data · Department"
        title={dept ? `Edit ${dept.name}` : 'New department'}
        submitLabel={dept ? 'Save department' : 'Add department'}
        onSubmit={values => {
          saveDepartment(dept?.id ?? null, { code: values.code.toUpperCase(), name: values.name, organisation: values.organisation, ...(dept ? { head: values.head } : {}) })
        }}
      >
        <Field label="Code">
          <input className="input" name="code" required maxLength={8} defaultValue={dept?.code} placeholder="e.g. FIN" />
        </Field>
        <Field label="Department name">
          <input className="input" name="name" required defaultValue={dept?.name} placeholder="e.g. Finance & Accounting" />
        </Field>
        <Field label="Organisation" wide hint="Client company, vendor or Internal">
          <input className="input" name="organisation" required list="sh-orgs" defaultValue={dept?.organisation ?? (org !== 'all' ? org : '')} />
        </Field>
        <datalist id="sh-orgs">{orgs.map(o => <option key={o} value={o} />)}</datalist>
        {dept ? (
          <Field label="Head of department" wide>
            <select className="input" name="head" defaultValue={dept.head ?? ''}>
              <option value="">Not set</option>
              {db.stakeholders.filter(s => s.departmentId === dept.id).map(s => <option key={s.id} value={s.id}>{s.name} · {s.position}</option>)}
            </select>
          </Field>
        ) : null}
        {dept ? (
          <div className="form__note sh-danger">
            <span>Delete is only possible when no stakeholder or meeting uses this department.</span>
            <button type="button" className="btn btn--danger btn--sm" onClick={() => { if (window.confirm(`Delete ${dept.name}?`) && deleteDepartment(dept.id)) setEditDept(null) }}>
              <Icon name="trash-2" />
              Delete
            </button>
          </div>
        ) : null}
      </FormModal>

      <FormModal
        open={Boolean(editPerson)}
        onClose={() => setEditPerson(null)}
        eyebrow="Master data · Stakeholder"
        title={person ? `Edit ${person.name}` : 'New stakeholder'}
        submitLabel={person ? 'Save stakeholder' : 'Add stakeholder'}
        onSubmit={values => {
          saveStakeholder(person?.id ?? null, { name: values.name, position: values.position, departmentId: values.departmentId, role: values.role, email: values.email, phone: values.phone })
        }}
      >
        <Field label="Full name" wide>
          <input className="input" name="name" required defaultValue={person?.name} />
        </Field>
        <Field label="Position">
          <input className="input" name="position" required defaultValue={person?.position} placeholder="e.g. Finance Controller" />
        </Field>
        <Field label="Role in projects">
          <select className="input" name="role" defaultValue={person?.role ?? 'Key user'}>
            {STAKEHOLDER_ROLES.map(r => <option key={r}>{r}</option>)}
          </select>
        </Field>
        <Field label="Department (mapping)" wide hint="The stakeholder is invited when this department is picked for a meeting">
          <DepartmentSelect departments={db.departments} defaultValue={person?.departmentId ?? editPerson?.departmentId} />
        </Field>
        <Field label="Email">
          <input className="input" type="email" name="email" required defaultValue={person?.email} />
        </Field>
        <Field label="Phone (optional)">
          <input className="input" type="tel" name="phone" defaultValue={person?.phone} />
        </Field>
      </FormModal>
    </main>
  )
}
