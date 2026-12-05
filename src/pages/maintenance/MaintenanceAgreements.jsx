import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Tag from '../../components/ui/Tag.jsx'
import UsageMeter from '../../components/ui/UsageMeter.jsx'
import TaskCard from '../../components/ui/TaskCard.jsx'
import { MAINTENANCE_AGREEMENTS, BASIS_LABEL, BASIS_UNIT } from '../../data/maintenance.js'
import { REPORT_ENTRIES, REPORT_MONTHS } from '../../data/reportEntries.js'
import { TASKS } from '../../data/tasks.js'
import { memberById } from '../../data/lookup.js'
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
  const [selectedId, setSelectedId] = useState(MAINTENANCE_AGREEMENTS[0].id)
  const selected = MAINTENANCE_AGREEMENTS.find(ma => ma.id === selectedId)
  const monthly = REPORT_MONTHS.map(m => ({
    month: m,
    qty: REPORT_ENTRIES.filter(e => e.maId === selected.id && e.date.startsWith(m)).reduce((sum, e) => sum + e.qty, 0),
  }))
  const maxQty = Math.max(1, ...monthly.map(m => m.qty))
  const openTasks = TASKS.filter(t => t.target.type === 'ma' && t.target.id === selected.id && t.status !== 'done')
  const nearQuota = MAINTENANCE_AGREEMENTS.filter(ma => ma.used / ma.quota >= 0.8).length

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Contract · Maintenance Agreement"
          eyebrowIcon="file-badge"
          title="Maintenance Agreements"
          summary={`${MAINTENANCE_AGREEMENTS.length} contracts · ${nearQuota} at 80% of quota or more · usage comes from reviewed work entries`}
          actions={
            <button type="button" className="btn btn--primary">
              <Icon name="plus" />
              New agreement
            </button>
          }
        />

        <div className="split">
          <section className="ma-grid" aria-label="Agreements">
            {MAINTENANCE_AGREEMENTS.map(ma => {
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
              <a href="#/reports" className="link-chip"><Icon name="file-spreadsheet" /><span>Open monthly report</span></a>
            </div>

            <div className="ma-tasks">
              <h3 className="label-mono section-label">Open tasks charged here · {openTasks.length}</h3>
              {openTasks.map(task => <TaskCard key={task.id} task={task} />)}
              {openTasks.length === 0 ? <p className="hint">No open tasks.</p> : null}
            </div>
          </article>
        </div>
      </div>
    </main>
  )
}
