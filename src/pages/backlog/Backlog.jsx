import Avatar from '../../components/ui/Avatar.jsx'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { PRIORITY_TONE } from '../../components/ui/TaskCard.jsx'
import { SPRINT_STATES } from '../../data/sprints.js'
import { TASK_STATUSES, issueType } from '../../data/tasks.js'
import { memberById } from '../../data/lookup.js'
import { TODAY, formatShort } from '../../lib/dates.js'
import { mockMode, useMockLoad } from '../../lib/mockApi.js'
import { sprintBoard, sprintDays, sprintProjects } from '../../lib/backlog.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { useDb } from '../../store/db.js'
import './backlog.css'

const VIEWS = [
  { value: 'backlog', label: 'Backlog' },
  { value: 'sprint', label: 'Active sprint' },
]
const statusOf = Object.fromEntries(TASK_STATUSES.map(s => [s.id, s]))
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const pointsText = n => `${n} ${n === 1 ? 'pt' : 'pts'}`

/**
 * Route "/backlog": the Agile side of a project (PRD Module 7). The Backlog view lists the active
 * and planned sprints, then the backlog in priority order, then the closed sprints. The Active
 * sprint view shows the running sprint's goal, days left and its items by status. ?project picks
 * the project, ?view the view.
 */
export default function Backlog() {
  const db = useDb()
  const { params } = useHashRoute()
  const mock = mockMode(params)
  const projects = sprintProjects(db)
  const withSprints = projects.find(p => db.sprints.some(s => s.projectId === p.id))
  const projectId = projects.some(p => p.id === params.get('project')) ? params.get('project') : (withSprints ?? projects[0])?.id
  const project = projects.find(p => p.id === projectId)
  const view = VIEWS.some(v => v.value === params.get('view')) ? params.get('view') : 'backlog'
  const load = useMockLoad(`backlog:${projectId}`, mock)
  const board = projectId && mock !== 'empty' ? sprintBoard(db, projectId) : null

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow="Delivery · Backlog & Sprint"
          eyebrowIcon="list-ordered"
          title="Backlog & Sprint"
          summary="The Agile side of a project: the backlog in priority order with story points, the sprints planned from it, and the sprint that is running now. The master schedule keeps the Waterfall plan."
        />

        <section className="card bl-toolbar" aria-label="Project and view">
          <label className="bl-field">
            <span className="label-sm">Project</span>
            <select className="select-field" value={projectId ?? ''} onChange={e => setHashParams({ project: e.target.value })} disabled={!projects.length}>
              {projects.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
            </select>
          </label>
          <Segmented label="View" options={VIEWS} value={view} onChange={value => setHashParams({ view: value === 'backlog' ? null : value })} />
          {project ? <span className="hint bl-toolbar__note">{project.method} project · PIC {project.pic}</span> : null}
        </section>

        {load.status === 'loading' ? <BacklogSkeleton /> : load.status === 'error' ? (
          <section className="card bl-state" role="alert">
            <Icon name="triangle-alert" />
            <p className="bl-state__title">The backlog did not load.</p>
            <p className="hint">{load.error} Try again.</p>
            <button type="button" className="btn btn--secondary btn--sm" onClick={load.retry}>
              <Icon name="rotate-ccw" />
              Retry
            </button>
          </section>
        ) : !board ? (
          <section className="card bl-state">
            <Icon name="list-ordered" />
            <p className="bl-state__title">No project runs sprints yet.</p>
            <p className="hint">Agile and Hybrid projects show here once they have a backlog.</p>
          </section>
        ) : (
          <>
            <SprintStats board={board} />
            {view === 'backlog' ? <BacklogView board={board} /> : <SprintView board={board} />}
          </>
        )}
      </div>
    </main>
  )
}

