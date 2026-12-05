import { Fragment } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Tag from '../../components/ui/Tag.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import UsageMeter from '../../components/ui/UsageMeter.jsx'
import Gantt from '../../components/ui/Gantt.jsx'
import HubModule from './HubModule.jsx'
import { PROJECT_CATEGORIES, REPORTING_PERIOD } from '../../data/portfolio.js'
import { TASK_STATUSES } from '../../data/tasks.js'
import { TEAM } from '../../data/team.js'
import { BASIS_LABEL, BASIS_UNIT } from '../../data/maintenance.js'
import { timelineSummaryRows } from '../../data/timeline.js'
import { memberById } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { reportMonths } from '../monthly-report/reportMonths.js'
import { formatLong, formatShort, monthLabel, TODAY } from '../../lib/dates.js'
import './hub.css'

const count = (list, predicate) => list.filter(predicate).length

function Connector({ label, icon = 'arrow-right' }) {
  return (
    <div className="hub-connector" aria-hidden="true">
      <span className="hub-connector__line"></span>
      <span className="hub-connector__chip">
        <Icon name={icon} />
        {label}
      </span>
      <span className="hub-connector__line"></span>
    </div>
  )
}

function Lane({ step, title, className, children }) {
  return (
    <section className={'hub-lane ' + (className ?? '')} aria-label={title}>
      <h2 className="hub-lane__title label-mono">
        <span className="hub-lane__step">{step}</span>
        {title}
      </h2>
      <div className="hub-lane__body">{children}</div>
    </section>
  )
}

const PILLARS = [
  { icon: 'users-round', label: 'Shared team data' },
  { icon: 'user-check', label: 'Assignment' },
  { icon: 'trending-up', label: 'Progress tracking' },
  { icon: 'gauge', label: 'Contract usage' },
  { icon: 'file-spreadsheet', label: 'Monthly reporting' },
]

