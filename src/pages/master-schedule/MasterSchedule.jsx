import { useEffect, useMemo, useRef } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { SCHEDULE_PHASES } from '../../data/schedule.js'
import { useDb } from '../../store/db.js'
import { buildFunctionTree } from '../../lib/functionTree.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { mockMode, useMockLoad } from '../../lib/mockApi.js'
import { TODAY, addDays, daysBetween, formatDate, monthLabel, monthRange, toDate, weekStart, workDays } from '../../lib/dates.js'
import './master-schedule.css'

// Week zoom: one day is DAY_PX wide, one week WEEK_PX. Zoom levels come with a later task.
const DAY_PX = 5
const WEEK_PX = DAY_PX * 7

const STATE = {
  done: { label: 'Done', tone: 'positive', color: 'var(--color-positive)' },
  late: { label: 'Late', tone: 'danger', color: 'var(--color-danger)' },
  active: { label: 'In progress', tone: 'info', color: 'var(--color-accent)' },
  planned: { label: 'Not started', tone: 'neutral', color: 'var(--color-text-faint)' },
}

function itemState(item) {
  if (item.progress >= 100) return 'done'
  if (item.baselineEnd < TODAY) return 'late'
  if (item.progress > 0 || item.actualStart) return 'active'
  return 'planned'
}

// Every Function List node by id, so a linked item shows its function's rolled-up progress.
function nodesById(modules) {
  const out = new Map()
  const walk = node => {
    out.set(node.id, node)
    node.children.forEach(walk)
  }
  modules.forEach(m => m.children.forEach(walk))
  return out
}

/** Items of one project grouped by phase (PRD order), with each phase's span and progress. */
function buildSchedule(items, functionNodes) {
  const rows = items.map(item => {
    const fn = item.functionId ? functionNodes.get(item.functionId) : null
    const progress = item.isMilestone ? (item.actualEnd ? 100 : 0) : fn ? fn.progress : item.progress
    const days = item.isMilestone ? 0 : workDays(item.baselineStart, item.baselineEnd)
    const row = { ...item, fn, progress, days }
    return { ...row, state: itemState(row) }
  })
  const phases = SCHEDULE_PHASES.map(name => {
    const children = rows
      .filter(r => r.phase === name)
      .sort((a, b) => a.baselineStart.localeCompare(b.baselineStart) || a.baselineEnd.localeCompare(b.baselineEnd))
    if (!children.length) return null
    const start = children.reduce((min, r) => (r.baselineStart < min ? r.baselineStart : min), children[0].baselineStart)
    const end = children.reduce((max, r) => (r.baselineEnd > max ? r.baselineEnd : max), children[0].baselineEnd)
    // Phase progress: work-day weighted, so a 30-day item counts more than a 5-day one. Milestones weigh nothing.
    const work = children.filter(r => !r.isMilestone)
    const weight = work.reduce((sum, r) => sum + r.days, 0)
    const progress = weight ? Math.round(work.reduce((sum, r) => sum + r.progress * r.days, 0) / weight) : 0
    return { name, children, start, end, days: workDays(start, end), progress }
  }).filter(Boolean)
  return { phases, rows }
}

/** Visible window: whole weeks, one spare week before the first item and two after the last. */
function buildRange(rows) {
  const first = rows.reduce((min, r) => (r.baselineStart < min ? r.baselineStart : min), TODAY)
  const last = rows.reduce((max, r) => (r.baselineEnd > max ? r.baselineEnd : max), TODAY)
  const start = addDays(weekStart(first), -7)
  const end = addDays(weekStart(last), 20)
  const weeks = []
  for (let day = start; day <= end; day = addDays(day, 7)) weeks.push(day)
  const x = iso => daysBetween(start, iso) * DAY_PX
  const months = monthRange(start.slice(0, 7), end.slice(0, 7)).map((ym, i) => {
    const from = i === 0 ? start : ym + '-01'
    const [y, m] = ym.split('-').map(Number)
    const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)
    const to = next > end ? addDays(end, 7) : next
    const label = i === 0 || m === 1 ? `${monthLabel(ym)} ${y}` : monthLabel(ym)
    return { ym, label, left: x(from), width: x(to) - x(from) }
  })
  return { start, weeks, months, width: weeks.length * WEEK_PX, x }
}

