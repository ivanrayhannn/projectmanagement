import { useState } from 'react'
import Icon from '../ui/Icon.jsx'
import Tag from '../ui/Tag.jsx'
import Segmented from '../ui/Segmented.jsx'
import ProgressBar from '../ui/ProgressBar.jsx'
import TargetLink from '../ui/TargetLink.jsx'
import Modal, { Field } from '../ui/Modal.jsx'
import { PRIORITY_TONE } from '../ui/TaskCard.jsx'
import { MemberSelect, PRIORITIES, TargetSelect } from './TaskFields.jsx'
import LogWorkFields from './LogWorkFields.jsx'
import { RichText, RichTextEditor } from './RichText.jsx'
import AcceptanceChecklist from './AcceptanceChecklist.jsx'
import Comments from './Comments.jsx'
import Attachments from './Attachments.jsx'
import LinkedIssues from './LinkedIssues.jsx'
import { toast, useDb } from '../../store/db.js'
import { logWork, updateTask } from '../../store/actions.js'
import { memberById, parseTargetKey } from '../../data/lookup.js'
import { TASK_STATUSES, acceptanceOf, issueType } from '../../data/tasks.js'
import { WORKLOG_STATUS } from '../../data/worklogs.js'
import { formatShort } from '../../lib/dates.js'
import { setHashParams } from '../../lib/useHashRoute.js'
import { doneBlockers } from '../../lib/doneRules.js'
import './task-detail.css'

// One block of the main column: a small heading, an optional count, then its content.
function Section({ title, count, action, children }) {
  const id = 'td-' + title.toLowerCase().replace(/[^a-z]+/g, '-')
  return (
    <section className="td__section" aria-labelledby={id}>
      <div className="td__section-head">
        <h3 id={id} className="label-mono section-label">
          {title}
          {count ? <span className="td__count">{count}</span> : null}
        </h3>
        {action}
      </div>
      {children}
    </section>
  )
}

// A row that opens another issue in this panel. `relation` names the link (e.g. "Blocks").
function IssueLink({ task, id, relation }) {
  const status = task ? TASK_STATUSES.find(s => s.id === task.status) : null
  return (
    <li>
      <span>
        {relation ? <span className="mono-faint">{relation} </span> : null}
        <button type="button" className="td__issue" onClick={() => setHashParams({ task: task?.id ?? id })} disabled={!task}>
          <span className="mono">{task?.id ?? id}</span> {task ? task.title : '(not found)'}
        </button>
      </span>
      {status ? <Tag tone={status.tone}>{status.label}</Tag> : null}
    </li>
  )
}

const activityOptions = (task, logs) => [
  { value: 'comments', label: 'Comments', count: task.comments?.length ?? 0 },
  { value: 'history', label: 'History', count: task.history?.length ?? 0 },
  { value: 'work', label: 'Work log', count: logs.length },
]

