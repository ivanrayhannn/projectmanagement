import { useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Tag from '../../components/ui/Tag.jsx'
import TargetLink from '../../components/ui/TargetLink.jsx'
import { FormModal, Field } from '../../components/ui/Modal.jsx'
import LogWorkFields from '../../components/records/LogWorkFields.jsx'
import { WORKLOG_STATUS } from '../../data/worklogs.js'
import { TEAM } from '../../data/team.js'
import { memberById, getTask } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { adjustWorklog, logWork, reviewWorklogs } from '../../store/actions.js'
import { formatShort } from '../../lib/dates.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import './work-history.css'

/**
 * Route "/work-history": timesheet entries (man-hours) with the Catat → Review → Adjust flow.
 * Log work adds an entry; Review and Adjust change it; reviewed hours on MA tasks count toward the contract.
 */
export default function WorkHistory() {
  const db = useDb()
  const { params } = useHashRoute()
  const member = params.get('member') ?? 'all'
  const status = params.get('status') ?? 'all'
  const [logging, setLogging] = useState(false)
  const [adjusting, setAdjusting] = useState(null)
  const rows = db.worklogs.filter(w => (member === 'all' || w.member === member) && (status === 'all' || w.status === status))
  const total = rows.reduce((sum, w) => sum + w.hours, 0)
  const waiting = rows.filter(w => w.status === 'logged')

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Delivery · Week 48 · 23–27 Nov 2026"
          eyebrowIcon="history"
          title="Work History & Man-hours"
          summary="Every hour is logged against a task, which charges its project or maintenance agreement."
          actions={
            <button type="button" className="btn btn--primary" onClick={() => setLogging(true)}>
              <Icon name="plus" />
              Log work
            </button>
          }
        />

        <ol className="wh-flow" aria-label="Review flow">
          {Object.entries(WORKLOG_STATUS).map(([key, meta], i) => (
            <li key={key} className={'tone-' + meta.tone}>
              <button type="button" className="wh-flow__btn" aria-pressed={status === key} onClick={() => setHashParams({ status: status === key ? null : key })}>
                <span className="wh-flow__step">{i + 1}</span>
                <span className="wh-flow__text">
                  <strong>{meta.step}</strong>
                  <span className="hint">{meta.label} · {db.worklogs.filter(w => w.status === key).length} entries</span>
                </span>
              </button>
              {i < 2 ? <Icon name="arrow-right" /> : null}
            </li>
          ))}
        </ol>

        <section className="wh-people-card card" aria-labelledby="wh-people">
          <h2 id="wh-people" className="card-title">Hours this week</h2>
          <ul className="wh-people">
            {TEAM.map(m => {
              const hours = db.worklogs.filter(w => w.member === m.id).reduce((sum, w) => sum + w.hours, 0)
              return (
                <li key={m.id}>
                  <button type="button" className="wh-people__btn" aria-pressed={member === m.id} onClick={() => setHashParams({ member: member === m.id ? null : m.id })}>
                    <Avatar name={m.name} size="sm" />
                    <span className="wh-people__name">{m.name}</span>
                    <span className="mono-faint">{hours} / {m.capacity} h</span>
                    <ProgressBar value={(hours / m.capacity) * 100} />
                  </button>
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
                <select className="select-field" value={member} onChange={e => setHashParams({ member: e.target.value === 'all' ? null : e.target.value })}>
                  <option value="all">Everyone</option>
                  {TEAM.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </label>
              <label>
                <span className="sr-only">Status</span>
                <select className="select-field" value={status} onChange={e => setHashParams({ status: e.target.value === 'all' ? null : e.target.value })}>
                  <option value="all">All statuses</option>
                  {Object.entries(WORKLOG_STATUS).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
                </select>
              </label>
              {waiting.length > 1 ? (
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => reviewWorklogs(waiting.map(w => w.id))}>
                  <Icon name="circle-check" />
                  Review all {waiting.length}
                </button>
              ) : null}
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
                  <th scope="col" className="label-mono"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? <tr><td colSpan={7} className="empty">No entries match this filter.</td></tr> : null}
                {rows.map(w => {
                  const task = getTask(w.taskId)
                  return (
                    <tr key={w.id}>
                      <td className="mono">{formatShort(w.date)}</td>
                      <td>{memberById[w.member].name.split(' ')[0]}</td>
                      <td>
                        <span className="wh-work">
                          <span>{w.activity}</span>
                          <button type="button" className="link-btn mono-faint" onClick={() => setHashParams({ task: w.taskId })}>{task?.id} · {task?.title}</button>
                          {w.note ? <span className="wh-note">{w.note}</span> : null}
                        </span>
                      </td>
                      <td className="wh-target">{task ? <TargetLink target={task.target} /> : null}</td>
                      <td className="num">{w.hours} h</td>
                      <td><Tag tone={WORKLOG_STATUS[w.status].tone}>{WORKLOG_STATUS[w.status].label}</Tag></td>
                      <td>
                        <span className="row-actions">
                          {w.status === 'logged' ? (
                            <button type="button" className="btn btn--secondary btn--sm" onClick={() => reviewWorklogs([w.id])}>Review</button>
                          ) : null}
                          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAdjusting(w)}>Adjust</button>
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <FormModal open={logging} onClose={() => setLogging(false)} eyebrow="Work History · Catat" title="Log work" submitLabel="Log hours" onSubmit={values => logWork(values)}>
        <LogWorkFields />
      </FormModal>

      <FormModal
        open={Boolean(adjusting)}
        onClose={() => setAdjusting(null)}
        eyebrow={adjusting ? `${adjusting.id} · ${memberById[adjusting.member].name}` : ''}
        title="Adjust work entry"
        submitLabel="Save adjustment"
        onSubmit={values => adjustWorklog(adjusting.id, values.hours, values.reason)}
      >
        <Field label="Correct hours">
          <input className="input" name="hours" type="number" min="0" max="12" step="0.25" required defaultValue={adjusting?.hours} />
        </Field>
        <Field label="Logged">
          <input className="input" value={`${adjusting?.hours} h on ${adjusting ? formatShort(adjusting.date) : ''}`} disabled />
        </Field>
        <Field label="Reason" wide>
          <input className="input" name="reason" required placeholder="e.g. Duplicate entry, moved hours to another task" />
        </Field>
        <p className="form__note">Adjusted entries keep the reason and the original hours. On MA tasks the contract usage is corrected too.</p>
      </FormModal>
    </main>
  )
}
