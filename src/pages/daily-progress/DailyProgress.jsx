import { useMemo, useRef, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { DAILY_TEAMS } from '../../data/dailyProgress.js'
import { memberById } from '../../data/lookup.js'
import { phaseLabels } from '../../data/schedule.js'
import { meetingDayOf, planSpan, reportCutoff } from '../../lib/dailyProgress.js'
import { TODAY, formatDate } from '../../lib/dates.js'
import { mockMode, useMockLoad } from '../../lib/mockApi.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { useDb } from '../../store/db.js'
import DailyLog from './DailyLog.jsx'
import DocumentPlan from './DocumentPlan.jsx'
import ApprovalPanel, { pendingChanges } from './ApprovalPanel.jsx'
import { useRole } from '../../lib/permissions.js'
import { canApproveProgress, canLogProgress } from '../../store/actions.js'
import { CURRENT_MEMBER_ID } from '../../data/team.js'
import EntryForm from './EntryForm.jsx'
import './daily-progress.css'

// Phases reported as a document plan (UR, DR); the others use the daily log.
const DOCUMENT_PHASES = ['Requirement', 'Design']
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** The view a project opens on: the document plan running today, else the daily log. */
function defaultView(plans) {
  const running = plans.find(p => {
    const span = planSpan(p)
    return span.start <= TODAY && TODAY <= span.end
  })
  return running ? running.phase : 'log'
}

/** Route "/daily": Daily Progress of one project, as a document plan (UR, DR) or a daily log. */
export default function DailyProgress() {
  const db = useDb()
  const { params } = useHashRoute()
  const mock = mockMode(params)
  const projectId = db.projects.some(p => p.id === params.get('project')) ? params.get('project') : 'crm'
  const project = db.projects.find(p => p.id === projectId) ?? db.projects[0]
  const labels = useMemo(() => phaseLabels(db.phaseNames, project?.id), [db.phaseNames, project?.id])

  const plans = mock === 'empty' ? [] : db.docPlans.filter(p => p.projectId === project?.id)
  const views = ['log', ...DOCUMENT_PHASES]
  const view = views.includes(params.get('view')) ? params.get('view') : defaultView(plans)
  const plan = plans.find(p => p.phase === view)
  const entries = mock === 'empty' ? [] : db.dailyEntries.filter(e => e.projectId === project?.id)
  const team = (DAILY_TEAMS[project?.id] ?? []).map(id => memberById[id]).filter(Boolean)
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') && params.get('date') <= TODAY ? params.get('date') : TODAY

  const meetingDay = meetingDayOf(project?.id)
  const cutoff = reportCutoff(TODAY, meetingDay)
  const load = useMockLoad(`daily:${project?.id}:${view}`, mock)

  const role = useRole()
  const canApprove = canApproveProgress(role.id)
  const [approvalsOpen, setApprovalsOpen] = useState(false)
  // The first entry of a project with none yet is logged from the empty state.
  const [firstEntry, setFirstEntry] = useState(false)
  const canLog = canLogProgress(role.id) && team.some(m => m.id === CURRENT_MEMBER_ID)
  const waiting = pendingChanges(entries, plans)
  const heading = useRef(null)
  const [retried, setRetried] = useState(false)
  const retry = () => {
    setRetried(true)
    load.retry()
    heading.current?.focus()
  }

  if (!project) return null

  const viewLabel = view === 'log' ? 'Daily log' : `${labels[view]} daily plan`
  const viewOptions = [
    { value: 'log', label: 'Daily log' },
    ...DOCUMENT_PHASES.map(phase => ({ value: phase, label: labels[phase] })),
  ]
  const hasData = view === 'log' ? team.length > 0 && entries.length > 0 : Boolean(plan?.functions.length)

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow={`${project.code} · Daily Progress`}
          eyebrowIcon="notebook-pen"
          title="Daily Progress"
          summary={load.status === 'loading' ? `${project.name} · loading…`
            : load.status === 'error' ? `${project.name} · not loaded`
              : `${project.name} · ${viewLabel} · weekly report up to ${WEEKDAY_NAMES[(meetingDay + 6) % 7]} ${formatDate(cutoff)}, the day before the ${WEEKDAY_NAMES[meetingDay]} meeting`}
        />

        <section className="card" aria-labelledby="dp-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="dp-title" className="card-title" ref={heading} tabIndex={-1}>Report as</h2>
              <span className="hint">
                {labels.Requirement} and {labels.Design} follow a daily plan per function. From {labels.Development} on, each person logs their day per task.
              </span>
              <span className="sr-only" role="status">
                {retried && load.status === 'ready' ? `Daily Progress loaded: ${viewLabel}.` : ''}
              </span>
            </div>
            <div className="wrap-row">
              <label className="dp-field">
                <span className="label-sm">Project</span>
                <select className="select-field" value={project.id} onChange={e => setHashParams({ project: e.target.value, view: null, date: null })}>
                  {db.projects.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
                </select>
              </label>
              <Segmented label="View" options={viewOptions} value={view} onChange={value => setHashParams({ view: value })} />
              {canApprove && load.status === 'ready' ? (
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => setApprovalsOpen(true)}>
                  <Icon name="badge-check" />
                  Approvals
                  <span className={'dp-count' + (waiting.length ? ' is-waiting' : '')}>{waiting.length}<span className="sr-only"> waiting</span></span>
                </button>
              ) : null}
            </div>
          </div>
        </section>

        {load.status === 'loading' ? <Skeleton view={view} /> : null}
        {load.status === 'error' ? (
          <div className="card dp-state dp-state--error" role="alert">
            <Icon name="triangle-exclamation-point" />
            <p><strong>Daily Progress could not be loaded.</strong> {load.error}</p>
            <button type="button" className="btn btn--primary btn--sm" onClick={retry}>
              <Icon name="rotate-ccw" />
              Retry
            </button>
          </div>
        ) : null}
        {load.status !== 'ready' ? null : !hasData ? (
          <EmptyState view={view} project={project} team={team} plan={plan} labels={labels} canLog={canLog} onLog={() => setFirstEntry(true)} />
        ) : view === 'log' ? (
          <DailyLog
            project={project}
            entries={entries}
            team={team}
            date={date}
            today={TODAY}
            cutoff={cutoff}
            labels={labels}
            onDate={value => setHashParams({ date: value === TODAY ? null : value })}
          />
        ) : (
          <DocumentPlan key={plan.id} plan={plan} asOf={TODAY} cutoff={cutoff} meetingDay={meetingDay} phaseLabel={labels[view]} />
        )}
      </div>

      <EntryForm
        open={firstEntry}
        onClose={() => setFirstEntry(false)}
        project={project}
        member={CURRENT_MEMBER_ID}
        entry={null}
        date={TODAY}
        entries={entries}
        today={TODAY}
        labels={labels}
      />
      <ApprovalPanel open={approvalsOpen} onClose={() => setApprovalsOpen(false)} project={project} entries={entries} plans={plans} labels={labels} isAdmin={role.id === 'admin'} />
    </main>
  )
}