function Progress({ value }) {
  return (
    <span className="ms-progress">
      <ProgressBar value={value} tone={value >= 100 ? 'var(--color-positive)' : 'var(--color-accent)'} />
      <span className="ms-progress__value">{value}%</span>
    </span>
  )
}

function Bar({ row, range }) {
  const state = STATE[row.state]
  const left = range.x(row.baselineStart)
  const title = row.isMilestone
    ? `${row.name} · ${formatDate(row.baselineStart)} · ${row.progress === 100 ? 'reached' : 'pending'}`
    : `${row.name} · ${formatDate(row.baselineStart)} to ${formatDate(row.baselineEnd)} · ${row.progress}% · ${state.label}`
  if (row.isMilestone) {
    return <span className={'ms-milestone ms-milestone--' + row.state} style={{ left: left + DAY_PX / 2, '--bar': state.color }} title={title} aria-hidden="true"></span>
  }
  const width = range.x(row.baselineEnd) + DAY_PX - left
  return (
    <span className={'ms-bar ms-bar--' + row.state} style={{ left, width, '--bar': state.color }} title={title} aria-hidden="true">
      <span className="ms-bar__fill" style={{ width: row.progress + '%' }}></span>
    </span>
  )
}

// One timeline cell: week grid, the bar and the Today line.
function Track({ range, children }) {
  return (
    <td className="ms-track">
      <div className="ms-track__inner" style={{ width: range.width }}>
        {children}
        <span className="ms-today" style={{ left: range.x(TODAY) + DAY_PX / 2 }} aria-hidden="true"></span>
      </div>
    </td>
  )
}

function ItemRow({ row, range }) {
  const state = STATE[row.state]
  return (
    <tr className={'ms-row' + (row.isMilestone ? ' ms-row--milestone' : '')}>
      <th scope="row" className="ms-col ms-col--name">
        <span className="ms-name">
          <span className="ms-name__title">
            {row.isMilestone ? <Icon name="diamond" /> : null}
            {row.name}
          </span>
          <span className="ms-name__meta">
            <span className="mono-faint">{row.fn ? row.fn.code : row.isMilestone ? 'Milestone' : row.phase}</span>
            {row.state === 'late' ? <Tag tone="danger">{row.isMilestone ? 'Missed' : 'Late'}</Tag> : null}
          </span>
        </span>
      </th>
      <td className="ms-col ms-col--start mono">{formatDate(row.baselineStart)}</td>
      <td className="ms-col ms-col--end mono">{row.isMilestone ? <span className="hint">Same day</span> : formatDate(row.baselineEnd)}</td>
      <td className="ms-col ms-col--days num">{row.days}</td>
      <td className="ms-col ms-col--progress">
        {row.isMilestone ? (
          row.progress === 100 ? <Tag tone="positive">Reached</Tag> : <span className="hint">Pending</span>
        ) : <Progress value={row.progress} />}
        {row.state !== 'late' && !row.isMilestone ? <span className="sr-only">, {state.label}</span> : null}
      </td>
      <Track range={range}><Bar row={row} range={range} /></Track>
    </tr>
  )
}

function PhaseRows({ phase, range }) {
  const left = range.x(phase.start)
  const width = range.x(phase.end) + DAY_PX - left
  const id = 'ms-phase-' + phase.name.toLowerCase().replace(/[^a-z]+/g, '-')
  return (
    <tbody aria-labelledby={id}>
      <tr className="ms-row ms-row--phase">
        <th scope="rowgroup" id={id} className="ms-col ms-col--name">
          <span className="ms-name">
            <span className="ms-name__title">{phase.name}</span>
            <span className="mono-faint">{phase.children.length} {phase.children.length === 1 ? 'item' : 'items'}</span>
          </span>
        </th>
        <td className="ms-col ms-col--start mono">{formatDate(phase.start)}</td>
        <td className="ms-col ms-col--end mono">{formatDate(phase.end)}</td>
        <td className="ms-col ms-col--days num">{phase.days}</td>
        <td className="ms-col ms-col--progress"><Progress value={phase.progress} /></td>
        <Track range={range}>
          <span className="ms-summary" style={{ left, width }} title={`${phase.name} · ${formatDate(phase.start)} to ${formatDate(phase.end)} · ${phase.progress}%`} aria-hidden="true"></span>
        </Track>
      </tr>
      {phase.children.map(row => <ItemRow key={row.id} row={row} range={range} />)}
    </tbody>
  )
}

