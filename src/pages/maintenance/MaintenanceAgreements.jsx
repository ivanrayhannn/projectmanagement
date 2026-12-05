import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Tag from '../../components/ui/Tag.jsx'
import UsageMeter from '../../components/ui/UsageMeter.jsx'
import TaskCard from '../../components/ui/TaskCard.jsx'
import { FormModal, Field } from '../../components/ui/Modal.jsx'
import NewTaskModal from '../../components/records/NewTaskModal.jsx'
import { MemberSelect } from '../../components/records/TaskFields.jsx'
import { BASIS_LABEL, BASIS_UNIT } from '../../data/maintenance.js'
import { memberById } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { createAgreement } from '../../store/actions.js'
import { reportMonths } from '../monthly-report/reportMonths.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { daysBetween, formatLong, monthLabel, TODAY } from '../../lib/dates.js'
import './maintenance.css'

/** Contract lifecycle state relative to TODAY. */
export function contractState(ma) {
  if (ma.start > TODAY) return { label: 'Upcoming', tone: 'neutral' }
  if (ma.end < TODAY) return { label: 'Expired', tone: 'neutral' }
  const left = daysBetween(TODAY, ma.end)
  if (left <= 30) return { label: `Ends in ${left} d`, tone: 'warning' }
  return { label: 'Active', tone: 'positive' }
}