/** What the page shows when the view has nothing yet, and the way forward from there. */
function EmptyState({ view, project, team, plan, labels, canLog, onLog }) {
  const schedule = (
    <a className={'btn btn--sm ' + (canLog && view === 'log' && team.length ? 'btn--secondary' : 'btn--primary')} href={`#/schedule?project=${project.id}`}>
      <Icon name="chart-gantt" />
      Open Master Schedule
    </a>
  )
  let title
  let text
  let action = schedule
  if (view !== 'log') {
    title = plan ? `The ${labels[view]} daily plan has no functions yet.` : `No ${labels[view]} daily plan.`
    text = plan
      ? `Add the ${labels[view]} documents of ${project.name} to the plan, one row per function with its vendor and user PIC, to see the daily marks and the weekly summary.`
      : `Plan the ${labels[view]} documents of ${project.name} per function: start, finish, IS review and user review. The plan follows the dates of the ${labels[view]} phase.`
  } else if (!team.length) {
    title = `No one logs daily progress on ${project.name} yet.`
    text = `People are added to the daily log when they are assigned to ${project.name} from ${labels.Development} on. Until then, follow the project on the Master Schedule.`
  } else {
    title = 'No daily progress yet.'
    text = `${team.length} ${team.length === 1 ? 'person logs' : 'people log'} their hours, progress and blockers here each work day, per task. The weekly recap for the report fills in from these entries.`
    if (canLog) {
      action = (
        <div className="wrap-row dp-state__actions">
          <button type="button" className="btn btn--primary btn--sm" onClick={onLog}>
            <Icon name="plus" />
            Log your first day
          </button>
          {schedule}
        </div>
      )
    }
  }
  return (
    <section className="card dp-state" aria-labelledby="dp-empty-title">
      <Icon name="notebook-pen" />
      <h2 id="dp-empty-title" className="dp-state__title">{title}</h2>
      <p>{text}</p>
      {action}
    </section>
  )
}

/** Placeholder in the shape of the view that is loading: status tiles, then a table. */
function Skeleton({ view }) {
  return (
    <div className="dp-skeleton-wrap" aria-busy="true" aria-label={`Loading the ${view === 'log' ? 'daily log' : 'daily plan'}`}>
      <div className="dp-stats" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="dp-stat">
            <span className="skeleton" style={{ width: 72, height: 10 }}></span>
            <span className="skeleton" style={{ width: 48, height: 22 }}></span>
            <span className="skeleton" style={{ width: 110, height: 10 }}></span>
          </div>
        ))}
      </div>
      <div className="card dp-skeleton" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="dp-skeleton__row">
            <span className="skeleton" style={{ width: view === 'log' ? 140 : 180, height: 12 }}></span>
            <span className="skeleton" style={{ width: `${30 + (i % 3) * 15}%`, height: 12 }}></span>
          </div>
        ))}
      </div>
    </div>
  )
}