function TimelineHead({ range }) {
  return (
    <th scope="col" className="ms-track ms-track--head">
      <span className="sr-only">Timeline, one column per week</span>
      <div className="ms-track__inner" style={{ width: range.width }} aria-hidden="true">
        <div className="ms-months">
          {range.months.map(m => <span key={m.ym} className="ms-month" style={{ left: m.left, width: m.width }}>{m.label}</span>)}
        </div>
        <div className="ms-weeks">
          {range.weeks.map(w => <span key={w} className="ms-week" style={{ width: WEEK_PX }}>{toDate(w).getUTCDate()}</span>)}
        </div>
        <span className="ms-today ms-today--head" style={{ left: range.x(TODAY) + DAY_PX / 2 }}>
          <span className="ms-today__chip">Today</span>
        </span>
      </div>
    </th>
  )
}

function Legend() {
  return (
    <ul className="ms-legend" aria-label="Legend">
      {Object.entries(STATE).map(([key, s]) => (
        <li key={key}><span className={'ms-legend__bar ms-bar--' + key} style={{ '--bar': s.color }}></span>{s.label}</li>
      ))}
      <li><span className="ms-legend__milestone"></span>Milestone</li>
      <li><span className="ms-legend__today"></span>Today ({formatDate(TODAY)})</li>
    </ul>
  )
}

function ScheduleSkeleton() {
  const rows = [0, 1, 1, 0, 1, 1, 1]
  return (
    <div className="ms-skeleton" role="status" aria-live="polite">
      <span className="sr-only">Loading the Master Schedule…</span>
      {rows.map((depth, i) => (
        <div key={i} className="ms-skeleton__row" aria-hidden="true">
          <span className="skeleton" style={{ width: depth ? '70%' : '45%', height: 14 }}></span>
          <span className="skeleton" style={{ width: 84, height: 12 }}></span>
          <span className="skeleton" style={{ width: 84, height: 12 }}></span>
          <span className="ms-skeleton__track">
            <span className="skeleton" style={{ marginLeft: `${8 + i * 9}%`, width: `${18 + (i % 3) * 8}%`, height: depth ? 12 : 6 }}></span>
          </span>
        </div>
      ))}
    </div>
  )
}