/** Route "/maintenance": maintenance agreements with period, internal/vendor, hours/visits basis and quota usage. */
export default function MaintenanceAgreements() {
  const db = useDb()
  const { params } = useHashRoute()
  const [creating, setCreating] = useState(false)
  const [addingTask, setAddingTask] = useState(false)
  const agreements = db.agreements
  const selected = agreements.find(ma => ma.id === params.get('id')) ?? agreements[0]
  const selectedId = selected.id
  const setSelectedId = id => setHashParams({ id })
  const monthly = reportMonths(db.reportEntries).slice(-3).map(m => ({
    month: m,
    qty: db.reportEntries.filter(e => e.maId === selected.id && e.date.startsWith(m)).reduce((sum, e) => sum + e.qty, 0),
  }))
  const maxQty = Math.max(1, ...monthly.map(m => m.qty))
  const openTasks = db.tasks.filter(t => t.target.type === 'ma' && t.target.id === selected.id && t.status !== 'done')
  const nearQuota = agreements.filter(ma => ma.used / ma.quota >= 0.8).length

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Contract · Maintenance Agreement"
          eyebrowIcon="file-badge"
          title="Maintenance Agreements"
          summary={`${agreements.length} contracts · ${nearQuota} at 80% of quota or more · usage comes from reviewed work entries`}
          actions={
            <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
              <Icon name="plus" />
              New agreement
            </button>
          }
        />

        <div className="split">
          <section className="ma-grid" aria-label="Agreements">
            {agreements.map(ma => {
              const state = contractState(ma)
              return (
                <button key={ma.id} type="button" className="ma-card" aria-pressed={ma.id === selectedId} onClick={() => setSelectedId(ma.id)}>
                  <span className="ma-card__top">
                    <span className="mono-faint">{ma.id}</span>
                    <Tag tone={state.tone}>{state.label}</Tag>
                  </span>
                  <strong className="ma-card__name">{ma.name}</strong>
                  <span className="hint">{ma.client}</span>
                  <span className="ma-card__period">
                    <Icon name="calendar" />
                    {formatLong(ma.start)} – {formatLong(ma.end)}
                  </span>
                  <span className="wrap-row">
                    <Tag tone="neutral">{ma.party}</Tag>
                    <Tag tone="neutral">{BASIS_LABEL[ma.basis]}</Tag>
                  </span>
                  <UsageMeter used={ma.used} quota={ma.quota} unit={BASIS_UNIT[ma.basis]} />
                </button>
              )
            })}
          </section>

          <article className="detail-card" aria-live="polite">
            <div className="wrap-row">
              <Tag tone={contractState(selected).tone}>{contractState(selected).label}</Tag>
              <span className="mono-faint">{selected.id}</span>
            </div>
            <h2 className="card-title">{selected.name}</h2>
            <dl className="detail-list">
              <dt>Client</dt><dd>{selected.client}</dd>
              <dt>Type</dt><dd>{selected.party} · billed in {BASIS_LABEL[selected.basis].toLowerCase()}</dd>
              <dt>Period</dt><dd>{formatLong(selected.start)} – {formatLong(selected.end)}</dd>
              <dt>Quota</dt><dd>{selected.quota} {BASIS_UNIT[selected.basis]}</dd>
              <dt>PIC</dt><dd>{memberById[selected.pic].name}</dd>
              <dt>Scope</dt><dd>{selected.scope}</dd>
            </dl>
            <UsageMeter used={selected.used} quota={selected.quota} unit={BASIS_UNIT[selected.basis]} />

            <div className="ma-monthly">
              <h3 className="label-mono section-label">Usage per month</h3>
              <ul>
                {monthly.map(m => (
                  <li key={m.month}>
                    <span className="ma-monthly__label">{monthLabel(m.month)}</span>
                    <span className="ma-monthly__bar"><span style={{ width: (m.qty / maxQty) * 100 + '%' }}></span></span>
                    <span className="mono-faint">{m.qty} {BASIS_UNIT[selected.basis]}</span>
                  </li>
                ))}
              </ul>
              <a href={`#/reports?month=${monthly[monthly.length - 1]?.month ?? ''}`} className="link-chip"><Icon name="file-spreadsheet" /><span>Open monthly report</span></a>
            </div>

            <div className="ma-tasks">
              <div className="ma-tasks__head">
                <h3 className="label-mono section-label">Open tasks charged here · {openTasks.length}</h3>
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => setAddingTask(true)}>
                  <Icon name="plus" />
                  Add task
                </button>
              </div>
              {openTasks.map(task => <TaskCard key={task.id} task={task} />)}
              {openTasks.length === 0 ? <p className="hint">No open tasks.</p> : null}
            </div>
          </article>
        </div>
      </div>

      <NewTaskModal open={addingTask} onClose={() => setAddingTask(false)} initial={{ target: { type: 'ma', id: selected.id }, assignee: selected.pic }} />

      <FormModal
        open={creating}
        onClose={() => setCreating(false)}
        eyebrow="Maintenance Agreement"
        title="New agreement"
        submitLabel="Create agreement"
        onSubmit={(values, form) => {
          if (values.end < values.start) {
            form.elements.end.setCustomValidity('End date must be after the start date')
            form.elements.end.reportValidity()
            return false
          }
          const ma = createAgreement(values)
          setHashParams({ id: ma.id })
        }}
      >
        <Field label="Agreement name" wide>
          <input className="input" name="name" required placeholder="e.g. Application Support — HR Portal" />
        </Field>
        <Field label="Client" wide>
          <input className="input" name="client" required />
        </Field>
        <Field label="Type">
          <select className="input" name="party" defaultValue="Internal">
            <option>Internal</option>
            <option>Vendor</option>
          </select>
        </Field>
        <Field label="Billed in">
          <select className="input" name="basis" defaultValue="hours">
            <option value="hours">Hours</option>
            <option value="visits">Visits</option>
          </select>
        </Field>
        <Field label="Start">
          <input className="input" type="date" name="start" required defaultValue="2026-12-01" />
        </Field>
        <Field label="End">
          <input className="input" type="date" name="end" required defaultValue="2027-05-31" onInput={e => e.currentTarget.setCustomValidity('')} />
        </Field>
        <Field label="Quota">
          <input className="input" type="number" name="quota" min="1" required defaultValue="120" />
        </Field>
        <Field label="PIC">
          <MemberSelect name="pic" />
        </Field>
        <Field label="Scope" wide>
          <textarea className="input" name="scope" placeholder="What the agreement covers" />
        </Field>
      </FormModal>
    </main>
  )
}