function TaskEditor({ task, onLogged }) {
  const [status, setStatus] = useState(task.status)
  const [mode, setMode] = useState('edit')
  const [editingDescription, setEditingDescription] = useState(false)
  const [activity, setActivity] = useState('comments')
  const db = useDb()
  const logs = db.worklogs.filter(w => w.taskId === task.id)
  const blockers = task.status === 'done' ? [] : doneBlockers(task, db.tasks)
  const [statusError, setStatusError] = useState(null)
  const gateId = `done-gate-${task.id}`
  const logged = logs.reduce((sum, w) => sum + w.hours, 0)

  function save(event) {
    event.preventDefault()
    const v = Object.fromEntries(new FormData(event.currentTarget))
    // A refused Done would drop the other edits too: say why on the field and save nothing.
    if (v.status === 'done' && task.status !== 'done' && blockers.length) {
      setStatusError('Not available yet: finish the items listed under Quick status first.')
      return
    }
    updateTask(task.id, {
      title: v.title,
      status: v.status,
      assignee: v.assignee,
      priority: v.priority,
      estimate: Number(v.estimate),
      due: v.due,
      target: parseTargetKey(v.target),
      blocker: v.status === 'pending' ? v.blocker : undefined,
    }, `${task.id} saved`)
  }

  function submitLog(event) {
    event.preventDefault()
    logWork(Object.fromEntries(new FormData(event.currentTarget)))
    setMode('edit')
    onLogged?.()
  }

  const type = issueType(task)
  const statusInfo = TASK_STATUSES.find(s => s.id === task.status)
  const subtasks = db.tasks.filter(t => t.parentId === task.id)
  const reporter = task.reporter ? memberById[task.reporter] : null
  const usedShare = task.estimate ? Math.round((logged / task.estimate) * 100) : 0

  return (
    <div className="td">
      <div className="wrap-row td__summary">
        <Tag tone={statusInfo.tone}>{statusInfo.label}</Tag>
        <Tag tone={PRIORITY_TONE[task.priority]}>{task.priority}</Tag>
        <TargetLink target={task.target} />
        {task.ticketId ? (
          <button type="button" className="link-chip" onClick={() => setHashParams({ task: null, ticket: task.ticketId })}>
            <Icon name="ticket" />
            <span className="mono-faint">{task.ticketId}</span>
          </button>
        ) : null}
      </div>
      {task.status === 'pending' && task.blocker ? (
        <p className="td__blocker"><Icon name="circle-pause" /><span><strong>Waiting for:</strong> {task.blocker}</span></p>
      ) : null}

      <div className="td__grid">
        <div className="td__main">
          <Section
            title="Description"
            action={editingDescription ? null : (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingDescription(true)}>
                <Icon name={task.description ? 'pencil' : 'plus'} />
                {task.description ? 'Edit description' : 'Add description'}
              </button>
            )}
          >
            {editingDescription ? (
              <RichTextEditor
                label="Description"
                initial={task.description ?? ''}
                placeholder="What needs to happen and why. Lines starting with - make a list."
                onSave={description => {
                  updateTask(task.id, { description: description || undefined }, description ? 'Description saved' : 'Description removed')
                  setEditingDescription(false)
                }}
                onCancel={() => setEditingDescription(false)}
              />
            ) : task.description ? <RichText source={task.description} className="td__text" /> : <p className="hint">No description yet.</p>}
          </Section>

          <Section title="Acceptance criteria" count={acceptanceOf(task).length}>
            <AcceptanceChecklist task={task} />
          </Section>

          <Section title="Sub-tasks" count={subtasks.length}>
            {subtasks.length ? (
              <ul className="record-list">
                {subtasks.map(t => <IssueLink key={t.id} task={t} />)}
              </ul>
            ) : <p className="hint">No sub-tasks.</p>}
          </Section>

          <Section title="Linked issues" count={task.links?.length}>
            <LinkedIssues task={task} />
          </Section>

          <Section title="Attachments" count={task.attachments?.length}>
            <Attachments task={task} />
          </Section>

          <Section title="Activity">
            <Segmented label="Activity" options={activityOptions(task, logs)} value={activity} onChange={setActivity} />
            {activity === 'comments' ? <Comments task={task} /> : null}
            {activity === 'history' ? (
              task.history?.length ? (
                <ul className="td__feed">
                  {task.history.map((h, i) => (
                    <li key={i}>
                      <span className="mono-faint">{memberById[h.by]?.name ?? h.by} · {formatShort(h.at)}</span>
                      <p>{h.text}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="hint">Changes to status, assignee and dates show here.</p>
            ) : null}
            {activity === 'work' ? (
              logs.length === 0 ? <p className="hint">No hours logged yet.</p> : (
                <ul className="record-list">
                  {logs.map(w => (
                    <li key={w.id}>
                      <span>
                        <span className="mono-faint">{formatShort(w.date)} · {memberById[w.member].name.split(' ')[0]}</span>
                        <br />
                        {w.activity}
                      </span>
                      <span className="wrap-row">
                        <span className="mono">{w.hours} h</span>
                        <Tag tone={WORKLOG_STATUS[w.status].tone}>{WORKLOG_STATUS[w.status].label}</Tag>
                      </span>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </Section>
        </div>

        <aside className="td__aside" aria-label={`Details of ${task.id}`}>
          <dl className="td__facts">
            <div>
              <dt className="label-mono">Type</dt>
              <dd><Icon name={type.icon} />{type.label}</dd>
            </div>
            <div>
              <dt className="label-mono">Reporter</dt>
              <dd>{reporter ? reporter.name : <span className="hint">Not recorded</span>}</dd>
            </div>
            <div>
              <dt className="label-mono">Sprint</dt>
              <dd>{task.sprint ?? <span className="hint">Not in a sprint</span>}</dd>
            </div>
            <div className="td__time">
              <dt className="label-mono">Logged vs estimate</dt>
              <dd>
                <span className="mono">{logged} h of {task.estimate} h</span>
                <ProgressBar value={usedShare} tone={logged > task.estimate ? 'var(--color-danger)' : 'var(--color-accent)'} />
              </dd>
            </div>
          </dl>

          <div className="record-block">
            <span className="label-mono section-label">Quick status</span>
            <div className="action-row">
              {TASK_STATUSES.filter(s => s.id !== task.status && s.id !== 'pending').map(s => {
                const gated = s.id === 'done' && blockers.length > 0
                return (
                  <button
                    key={s.id}
                    type="button"
                    className="btn btn--secondary btn--sm"
                    aria-disabled={gated || undefined}
                    aria-describedby={gated ? gateId : undefined}
                    onClick={() => updateTask(task.id, { status: s.id }, `${task.id} → ${s.label}`)}
                  >
                    <Icon name={gated ? 'octagon-alert' : s.id === 'done' ? 'circle-check' : 'arrow-right'} />
                    {s.label}
                  </button>
                )
              })}
            </div>
            {blockers.length ? (
              <div id={gateId} className="done-gate">
                <p><strong>Done is not available yet.</strong> Finish these first:</p>
                <ul>
                  {blockers.map(b => (
                    <li key={b.task.id}>
                      <span className="mono-faint">{b.kind === 'subtask' ? 'Open sub-task' : 'Urgent bug'}</span>
                      <button type="button" className="td__issue" onClick={() => setHashParams({ task: b.task.id })}>
                        <span className="mono">{b.task.id}</span> {b.task.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          {mode === 'log' ? (
            <form className="form td__form" onSubmit={submitLog}>
              <h3 className="label-mono section-label field--wide">Log work on {task.id}</h3>
              <LogWorkFields taskId={task.id} member={task.assignee} />
              <div className="form__actions">
                <button type="button" className="btn btn--secondary" onClick={() => setMode('edit')}>Cancel</button>
                <button type="submit" className="btn btn--primary">Log hours</button>
              </div>
            </form>
          ) : (
            <form className="form td__form" onSubmit={save} aria-label="Edit details">
              <h3 className="label-mono section-label field--wide">Edit details</h3>
              <Field label="Title" wide>
                <input className="input" name="title" required defaultValue={task.title} />
              </Field>
              <Field label="Status" error={statusError}>
                <select className="input" name="status" value={status} onChange={e => { setStatus(e.target.value); setStatusError(null) }} aria-invalid={statusError ? true : undefined}>
                  {TASK_STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </Field>
              <Field label="Priority">
                <select className="input" name="priority" defaultValue={task.priority}>
                  {PRIORITIES.map(p => <option key={p}>{p}</option>)}
                </select>
              </Field>
              {status === 'pending' ? (
                <Field label="Blocker" wide hint="Pending tasks must say what they are waiting for">
                  <input className="input" name="blocker" required defaultValue={task.blocker} placeholder="e.g. Waiting for client data" />
                </Field>
              ) : null}
              <Field label="Assignee" wide>
                <MemberSelect defaultValue={task.assignee} />
              </Field>
              <Field label="Due date">
                <input className="input" type="date" name="due" required defaultValue={task.due} />
              </Field>
              <Field label="Estimate (hours)">
                <input className="input" type="number" name="estimate" min="0.5" step="0.5" required defaultValue={task.estimate} />
              </Field>
              <Field label="Charged to" wide>
                <TargetSelect defaultValue={`${task.target.type}:${task.target.id}`} />
              </Field>
              <div className="form__actions">
                <button type="button" className="btn btn--secondary" onClick={() => setMode('log')}>
                  <Icon name="clock" />
                  Log work
                </button>
                <button type="submit" className="btn btn--primary">Save changes</button>
              </div>
            </form>
          )}
        </aside>
      </div>
    </div>
  )
}

function copyLink() {
  navigator.clipboard?.writeText(window.location.href).then(
    () => toast('Link to this issue copied'),
    () => toast('Could not copy the link; copy it from the address bar', 'warning'),
  )
}

/** Issue detail side panel (Module 8), opened anywhere with ?task=<id> in the URL (board, assignments, MA, tickets…). */
export default function TaskDetail({ taskId }) {
  const db = useDb()
  const task = taskId ? db.tasks.find(t => t.id === taskId) : null
  const [version, setVersion] = useState(0)
  const type = task ? issueType(task) : null
  return (
    <Modal
      side
      wide
      open={Boolean(task)}
      onClose={() => setHashParams({ task: null })}
      eyebrow={task ? `${type.label} · ${task.id} · ${memberById[task.assignee].name}` : ''}
      title={task?.title ?? ''}
      actions={task ? (
        <button type="button" className="icon-btn" aria-label="Copy link to this issue" onClick={copyLink}>
          <Icon name="link" />
        </button>
      ) : null}
    >
      {task ? <TaskEditor key={task.id + ':' + task.status + ':' + version} task={task} onLogged={() => setVersion(v => v + 1)} /> : null}
    </Modal>
  )
}
