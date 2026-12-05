import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TargetLink from '../../components/ui/TargetLink.jsx'
import { WORKLOGS, WORKLOG_STATUS } from '../../data/worklogs.js'
import { TEAM } from '../../data/team.js'
import { memberById, taskById } from '../../data/lookup.js'
import { formatShort } from '../../lib/dates.js'
import './work-history.css'

/** Route "/work-history": timesheet entries (man-hours) with the Catat → Review → Adjust flow and weekly totals per person. */
export default function WorkHistory() {
  const [member, setMember] = useState('all')
  const [status, setStatus] = useState('all')
  const rows = WORKLOGS.filter(w => (member === 'all' || w.member === member) && (status === 'all' || w.status === status))
  const total = rows.reduce((sum, w) => sum + w.hours, 0)

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Delivery · Week 48 · 23–27 Nov 2026"
          eyebrowIcon="history"
          title="Work History & Man-hours"
          summary="Every hour is logged against a task, which charges its project or maintenance agreement."
          actions={
            <button type="button" className="btn btn--primary">
              <Icon name="plus" />
              Log work
            </button>
          }
        />

        <ol className="wh-flow" aria-label="Review flow">
          {Object.entries(WORKLOG_STATUS).map(([key, meta], i) => (
            <li key={key} className={'tone-' + meta.tone}>
              <span className="wh-flow__step">{i + 1}</span>
              <span className="wh-flow__text">
                <strong>{meta.step}</strong>
                <span className="hint">{meta.label} · {WORKLOGS.filter(w => w.status === key).length} entries</span>
              </span>
              {i < 2 ? <Icon name="arrow-right" /> : null}
            </li>
          ))}
        </ol>

        <section className="wh-people-card card" aria-labelledby="wh-people">
          <h2 id="wh-people" className="card-title">Hours this week</h2>
          <ul className="wh-people">
            {TEAM.map(m => {
              const hours = WORKLOGS.filter(w => w.member === m.id).reduce((sum, w) => sum + w.hours, 0)
              return (
                <li key={m.id}>
                  <Avatar name={m.name} size="sm" />
                  <span className="wh-people__name">{m.name}</span>
                  <span className="mono-faint">{hours} / {m.capacity} h</span>
                  <ProgressBar value={(hours / m.capacity) * 100} />
                </li>
              )
            })}
          </ul>
        </section>

        <section className="card wh-list" aria-labelledby="wh-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="wh-title" className="card-title">Entries</h2>
              <span className="hint">{rows.length} entries · {total} h</span>
            </div>
            <div className="wrap-row">
              <label>
                <span className="sr-only">Person</span>
                <select className="select-field" value={member} onChange={e => setMember(e.target.value)}>
                  <option value="all">Everyone</option>
                  {TEAM.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </label>
              <label>
                <span className="sr-only">Status</span>
                <select className="select-field" value={status} onChange={e => setStatus(e.target.value)}>
                  <option value="all">All statuses</option>
                  {Object.entries(WORKLOG_STATUS).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
                </select>
              </label>
            </div>
          </div>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col" className="label-mono">Date</th>
                  <th scope="col" className="label-mono">PIC</th>
                  <th scope="col" className="label-mono">Work</th>
                  <th scope="col" className="label-mono">Charged to</th>
                  <th scope="col" className="label-mono num">Hours</th>
                  <th scope="col" className="label-mono">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? <tr><td colSpan={6} className="empty">No entries match this filter.</td></tr> : null}
                {rows.map(w => {
                  const task = taskById[w.taskId]
                  return (
                    <tr key={w.id}>
                      <td className="mono">{formatShort(w.date)}</td>
                      <td>{memberById[w.member].name.split(' ')[0]}</td>
                      <td>
                        <span className="wh-work">
                          <span>{w.activity}</span>
                          <span className="mono-faint">{task.id} · {task.title}</span>
                          {w.note ? <span className="wh-note">{w.note}</span> : null}
                        </span>
                      </td>
                      <td className="wh-target"><TargetLink target={task.target} /></td>
                      <td className="num">{w.hours} h</td>
                      <td><Tag tone={WORKLOG_STATUS[w.status].tone}>{WORKLOG_STATUS[w.status].label}</Tag></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  )
}