function SprintStats({ board }) {
  const active = board.active
  const days = active ? sprintDays(active.sprint, TODAY) : null
  const recent = board.closed.slice(0, 3)
  const velocity = recent.length ? Math.round(recent.reduce((s, r) => s + r.done, 0) / recent.length) : null
  return (
    <section className="bl-stats" aria-label="Sprint summary">
      <div className="bl-stat bl-stat--brand">
        <span className="label-sm">Active sprint</span>
        <span className="bl-stat__value">{active ? active.sprint.name : 'None'}</span>
        <span className="meta-text">{active ? `${plural(days.left, 'work day')} left of ${days.total}` : board.planned.length ? `${board.planned[0].sprint.name} starts ${formatShort(board.planned[0].sprint.start)}` : 'No sprint planned yet'}</span>
      </div>
      <div className="bl-stat">
        <span className="label-sm">Sprint points done</span>
        <span className="bl-stat__value">{active ? `${active.done} of ${active.points}` : '–'}</span>
        <span className="meta-text">{active ? `${plural(active.items.length, 'item')} in the sprint` : 'No sprint running'}</span>
      </div>
      <div className="bl-stat">
        <span className="label-sm">Average velocity</span>
        <span className="bl-stat__value">{velocity != null ? pointsText(velocity) : '–'}</span>
        <span className="meta-text">{recent.length ? `Completed, last ${plural(recent.length, 'closed sprint')}` : 'No closed sprint yet'}</span>
      </div>
      <div className="bl-stat">
        <span className="label-sm">Backlog</span>
        <span className="bl-stat__value">{pointsText(board.backlogPoints)}</span>
        <span className="meta-text">{plural(board.backlog.length, 'item')}{board.unestimated ? `, ${board.unestimated} not estimated` : ''}</span>
      </div>
    </section>
  )
}

