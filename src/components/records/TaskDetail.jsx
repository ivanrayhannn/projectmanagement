import { useEffect, useState } from 'react'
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
import ActivityTimeline from './ActivityTimeline.jsx'
import { toast, useDb } from '../../store/db.js'
import { logWork, updateTask } from '../../store/actions.js'
import { describeTarget, memberById, parseTargetKey } from '../../data/lookup.js'
import { TASK_STATUSES, acceptanceOf, issueType } from '../../data/tasks.js'
import { WORKLOG_STATUS } from '../../data/worklogs.js'
import { formatShort } from '../../lib/dates.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { mockMode, useMockLoad } from '../../lib/mockApi.js'
import { usePanelSequence } from '../../lib/panelSequence.js'
import { doneBlockers } from '../../lib/doneRules.js'
import { canEdit, canSee, useRole } from '../../lib/permissions.js'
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

// A row that opens another issue in this panel. An issue the role may not see shows its id only.
function IssueLink({ task, role }) {
  if (!canSee(task, role)) return <li><NotShared id={task.id} /></li>
  const status = TASK_STATUSES.find(s => s.id === task.status)
  return (
    <li>
      <button type="button" className="td__issue" onClick={() => setHashParams({ task: task.id })}>
        <span className="mono">{task.id}</span> {task.title}
      </button>
      <Tag tone={status.tone}>{status.label}</Tag>
    </li>
  )
}

function NotShared({ id }) {
  return (
    <span className="td__issue td__issue--closed">
      <span className="mono">{id}</span> <span className="hint"><Icon name="lock" /> Not shared with your role</span>
    </span>
  )
}

// Who may do what here, said once at the top when the role limits the panel.
function RoleNote({ role }) {
  if (role.id === 'viewer') {
    return (
      <p className="td__role">
        <Icon name="eye" />
        <span><strong>Read only.</strong> As {role.label} you can read this issue but not change it.</span>
      </p>
    )
  }
  if (role.id === 'vendor') {
    return (
      <p className="td__role">
        <Icon name="user-check" />
        <span><strong>Assigned to you.</strong> As {role.label} you can change this issue. Issues assigned to others stay hidden.</span>
      </p>
    )
  }
  return null
}