/** Route "/": DX Hub overview. Shows how every module connects, with live counts from the mock data. */
export default function DxHub() {
  const db = useDb()
  const { tickets: TICKETS, presales: PRESALES, changeRequests: CHANGE_REQUESTS, tasks: TASKS, worklogs: WORKLOGS, agreements: MAINTENANCE_AGREEMENTS, reportEntries: REPORT_ENTRIES, projects: PROJECTS } = db
  const REPORT_MONTHS = reportMonths(REPORT_ENTRIES).slice(-3)
  const lastImport = db.importBatches[0]
  const dxTeam = TEAM.filter(m => m.group === 'DX Team')
  const weekHours = WORKLOGS.reduce((sum, w) => sum + w.hours, 0)
  const recentLogs = WORKLOGS.slice(0, 3)
  const activeMas = MAINTENANCE_AGREEMENTS.filter(ma => ma.start <= TODAY && ma.end >= TODAY)
  const featuredMa = MAINTENANCE_AGREEMENTS.find(ma => ma.id === 'MA-2026-07') ?? MAINTENANCE_AGREEMENTS[0]
  const currentMonth = REPORT_MONTHS[REPORT_MONTHS.length - 1]
  const monthEntries = REPORT_ENTRIES.filter(e => e.date.startsWith(currentMonth))
  const monthContracts = new Set(monthEntries.map(e => e.maId)).size
  const weight = PROJECTS.reduce((s, p) => s + p.tasks, 0) || 1
  const weightedPlan = Math.round(PROJECTS.reduce((s, p) => s + p.plan * p.tasks, 0) / weight)
  const weightedActual = Math.round(PROJECTS.reduce((s, p) => s + p.actual * p.tasks, 0) / weight)

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow={REPORTING_PERIOD}
          title="DX Hub — Integrated Work Management"
          summary="Satu tempat untuk tiket, project, pekerjaan tim, kontrak, dan laporan."
          actions={
            <>
              <a href="#/tickets" className="btn btn--secondary">
                <Icon name="upload" />
                Import CSV
              </a>
              <a href="#/reports" className="btn btn--primary">
                <Icon name="file-spreadsheet" />
                Monthly report
              </a>
            </>
          }
        />

        <div className="hub-flow">
          <Lane step="01" title="Intake" className="hub-lane--intake">
            <HubModule icon="ticket" tone="info" title="Freshdesk Tickets" href="#/tickets"
              footer={<Tag tone="info" icon="upload">Import CSV</Tag>}>
              <p className="hub-stat"><strong>{count(TICKETS, t => t.status === 'open')}</strong> open · {count(TICKETS, t => t.status === 'pending')} pending</p>
              {lastImport ? <p className="hint">Last import {formatShort(lastImport.at)} · {lastImport.imported} rows</p> : null}
            </HubModule>

            <HubModule icon="briefcase-business" tone="warning" title="Presales" href="#/presales"
              footer={<Tag tone="warning">Before Order</Tag>}>
              <p className="hub-stat"><strong>{count(PRESALES, p => p.stage !== 'order-confirmed')}</strong> in pipeline</p>
              <p className="hint">{count(PRESALES, p => p.projectId && p.stage !== 'order-confirmed')} already running as DX Before Order</p>
            </HubModule>

            <HubModule icon="file-diff" tone="brand" title="Change Request (CR)" href="#/change-requests"
              footer={<Tag tone="brand">Impact analysis</Tag>}>
              <p className="hub-stat"><strong>{count(CHANGE_REQUESTS, c => c.status === 'review' || c.status === 'draft')}</strong> awaiting decision</p>
              <p className="hint">{count(CHANGE_REQUESTS, c => c.status === 'approved')} approved this month</p>
            </HubModule>
          </Lane>

          <Connector label="Order confirmed" />

          <Lane step="02" title="Delivery" className="hub-lane--delivery">
            <HubModule icon="folder-kanban" tone="info" title="Project Management" href="#/projects" className="hub-module--wide"
              footer={
                <>
                  <Tag tone="neutral">WBS: Plan {weightedPlan}% / Actual {weightedActual}%</Tag>
                  <Tag tone="warning">{count(PROJECTS, p => p.recovery)} recovery plans</Tag>
                </>
              }>
              <ul className="hub-categories">
                {Object.entries(PROJECT_CATEGORIES).map(([key, meta]) => (
                  <li key={key} className={'tone-' + meta.tone}>
                    <Icon name="folder" />
                    <span>{meta.label}</span>
                    <strong>{count(PROJECTS, p => p.category === key)}</strong>
                  </li>
                ))}
              </ul>
            </HubModule>

            <HubModule icon="columns-3" tone="warning" title="Ticket & Task Management" href="#/board"
              footer={<Tag tone="neutral" icon="link">Ticket ↔ Project · {count(TASKS, t => t.ticketId)}</Tag>}>
              <div className="hub-kanban">
                {TASK_STATUSES.map(status => (
                  <div key={status.id} className={'hub-kanban__col tone-' + status.tone}>
                    <span className="hub-kanban__label">{status.label}</span>
                    <strong>{count(TASKS, t => t.status === status.id)}</strong>
                  </div>
                ))}
              </div>
            </HubModule>

            <HubModule icon="users-round" tone="brand" title="Assignment & My Tasks" href="#/assignments"
              footer={<Tag tone="brand">DX Team Task</Tag>}>
              <ul className="hub-team">
                {dxTeam.map(member => (
                  <li key={member.id}>
                    <Avatar name={member.name} />
                    <span>{member.name.split(' ')[0]}</span>
                    <span className="mono-faint">{count(TASKS, t => t.assignee === member.id && t.status !== 'done')} open</span>
                  </li>
                ))}
              </ul>
            </HubModule>

            <HubModule icon="history" tone="info" title="Work History & Man-hours" href="#/work-history" className="hub-module--wide"
              footer={<Tag tone="neutral">Catat · Review · Adjust</Tag>}>
              <div className="hub-worklog">
                <p className="hub-stat"><strong>{weekHours}</strong> h logged this week</p>
                <table className="hub-mini-table">
                  <thead>
                    <tr><th scope="col">Date</th><th scope="col">PIC</th><th scope="col" className="num">Hours</th></tr>
                  </thead>
                  <tbody>
                    {recentLogs.map(log => (
                      <tr key={log.id}>
                        <td>{formatShort(log.date)}</td>
                        <td>{memberById[log.member].name.split(' ')[0]}</td>
                        <td className="num">{log.hours} h</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </HubModule>
          </Lane>

          <Connector label="Periode & kuota" icon="gauge" />

          <Lane step="03" title="Contract & reporting" className="hub-lane--contract">
            <HubModule icon="file-badge" tone="positive" title="Maintenance Agreement" href={`#/maintenance?id=${featuredMa.id}`}
              footer={
                <>
                  <Tag tone="neutral">{featuredMa.party}</Tag>
                  <Tag tone="neutral">{BASIS_LABEL[featuredMa.basis]}</Tag>
                  <Tag tone="positive">{activeMas.length} active</Tag>
                </>
              }>
              <p className="hub-ma-name">{featuredMa.name}</p>
              <p className="hint hub-period">
                <Icon name="calendar" />
                {formatLong(featuredMa.start)} – {formatLong(featuredMa.end)}
              </p>
              <UsageMeter used={featuredMa.used} quota={featuredMa.quota} unit={BASIS_UNIT[featuredMa.basis]} />
            </HubModule>

            <HubModule icon="file-spreadsheet" tone="positive" title="Monthly Report" href="#/reports"
              footer={<Tag tone="positive" icon="download">Export Excel</Tag>}>
              <div className="hub-months" aria-hidden="true">
                {REPORT_MONTHS.map(m => (
                  <span key={m} className={m === currentMonth ? 'is-current' : undefined}>{monthLabel(m)}</span>
                ))}
              </div>
              <p className="hub-stat"><strong>{monthEntries.length}</strong> entries · {monthContracts} contracts</p>
              <p className="hint">Per kontrak · Per tanggal kerja</p>
            </HubModule>
          </Lane>
        </div>

        <section className="card hub-timeline" aria-labelledby="hub-timeline-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="hub-timeline-title" className="card-title">Overall Timeline</h2>
              <span className="hint">Projects and active maintenance agreements, Okt 2026 – Jan 2027</span>
            </div>
            <a href="#/timeline" className="btn btn--secondary">
              <Icon name="calendar-range" />
              Open timeline
            </a>
          </div>
          <div className="table-scroll">
            <Gantt rows={timelineSummaryRows(db)} from="2026-10" to="2027-01" label="Overall timeline summary" />
          </div>
        </section>

        <ul className="hub-pillars" aria-label="What DX Hub shares across modules">
          {PILLARS.map((pillar, i) => (
            <Fragment key={pillar.label}>
              {i > 0 ? <li className="hub-pillars__dot" aria-hidden="true">•</li> : null}
              <li>
                <Icon name={pillar.icon} />
                {pillar.label}
              </li>
            </Fragment>
          ))}
        </ul>
      </div>
    </main>
  )
}