function BacklogView({ board }) {
  return (
    <div className="layout-stack bl-plan">
      {board.active ? <SprintCard row={board.active} /> : null}
      {board.planned.map(row => <SprintCard key={row.sprint.id} row={row} />)}

      <section className="card bl-section" aria-labelledby="bl-backlog-title">
        <div className="bl-section__head">
          <div className="bl-section__title">
            <h2 id="bl-backlog-title" className="card-title">Backlog</h2>
            <span className="bl-count">{board.backlog.length}</span>
          </div>
          <span className="hint">Highest priority first; the top items go into the next sprint.</span>
          <span className="bl-points">{pointsText(board.backlogPoints)}</span>
        </div>
        {board.backlog.length ? (
          <ol className="bl-items">
            {board.backlog.map((t, i) => <ItemRow key={t.id} task={t} rank={i + 1} />)}
          </ol>
        ) : (
          <p className="bl-empty hint">The backlog is empty: every open item is in a sprint.</p>
        )}
      </section>

      {board.closed.length ? (
        <details className="card bl-section bl-closed">
          <summary className="bl-section__head">
            <span className="bl-section__title">
              <span className="card-title">Closed sprints</span>
              <span className="bl-count">{board.closed.length}</span>
            </span>
            <span className="hint">Points committed and completed per sprint.</span>
          </summary>
          <ul className="bl-closed__list">
            {board.closed.map(({ sprint, points, done }) => (
              <li key={sprint.id} className="bl-closed__item">
                <span className="bl-closed__name">{sprint.name}</span>
                <span className="meta-text">{formatShort(sprint.start)} to {formatShort(sprint.end)}</span>
                <span className="bl-closed__goal">{sprint.goal}</span>
                <span className="bl-points">{done} of {pointsText(points)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  )
}

function SprintCard({ row }) {
  const { sprint, items, points, done, unestimated } = row
  const state = SPRINT_STATES[sprint.state]
  const titleId = `bl-${sprint.id}`
  return (
    <section className={'card bl-section bl-sprint bl-sprint--' + sprint.state} aria-labelledby={titleId}>
      <div className="bl-section__head">
        <div className="bl-section__title">
          <h2 id={titleId} className="card-title">{sprint.name}</h2>
          <Tag tone={state.tone}>{state.label}</Tag>
          <span className="bl-count">{items.length}</span>
        </div>
        <span className="meta-text">{formatShort(sprint.start)} to {formatShort(sprint.end)}</span>
        <span className="bl-points">{sprint.state === 'active' ? `${done} of ${pointsText(points)} done` : pointsText(points)}</span>
      </div>
      <p className="bl-goal"><span className="label-sm">Goal</span>{sprint.goal}</p>
      {unestimated ? <p className="hint bl-goal">{plural(unestimated, 'item')} not estimated yet.</p> : null}
      {items.length ? (
        <ul className="bl-items">
          {items.map(t => <ItemRow key={t.id} task={t} />)}
        </ul>
      ) : (
        <p className="bl-empty hint">Nothing planned in this sprint yet.</p>
      )}
    </section>
  )
}

function ItemRow({ task, rank, showStatus = true }) {
  const type = issueType(task)
  const status = statusOf[task.status]
  const member = memberById[task.assignee]
  return (
    <li className={'bl-item' + (task.status === 'done' ? ' is-done' : '')}>
      {rank != null ? <span className="bl-item__rank" aria-label={`Rank ${rank}`}>{rank}</span> : null}
      <span className="bl-item__type" title={type.label}>
        <Icon name={type.icon} />
        <span className="sr-only">{type.label}</span>
      </span>
      <span className="bl-item__main">
        <a className="bl-item__title" href={`#/board?task=${task.id}`}>
          <span className="meta-text">{task.id}</span> {task.title}
        </a>
      </span>
      <span className="bl-item__meta">
        <Tag tone={PRIORITY_TONE[task.priority]}>{task.priority}</Tag>
        {status && showStatus ? <Tag tone={status.tone}>{status.label}</Tag> : null}
        {member ? (
          <span className="bl-item__who" title={member.name}>
            <Avatar name={member.name} size="sm" />
            <span className="bl-item__name">{member.name.split(' ')[0]}</span>
          </span>
        ) : null}
        <span className={'bl-pts' + (task.points == null ? ' bl-pts--none' : '')} title={task.points == null ? 'Not estimated' : `${task.points} story points`}>
          {task.points ?? '–'}
          <span className="sr-only">{task.points == null ? ' not estimated' : ' story points'}</span>
        </span>
      </span>
    </li>
  )
}

function SprintView({ board }) {
  const active = board.active
  if (!active) {
    const next = board.planned[0]
    return (
      <section className="card bl-state">
        <Icon name="calendar" />
        <p className="bl-state__title">No sprint is running.</p>
        <p className="hint">{next ? `${next.sprint.name} is planned for ${formatShort(next.sprint.start)} to ${formatShort(next.sprint.end)}.` : 'Plan a sprint from the backlog first.'}</p>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => setHashParams({ view: null })}>Open the backlog</button>
      </section>
    )
  }
  const { sprint, items, points, done } = active
  const days = sprintDays(sprint, TODAY)
  const share = points ? Math.round((done / points) * 100) : 0
  return (
    <div className="layout-stack">
      <section className="card bl-section bl-current" aria-labelledby="bl-current-title">
        <div className="bl-section__head">
          <div className="bl-section__title">
            <h2 id="bl-current-title" className="card-title">{sprint.name}</h2>
            <Tag tone="info">Active</Tag>
          </div>
          <span className="meta-text">{formatShort(sprint.start)} to {formatShort(sprint.end)} · {plural(days.left, 'work day')} left of {days.total}</span>
        </div>
        <p className="bl-goal"><span className="label-sm">Goal</span>{sprint.goal}</p>
        <div className="bl-current__progress">
          <span className="meta-text">{done} of {pointsText(points)} done ({share}%)</span>
          <ProgressBar value={share} tone="var(--color-positive)" />
        </div>
      </section>

      <div className="bl-columns">
        {TASK_STATUSES.map(s => {
          const own = items.filter(t => t.status === s.id)
          return (
            <section key={s.id} className="card bl-column" aria-labelledby={`bl-col-${s.id}`}>
              <div className="bl-column__head">
                <h3 id={`bl-col-${s.id}`} className="bl-column__title">{s.label}</h3>
                <span className="bl-count">{own.length}</span>
                <span className="bl-points">{pointsText(own.reduce((sum, t) => sum + (t.points ?? 0), 0))}</span>
              </div>
              {own.length ? (
                <ul className="bl-items bl-items--stacked">
                  {own.map(t => <ItemRow key={t.id} task={t} showStatus={false} />)}
                </ul>
              ) : <p className="bl-empty hint">Nothing {s.label.toLowerCase()}.</p>}
            </section>
          )
        })}
      </div>
    </div>
  )
}

function BacklogSkeleton() {
  return (
    <div className="layout-stack" role="status" aria-label="Loading the backlog">
      <div className="bl-stats" aria-hidden="true">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="bl-stat">
            <span className="skeleton" style={{ width: 90, height: 10 }} />
            <span className="skeleton" style={{ width: 70, height: 22 }} />
            <span className="skeleton" style={{ width: 130, height: 10 }} />
          </div>
        ))}
      </div>
      {[5, 3, 6].map((rows, i) => (
        <div key={i} className="card bl-section" aria-hidden="true">
          <div className="bl-section__head">
            <span className="skeleton" style={{ width: 140, height: 16 }} />
          </div>
          <div className="bl-items">
            {Array.from({ length: rows }, (_, r) => (
              <div key={r} className="bl-item">
                <span className="skeleton" style={{ width: 18, height: 18 }} />
                <span className="skeleton" style={{ width: `${40 + ((r * 13) % 35)}%`, height: 12 }} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