// The issue's fields as text, in place of the edit form, for a role that cannot change them.
function ReadOnlyDetails({ task }) {
  const status = TASK_STATUSES.find(s => s.id === task.status)
  const target = describeTarget(task.target)
  const rows = [
    ['Status', status.label],
    ['Priority', task.priority],
    ['Assignee', memberById[task.assignee]?.name ?? task.assignee],
    ['Due date', formatShort(task.due)],
    ['Estimate', `${task.estimate} h`],
    ['Charged to', target ? `${target.code} · ${target.label}` : 'Not set'],
  ]
  return (
    <div className="record-block">
      <h3 className="label-mono section-label">Details</h3>
      <dl className="td__facts td__facts--read">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="label-mono">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

const activityOptions = (task, logs) => [
  { value: 'comments', label: 'Comments', count: task.comments?.length ?? 0 },
  { value: 'history', label: 'History', count: task.history?.length ?? 0 },
  { value: 'work', label: 'Work log', count: logs.length },
]

function TaskEditor({ task, onLogged }) {
  const role = useRole()
  const editable = canEdit(task, role.id)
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
      <RoleNote role={role} />
      {task.status === 'pending' && task.blocker ? (
        <p className="td__blocker"><Icon name="circle-pause" /><span><strong>Waiting for:</strong> {task.blocker}</span></p>
      ) : null}

      <div className="td__grid">
        <div className="td__main">
          <Section
            title="Description"
            action={editingDescription || !editable ? null : (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditingDescription(true)}>
                <Icon name={task.description ? 'pencil' : 'plus'} />
                {task.description ? 'Edit description' : 'Add description'}
              </button>
            )}
          >
            {editingDescription && editable ? (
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
            <AcceptanceChecklist task={task} readOnly={!editable} />
          </Section>

          <Section title="Sub-tasks" count={subtasks.length}>
            {subtasks.length ? (
              <ul className="record-list">
                {subtasks.map(t => <IssueLink key={t.id} task={t} role={role.id} />)}
              </ul>
            ) : <p className="hint">No sub-tasks.</p>}
          </Section>

          <Section title="Linked issues" count={task.links?.length}>
            <LinkedIssues task={task} readOnly={!editable} />
          </Section>

          <Section title="Attachments" count={task.attachments?.length}>
            <Attachments task={task} readOnly={!editable} />
          </Section>

          <Section title="Activity">
            <Segmented label="Activity" options={activityOptions(task, logs)} value={activity} onChange={setActivity} />
            {activity === 'comments' ? <Comments task={task} readOnly={!editable} /> : null}
            {activity === 'history' ? <ActivityTimeline task={task} /> : null}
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

          {editable ? <div className="record-block">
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
                      {canSee(b.task, role.id) ? (
                        <button type="button" className="td__issue" onClick={() => setHashParams({ task: b.task.id })}>
                          <span className="mono">{b.task.id}</span> {b.task.title}
                        </button>
                      ) : <NotShared id={b.task.id} />}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div> : null}

          {!editable ? <ReadOnlyDetails task={task} /> : mode === 'log' ? (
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

// Placeholder in the panel's own layout while the issue loads, so nothing jumps when it arrives.
function PanelSkeleton({ id }) {
  const bar = (w, h = 12) => <span className="skeleton" style={{ width: w, height: h }}></span>
  return (
    <div className="td td--loading" role="status" aria-live="polite">
      <span className="sr-only">Loading {id}…</span>
      <div className="wrap-row td__summary" aria-hidden="true">{bar(56, 22)}{bar(64, 22)}{bar(180, 22)}</div>
      <div className="td__grid" aria-hidden="true">
        <div className="td__main">
          {[['92%', '84%', '60%'], ['78%', '70%', '74%'], ['55%', '48%']].map((lines, i) => (
            <div key={i} className="td__section">
              {bar(i ? 120 : 96, 10)}
              {lines.map((w, j) => <span key={j}>{bar(w, 14)}</span>)}
            </div>
          ))}
        </div>
        <div className="td__aside td__skel-aside">
          {[0, 1, 2, 3].map(i => <span key={i} className="td__skel-fact">{bar('50%', 10)}{bar('80%', 14)}</span>)}
          {bar('100%', 36)}
          {bar('100%', 36)}
        </div>
      </div>
    </div>
  )
}

// Error, not found and no access: one message, what to do next, and a way out.
function PanelState({ icon, tone, title, children, actions }) {
  return (
    <div className={'td__state' + (tone ? ' td__state--' + tone : '')} role={tone === 'error' ? 'alert' : undefined}>
      <Icon name={icon} />
      <p><strong>{title}</strong> {children}</p>
      <div className="action-row">{actions}</div>
    </div>
  )
}

const closePanel = () => setHashParams({ task: null })

const typing = target => target.closest?.('input, textarea, select, [contenteditable="true"]')

/**
 * Previous and next issue of the list behind the panel (the board's cards, in board order), with the
 * position. J and K step too, unless a field has focus. Shown only when a list is on screen.
 */
function Stepper({ id }) {
  const sequence = usePanelSequence()
  const at = sequence.indexOf(id)
  const prev = at > 0 ? sequence[at - 1] : null
  const next = at >= 0 && at < sequence.length - 1 ? sequence[at + 1] : null

  useEffect(() => {
    if (at < 0) return undefined
    const onKey = event => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return
      const to = event.key === 'j' ? next : event.key === 'k' ? prev : null
      if (!to) return
      event.preventDefault()
      setHashParams({ task: to })
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [at, prev, next])

  if (at < 0) return null
  // At either end the button stays focusable (aria-disabled), so stepping by click never drops focus.
  const step = (to, label, icon, key) => (
    <button
      type="button"
      className="icon-btn"
      aria-label={to ? `${label} card: ${to}` : `No ${label.toLowerCase()} card`}
      aria-disabled={!to || undefined}
      aria-keyshortcuts={key.toUpperCase()}
      title={to ? `${label} card (${key.toUpperCase()})` : `No ${label.toLowerCase()} card`}
      onClick={() => to && setHashParams({ task: to })}
    >
      <Icon name={icon} />
    </button>
  )
  return (
    <span className="td__stepper" role="group" aria-label="Board cards">
      {step(prev, 'Previous', 'chevron-up', 'k')}
      <span className="mono-faint td__position">{at + 1} of {sequence.length}</span>
      {step(next, 'Next', 'chevron-down', 'j')}
    </span>
  )
}

/**
 * Issue detail side panel (Module 8), opened anywhere with ?task=<id> in the URL (board, assignments,
 * MA, tickets…). The issue loads first (skeleton; ?mock=slow|error|empty shows the other states); then
 * it is not found, not shared with the role, or shown.
 */
export default function TaskDetail({ taskId }) {
  const db = useDb()
  const role = useRole()
  const { params } = useHashRoute()
  const mode = mockMode(params)
  const load = useMockLoad('task:' + taskId, mode)
  const [retried, setRetried] = useState(null)
  const found = taskId ? db.tasks.find(t => t.id === taskId) : null
  const task = mode === 'empty' ? null : found
  const [version, setVersion] = useState(0)
  const type = task ? issueType(task) : null

  // Opening another issue from inside the panel (a linked issue, a sub-task) removes the control that
  // had focus; keep focus in the panel instead of dropping it on the page behind.
  useEffect(() => {
    const inner = document.querySelector('dialog[open] .modal__inner')
    if (inner && !inner.contains(document.activeElement)) inner.focus()
  }, [taskId, load.status])

  // Retry removes its own button: focus goes to the panel, and the result is announced.
  const retry = () => {
    setRetried(taskId)
    load.retry()
    document.querySelector('dialog[open] .modal__inner')?.focus()
  }

  // Every state keeps the same header actions (the stepper stays mounted), so stepping through cards
  // keeps focus on the button pressed. Copy link only once the issue is shown.
  const headActions = withCopy => (
    <>
      <Stepper id={taskId} />
      {withCopy ? (
        <button type="button" className="icon-btn" aria-label="Copy link to this issue" onClick={copyLink}>
          <Icon name="link" />
        </button>
      ) : null}
    </>
  )
  const frame = (eyebrow, title, body) => (
    <Modal side wide open onClose={closePanel} eyebrow={eyebrow} title={title} actions={headActions(false)}>{body}</Modal>
  )
  if (!taskId) return <Modal side wide open={false} onClose={closePanel} title="" />
  if (load.status === 'loading') return frame('Issue', taskId, <PanelSkeleton id={taskId} />)
  if (load.status === 'error') {
    return frame('Issue', taskId, (
      <PanelState
        icon="triangle-alert"
        tone="error"
        title={`${taskId} could not be loaded.`}
        actions={(
          <>
            <button type="button" className="btn btn--primary" onClick={retry}><Icon name="rotate-ccw" />Retry</button>
            <button type="button" className="btn btn--secondary" onClick={closePanel}>Close</button>
          </>
        )}
      >
        {load.error} Nothing was changed.
      </PanelState>
    ))
  }
  if (!task) {
    return frame(`Issue · ${taskId}`, 'Issue not found', (
      <PanelState
        icon="search"
        title={`There is no issue ${taskId}.`}
        actions={(
          <>
            <a className="btn btn--primary" href="#/board"><Icon name="columns-3" />Open the board</a>
            <button type="button" className="btn btn--secondary" onClick={closePanel}>Close</button>
          </>
        )}
      >
        It may have been deleted, or the link has a typo. Find the issue on the board or search for it.
      </PanelState>
    ))
  }
  // A role that may not see the issue gets its id and why, nothing of its content.
  if (!canSee(task, role.id)) {
    return frame(`Issue · ${task.id}`, 'Not shared with you', (
      <PanelState
        icon="lock"
        title={`${task.id} is assigned to someone else.`}
        actions={<button type="button" className="btn btn--secondary" onClick={closePanel}>Close</button>}
      >
        As {role.label} you can open only the issues assigned to you. Ask the project manager to share it if you need it.
      </PanelState>
    ))
  }
  return (
    <Modal
      side
      wide
      open
      onClose={closePanel}
      eyebrow={`${type.label} · ${task.id} · ${memberById[task.assignee].name}`}
      title={task.title}
      actions={headActions(true)}
    >
      {retried === task.id ? <p className="sr-only" role="status">{task.id} loaded.</p> : null}
      <TaskEditor key={task.id + ':' + task.status + ':' + version + ':' + role.id} task={task} onLogged={() => setVersion(v => v + 1)} />
    </Modal>
  )
}