/** Route "/schedule": Master Schedule (Waterfall Gantt) of one project, grouped by phase, on a week scale. */
export default function MasterSchedule() {
  const db = useDb()
  const { params } = useHashRoute()
  const mock = mockMode(params)
  const projectId = db.projects.some(p => p.id === params.get('project')) ? params.get('project') : 'crm'
  const load = useMockLoad('schedule:' + projectId, mock)
  const project = db.projects.find(p => p.id === projectId) ?? db.projects[0]

  const items = useMemo(
    () => (mock === 'empty' ? [] : db.scheduleItems.filter(i => i.projectId === project?.id)),
    [db.scheduleItems, project?.id, mock],
  )
  const tree = useMemo(() => buildFunctionTree(db.modules, db.functions, project?.id), [db.modules, db.functions, project?.id])
  const schedule = useMemo(() => buildSchedule(items, nodesById(tree.modules)), [items, tree.modules])
  const range = useMemo(() => buildRange(schedule.rows), [schedule.rows])
  const baseline = db.scheduleRevisions
    .filter(r => r.projectId === project?.id && r.status === 'Approved')
    .sort((a, b) => b.version - a.version)[0]
  const withSchedule = new Set(db.scheduleItems.map(i => i.projectId))

  const scroller = useRef(null)
  const ready = load.status === 'ready' && schedule.rows.length > 0
  // Bring Today into view, 60% of the way across the part of the timeline that is not frozen.
  const jumpToToday = (behavior = 'smooth') => {
    const el = scroller.current
    const head = el?.querySelector('thead .ms-track--head')
    const row = el?.querySelector('tbody tr')
    if (!head || !row) return
    const frozen = [...row.querySelectorAll('.ms-col')]
      .filter(cell => getComputedStyle(cell).position === 'sticky')
      .reduce((sum, cell) => sum + cell.offsetWidth, 0)
    const visible = el.clientWidth - frozen
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: Math.max(0, head.offsetLeft + range.x(TODAY) - frozen - visible * 0.6), behavior: reduce ? 'auto' : behavior })
  }
  useEffect(() => {
    if (ready) jumpToToday('auto')
    // Only when a schedule appears or the project changes, not on every render.
  }, [ready, project?.id])

  if (!project) return null

  const first = schedule.rows.length ? schedule.phases[0].start : null
  const last = schedule.rows.length ? schedule.phases[schedule.phases.length - 1].end : null
  const milestones = schedule.rows.filter(r => r.isMilestone).length
  const late = schedule.rows.filter(r => r.state === 'late').length

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow={`${project.code} · Master Schedule`}
          eyebrowIcon="chart-gantt"
          title="Master Schedule"
          summary={load.status === 'loading' ? `${project.name} · loading schedule…`
            : load.status === 'error' ? `${project.name} · schedule not loaded`
              : schedule.rows.length
                ? `${project.name} · ${schedule.rows.length} items in ${schedule.phases.length} phases · ${milestones} milestones · ${formatDate(first)} to ${formatDate(last)}${late ? ` · ${late} late` : ''}`
                : `${project.name} · no schedule yet`}
        />

        <section className="card ms-card" aria-labelledby="ms-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="ms-title" className="card-title">Phases & items</h2>
              <span className="hint">
                {baseline ? `Baseline v${baseline.version}, approved by ${baseline.approvedBy} on ${formatDate(baseline.approvedAt)}. ` : ''}
                Dates are baseline dates. Work days exclude Saturdays and Sundays.
              </span>
            </div>
            <div className="wrap-row">
              <label className="ms-project">
                <span className="label-mono">Project</span>
                <select className="select-field" value={project.id} onChange={e => setHashParams({ project: e.target.value })}>
                  {db.projects.map(p => (
                    <option key={p.id} value={p.id}>{p.code} · {p.name}{withSchedule.has(p.id) ? '' : ' (empty)'}</option>
                  ))}
                </select>
              </label>
              {ready ? (
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => jumpToToday()}>
                  <Icon name="calendar-days" />
                  Jump to today
                </button>
              ) : null}
            </div>
          </div>

          {load.status === 'loading' ? <ScheduleSkeleton /> : null}
          {load.status === 'error' ? (
            <div className="ms-state ms-state--error" role="alert">
              <Icon name="triangle-alert" />
              <p><strong>The Master Schedule could not be loaded.</strong> {load.error}</p>
              <button type="button" className="btn btn--primary btn--sm" onClick={load.retry}>
                <Icon name="rotate-ccw" />
                Retry
              </button>
            </div>
          ) : null}
          {load.status !== 'ready' ? null : !schedule.rows.length ? (
            <div className="ms-state">
              <Icon name="chart-gantt" />
              <p><strong>No schedule yet.</strong> Plan the phases from Requirement to Hypercare, then submit baseline v1 for PM approval.</p>
              <p className="hint">Development items link to functions, so start from the Function List of {project.name}.</p>
              <a className="btn btn--primary btn--sm" href={`#/functions?project=${project.id}`}>
                <Icon name="list-tree" />
                Open Function List
              </a>
            </div>
          ) : (
            <>
              <Legend />
              <div className="table-scroll ms-scroll" ref={scroller} tabIndex={0} aria-label={`Master Schedule of ${project.name}, scrolls sideways`}>
                <table className="data-table ms-table" style={{ '--ms-timeline': range.width + 'px' }}>
                  <caption className="sr-only">Master Schedule of {project.name}: items by phase with baseline start, end, work days and progress</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="ms-col ms-col--name label-mono">Phase / item</th>
                      <th scope="col" className="ms-col ms-col--start label-mono">Start</th>
                      <th scope="col" className="ms-col ms-col--end label-mono">End</th>
                      <th scope="col" className="ms-col ms-col--days label-mono num">Days</th>
                      <th scope="col" className="ms-col ms-col--progress label-mono">Progress</th>
                      <TimelineHead range={range} />
                    </tr>
                  </thead>
                  {schedule.phases.map(phase => <PhaseRows key={phase.name} phase={phase} range={range} />)}
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
