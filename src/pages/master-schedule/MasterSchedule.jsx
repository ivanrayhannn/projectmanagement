import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Tag from '../../components/ui/Tag.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { toast, useDb } from '../../store/db.js'
import { buildFunctionTree } from '../../lib/functionTree.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { mockMode, useMockLoad } from '../../lib/mockApi.js'
import { DEPENDENCY_TYPES, buildSchedule } from '../../lib/schedule.js'
import { TODAY, formatDate, workDays } from '../../lib/dates.js'
import BaselinePanel, { RebaselineModal } from './BaselinePanel.jsx'
import PhaseNames from './PhaseNames.jsx'
import { phaseLabels } from '../../data/schedule.js'
import { canPlanSchedule } from '../../store/actions.js'
import { useRole } from '../../lib/permissions.js'
import { dragModes, draggedDates, useBarDrag } from './useBarDrag.js'
import DependencyLines from './DependencyLines.jsx'
import { ZOOM_OPTIONS, buildRange } from './timeScale.js'
import './master-schedule.css'

const COLUMN_OPTIONS = [
  { value: 'all', label: 'All columns' },
  { value: 'name', label: 'Name only' },
]

const BAR_OPTIONS = [
  { value: 'both', label: 'Actual & baseline' },
  { value: 'actual', label: 'Actual only' },
]

const STATE = {
  done: { label: 'Done', tone: 'positive', color: 'var(--color-positive)' },
  late: { label: 'Late', tone: 'danger', color: 'var(--color-danger)' },
  active: { label: 'In progress', tone: 'info', color: 'var(--color-accent)' },
  planned: { label: 'Not started', tone: 'neutral', color: 'var(--color-text-faint)' },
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

function Progress({ value }) {
  return (
    <span className="ms-progress">
      <ProgressBar value={value} tone={value >= 100 ? 'var(--color-positive)' : 'var(--color-accent)'} />
      <span className="ms-progress__value">{value}%</span>
    </span>
  )
}

// Finish variance in work days: "+5d" later than baseline, "−2d" earlier, "0d" on baseline.
const varianceText = days => (days > 0 ? `+${days}d` : days < 0 ? `\u2212${-days}d` : '0d')
const varianceTone = days => (days > 0 ? 'late' : days < 0 ? 'early' : 'even')

// Float in work days: "0d", "+4d" of slack, "−2d" when the item is already past its latest finish.
function floatText(days, spoken = false) {
  if (spoken) return days === 0 ? 'none' : `${days < 0 ? 'minus ' : ''}${Math.abs(days)} work ${Math.abs(days) === 1 ? 'day' : 'days'}`
  return days > 0 ? `+${days}d` : days < 0 ? `\u2212${-days}d` : '0d'
}

function Variance({ days, forecast }) {
  const text = varianceText(days)
  const tone = varianceTone(days)
  const spoken = days === 0 ? 'on baseline' : `${Math.abs(days)} work ${Math.abs(days) === 1 ? 'day' : 'days'} ${days > 0 ? 'later' : 'earlier'} than baseline`
  return (
    <span className={'ms-var ms-var--' + tone}>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{forecast ? 'Forecast finish ' : 'Finish '}{spoken}</span>
    </span>
  )
}

// A date cell: baseline on top, the actual or forecast date under it when it differs.
function DateCell({ baseline, current, forecast, kind }) {
  const differs = current && current !== baseline
  return (
    <span className="ms-date">
      <span>{formatDate(baseline)}</span>
      {differs ? (
        <span className={'ms-date__current' + (forecast ? ' is-forecast' : '')}>
          <span className="sr-only">{forecast ? `Forecast ${kind}` : `Actual ${kind}`} </span>
          <span aria-hidden="true">{forecast ? '\u2248 ' : ''}</span>
          {formatDate(current)}
        </span>
      ) : null}
    </span>
  )
}

// Slip label on the timeline, just past whichever ends later: the bar or its baseline.
function SlipLabel({ range, end, baselineEnd, days, gap = 6 }) {
  if (!days) return null
  const left = Math.max(range.x(end), range.x(baselineEnd)) + range.dayPx + gap
  return <span className={'ms-slip ms-var--' + varianceTone(days)} style={{ left }} aria-hidden="true">{varianceText(days)}</span>
}

function span(range, start, end) {
  const left = range.x(start)
  return { left, width: range.x(end) + range.dayPx - left }
}

// Actual (or forecast) bar on top, the baseline as a thin grey bar under it.
// Pointer and keyboard props of a draggable bar or milestone; nothing for history (done items).
function dragProps(row, dragger, label) {
  const modes = dragModes(row)
  if (!modes.length) return { 'aria-hidden': 'true' }
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': label,
    'aria-describedby': 'ms-drag-help',
    'data-drag': modes.includes('move') ? 'move' : 'end',
    onPointerDown: event => dragger.pointerDown(row, modes.includes('move') ? 'move' : 'end', event),
    onKeyDown: event => dragger.keyDown(row, event),
    onBlur: () => dragger.blur(row),
  }
}

// Dates a dragged bar would take, next to it while it moves.
function DragChip({ range, dates, isMilestone }) {
  const text = isMilestone ? formatDate(dates.end) : `${formatDate(dates.start)} to ${formatDate(dates.end)} · ${workDays(dates.start, dates.end)}d`
  return (
    <span className="ms-drag-chip" style={{ left: range.x(dates.end) + range.dayPx + 12 }} role="status">
      {text}
    </span>
  )
}

// Actual (or forecast) bar on top, the baseline as a thin grey bar under it. While dragged, the bar
// shows its new dates and a dashed outline stays where it was.
function Bars({ row, range, showBaseline, showCritical, dragger }) {
  const critical = showCritical && row.critical ? ' is-critical' : ''
  const state = STATE[row.state]
  const baselineText = `baseline ${formatDate(row.baselineStart)}${row.isMilestone ? '' : ` to ${formatDate(row.baselineEnd)}`}`
  const currentText = `${row.current.forecast ? 'forecast' : 'actual'} ${formatDate(row.current.start)}${row.isMilestone ? '' : ` to ${formatDate(row.current.end)}`}`
  const title = `${row.name} · ${currentText} · ${baselineText} · ${row.isMilestone ? (row.progress === 100 ? 'reached' : 'pending') : `${row.progress}%`}`
  const dragging = dragger.drag?.row.id === row.id ? dragger.drag : null
  const dates = dragging ? draggedDates(row, dragging.mode, dragging.delta) : row.current
  const moving = dragging && dragging.delta !== 0
  const label = `Reschedule ${row.name}, ${row.isMilestone ? formatDate(dates.end) : `${formatDate(dates.start)} to ${formatDate(dates.end)}`}`
  const modes = dragModes(row)
  if (row.isMilestone) {
    return (
      <>
        {showBaseline && row.current.end !== row.baselineEnd ? (
          <span className="ms-milestone ms-milestone--baseline" style={{ left: range.x(row.baselineEnd) + range.dayPx / 2 }} aria-hidden="true"></span>
        ) : null}
        {moving ? <span className="ms-milestone ms-milestone--ghost" style={{ left: range.x(row.current.end) + range.dayPx / 2 }} aria-hidden="true"></span> : null}
        <span
          className={'ms-milestone ms-milestone--' + row.state + critical + (dragging ? ' is-dragging' : '')}
          style={{ left: range.x(dates.end) + range.dayPx / 2, '--bar': state.color }}
          title={title}
          {...dragProps(row, dragger, label)}
        ></span>
        {moving ? <DragChip range={range} dates={dates} isMilestone /> : <SlipLabel range={range} end={row.current.end} baselineEnd={row.baselineEnd} days={row.variance} gap={8} />}
      </>
    )
  }
  return (
    <>
      {moving ? <span className="ms-bar ms-bar--ghost" style={span(range, row.current.start, row.current.end)} aria-hidden="true"></span> : null}
      <span
        className={'ms-bar ms-bar--' + row.state + critical + (dragging ? ' is-dragging' : '')}
        style={{ ...span(range, dates.start, dates.end), '--bar': state.color }}
        title={title}
        {...dragProps(row, dragger, label)}
      >
        <span className="ms-bar__fill" style={{ width: row.progress + '%' }}></span>
        {modes.includes('start') ? <span className="ms-bar__handle ms-bar__handle--start" onPointerDown={event => dragger.pointerDown(row, 'start', event)} aria-hidden="true"></span> : null}
        {modes.includes('end') ? <span className="ms-bar__handle ms-bar__handle--end" onPointerDown={event => dragger.pointerDown(row, 'end', event)} aria-hidden="true"></span> : null}
      </span>
      {showBaseline ? <span className="ms-baseline" style={span(range, row.baselineStart, row.baselineEnd)} aria-hidden="true"></span> : null}
      {moving ? <DragChip range={range} dates={dates} /> : <SlipLabel range={range} end={row.current.end} baselineEnd={row.baselineEnd} days={row.variance} />}
    </>
  )
}

// One timeline cell: week grid, elapsed shading up to today, the bars and the Today line.
function Track({ range, children }) {
  const today = range.x(TODAY) + range.dayPx / 2
  return (
    <td className="ms-track">
      <div className="ms-track__inner" style={{ width: range.width }}>
        <span className="ms-past" style={{ width: today }} aria-hidden="true"></span>
        {children}
        <span className="ms-today" style={{ left: today }} aria-hidden="true"></span>
      </div>
    </td>
  )
}

function ItemRow({ row, range, showBaseline, showCritical, names, labels, dragger }) {
  const state = STATE[row.state]
  const after = row.dependsOn ? names.get(row.dependsOn) : null
  const type = DEPENDENCY_TYPES[row.dependencyType ?? 'FS']
  return (
    <tr className={'ms-row' + (row.isMilestone ? ' ms-row--milestone' : '')} data-item={row.id}>
      <th scope="row" className="ms-col ms-col--name">
        <span className="ms-name">
          <span className="ms-name__title">
            {row.isMilestone ? <Icon name="diamond" /> : null}
            {row.name}
          </span>
          <span className="ms-name__meta">
            <span className="meta-text">{row.fn ? row.fn.code : row.isMilestone ? 'Milestone' : labels[row.phase] ?? row.phase}</span>
            {showCritical && row.critical ? (
              <span className="ms-crit" title={`On the critical path · float ${floatText(row.float)}`}>
                Critical<span className="sr-only">, float {floatText(row.float, true)}</span>
              </span>
            ) : null}
            {row.state === 'late' ? <Tag tone="danger">{row.isMilestone && row.baselineEnd < TODAY ? 'Missed' : 'Late'}</Tag> : null}
            {row.conflict ? (
              <Tag tone="warning" title={`${row.conflict.from.name} ends after this ${row.isMilestone ? 'milestone' : 'item'} is due (${type})`}>Conflict</Tag>
            ) : null}
            {after ? <span className="sr-only">Depends on {after}, {type}{row.conflict ? '; the dates break this dependency' : ''}.</span> : null}
          </span>
        </span>
      </th>
      <td className="ms-col ms-col--start mono">
        <DateCell baseline={row.baselineStart} current={row.actualStart} kind="start" />
      </td>
      <td className="ms-col ms-col--end mono">
        {row.isMilestone
          ? <DateCell baseline={row.baselineEnd} current={row.current.end} forecast={row.current.forecast} kind="date" />
          : <DateCell baseline={row.baselineEnd} current={row.current.end} forecast={row.current.forecast} kind="finish" />}
      </td>
      <td className="ms-col ms-col--days num">{row.days}</td>
      <td className="ms-col ms-col--var num"><Variance days={row.variance} forecast={row.current.forecast} /></td>
      <td className="ms-col ms-col--progress">
        {row.isMilestone ? (
          row.progress === 100 ? <Tag tone="positive">Reached</Tag> : <span className="hint">Pending</span>
        ) : <Progress value={row.progress} />}
        {row.state !== 'late' && !row.isMilestone ? <span className="sr-only">, {state.label}</span> : null}
      </td>
      <Track range={range}><Bars row={row} range={range} showBaseline={showBaseline} showCritical={showCritical} dragger={dragger} /></Track>
    </tr>
  )
}

function PhaseRows({ phase, range, showBaseline, showCritical, names, labels, dragger }) {
  const label = labels[phase.name] ?? phase.name
  const id = 'ms-phase-' + phase.name.toLowerCase().replace(/[^a-z]+/g, '-')
  const forecast = phase.children.some(r => r.current.forecast && r.current.end === phase.current.end)
  return (
    <tbody aria-labelledby={id}>
      <tr className="ms-row ms-row--phase">
        <th scope="rowgroup" id={id} className="ms-col ms-col--name">
          <span className="ms-name">
            <span className="ms-name__title">{label}</span>
            <span className="meta-text">{phase.children.length} {phase.children.length === 1 ? 'item' : 'items'}</span>
          </span>
        </th>
        <td className="ms-col ms-col--start mono"><DateCell baseline={phase.start} current={phase.current.start} forecast={phase.current.start >= TODAY} kind="start" /></td>
        <td className="ms-col ms-col--end mono"><DateCell baseline={phase.end} current={phase.current.end} forecast={forecast} kind="finish" /></td>
        <td className="ms-col ms-col--days num">{phase.days}</td>
        <td className="ms-col ms-col--var num"><Variance days={phase.variance} forecast={forecast} /></td>
        <td className="ms-col ms-col--progress"><Progress value={phase.progress} /></td>
        <Track range={range}>
          <span
            className="ms-summary"
            style={span(range, phase.current.start, phase.current.end)}
            title={`${label} · ${formatDate(phase.current.start)} to ${formatDate(phase.current.end)} · baseline ${formatDate(phase.start)} to ${formatDate(phase.end)} · ${phase.progress}%`}
            aria-hidden="true"
          ></span>
          {showBaseline ? <span className="ms-baseline" style={span(range, phase.start, phase.end)} aria-hidden="true"></span> : null}
          <SlipLabel range={range} end={phase.current.end} baselineEnd={phase.end} days={phase.variance} />
        </Track>
      </tr>
      {phase.children.map(row => <ItemRow key={row.id} row={row} range={range} showBaseline={showBaseline} showCritical={showCritical} names={names} labels={labels} dragger={dragger} />)}
    </tbody>
  )
}

function TimelineHead({ range }) {
  const unit = { day: 'day', week: 'week', month: 'month' }[range.zoom]
  return (
    <th scope="col" className="ms-track ms-track--head">
      <span className="sr-only">Timeline, one column per {unit}</span>
      <div className="ms-track__inner" style={{ width: range.width }} aria-hidden="true">
        <div className="ms-months">
          {range.groups.map(g => <span key={g.key} className="ms-month" style={{ left: g.left, width: g.width }}><span>{g.label}</span></span>)}
        </div>
        <div className="ms-weeks">
          {range.ticks.map(t => (
            <span key={t.key} className={'ms-week' + (t.weekend ? ' is-weekend' : '')} style={{ left: t.left, width: t.width }}>{t.label}</span>
          ))}
        </div>
        <span className="ms-today ms-today--head" style={{ left: range.x(TODAY) + range.dayPx / 2 }}>
          <span className="ms-today__chip">Today</span>
        </span>
      </div>
    </th>
  )
}

function Legend({ showBaseline, showLinks, showCritical, version }) {
  return (
    <ul className="ms-legend" aria-label="Legend">
      {Object.entries(STATE).map(([key, s]) => (
        <li key={key}><span className={'ms-legend__bar ms-bar--' + key} style={{ '--bar': s.color }}></span>{s.label}</li>
      ))}
      {showBaseline ? <li><span className="ms-legend__baseline"></span>Baseline{version ? ` v${version}` : ''}</li> : null}
      <li><span className="ms-legend__milestone"></span>Milestone</li>
      {showCritical ? <li><span className="ms-legend__bar ms-legend__critical"></span>Critical path</li> : null}
      {showLinks ? (
        <>
          <li><span className="ms-legend__link"></span>Dependency (FS, SS, FF)</li>
          <li><span className="ms-legend__link ms-legend__link--conflict"></span>Conflict</li>
        </>
      ) : null}
      <li><span aria-hidden="true">{'\u2248'}</span>Forecast date</li>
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
  const schedule = useMemo(() => {
    const nodes = nodesById(tree.modules)
    // A linked item carries its Function List node: its code shows, its rolled-up progress counts.
    const linked = items.map(item => ({ ...item, fn: (item.functionId && nodes.get(item.functionId)) || null }))
    return buildSchedule(linked, item => (item.fn ? item.fn.progress : item.progress))
  }, [items, tree.modules])
  const [zoom, setZoom] = useState('week')
  // Width the timeline has on screen next to the frozen columns; month zoom fills it.
  const [room, setRoom] = useState(0)
  const range = useMemo(() => buildRange(schedule.rows, zoom, room), [schedule.rows, zoom, room])
  const revisions = db.scheduleRevisions.filter(r => r.projectId === project?.id)
  const baseline = revisions.filter(r => r.status === 'Approved').sort((a, b) => b.version - a.version)[0]
  const pending = revisions.find(r => r.status === 'Pending')
  const [panelOpen, setPanelOpen] = useState(false)
  const [namesOpen, setNamesOpen] = useState(false)
  const role = useRole()
  const labels = useMemo(() => phaseLabels(db.phaseNames, project?.id), [db.phaseNames, project?.id])
  // A bar dragged to new dates asks for a baseline change (PRD flow 4): { candidates } for the request.
  const [request, setRequest] = useState(null)
  const dragger = useBarDrag({
    dayPx: range.dayPx,
    canStart: () => {
      if (!pending) return true
      toast(`Baseline v${pending.version} is waiting for approval: decide on it before moving bars`, 'warning')
      return false
    },
    onCommit: (row, dates) => {
      if (dates.start === row.baselineStart && dates.end === row.baselineEnd) {
        toast(`${row.name} is back on its baseline dates`, 'positive')
        return
      }
      setRequest({
        candidates: [{
          itemId: row.id,
          name: row.name,
          from: { start: row.baselineStart, end: row.baselineEnd },
          to: dates,
          done: false,
        }],
      })
    },
  })
  // Items whose actual or forecast dates differ from the baseline: what a re-baseline would move.
  const candidates = schedule.rows
    .filter(r => r.current.start !== r.baselineStart || r.current.end !== r.baselineEnd)
    .map(r => ({
      itemId: r.id,
      name: r.name,
      from: { start: r.baselineStart, end: r.baselineEnd },
      to: { start: r.current.start, end: r.current.end },
      done: r.state === 'done',
    }))
    // Items that would move by default (unfinished) first, finished history after them.
    .sort((a, b) => Number(a.done) - Number(b.done))
  const withSchedule = new Set(db.scheduleItems.map(i => i.projectId))
  const [bars, setBars] = useState('both')
  const showBaseline = bars === 'both'
  // Frozen left columns: all of them, or just the name for a wider timeline.
  const [columns, setColumns] = useState('all')
  const [showLinks, setShowLinks] = useState(true)
  const [showCritical, setShowCritical] = useState(true)
  const critical = schedule.rows.filter(r => r.critical)
  const worstFloat = critical.reduce((min, r) => Math.min(min, r.float), 0)
  const names = new Map(schedule.rows.map(r => [r.id, r.name]))
  // True once the timeline scrolls sideways: the frozen edge then casts a shadow.
  const [scrolled, setScrolled] = useState(false)

  const scroller = useRef(null)
  const ready = load.status === 'ready' && schedule.rows.length > 0
  // Retry removes its own button, so focus goes to the card heading, and the result is announced.
  const heading = useRef(null)
  const [retried, setRetried] = useState(false)
  const retry = () => {
    setRetried(true)
    load.retry()
    heading.current?.focus()
  }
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
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return undefined
    const measure = () => {
      const row = el.querySelector('tbody tr')
      const frozen = row ? [...row.querySelectorAll('.ms-col')].filter(c => getComputedStyle(c).position === 'sticky').reduce((sum, c) => sum + c.offsetWidth, 0) : 0
      setRoom(Math.max(0, el.clientWidth - frozen))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [ready, columns])
  useEffect(() => {
    if (ready) jumpToToday('auto')
    // Only when a schedule appears, the project changes or the zoom changes, not on every render.
  }, [ready, project?.id, zoom])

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
              <h2 id="ms-title" className="card-title ms-title" ref={heading} tabIndex={-1}>Phases & items</h2>
              {ready ? (
                <span className="hint">
                  {baseline ? `Baseline v${baseline.version}, approved by ${baseline.approvedBy} on ${formatDate(baseline.approvedAt)}. ` : ''}
                  {pending ? `v${pending.version} waits for PM approval. ` : ''}
                  Each date shows the baseline, with the actual or forecast date under it. Var. is the finish variance in work days; Saturdays and Sundays do not count. Drag a bar to propose new dates.
                </span>
              ) : null}
              <span className="sr-only" role="status">
                {retried && load.status === 'ready'
                  ? schedule.rows.length ? `Master Schedule loaded: ${schedule.rows.length} items.` : 'Master Schedule loaded: no schedule yet.'
                  : ''}
              </span>
            </div>
            <div className="wrap-row">
              <label className="ms-project">
                <span className="label-sm">Project</span>
                <select className="select-field" value={project.id} onChange={e => setHashParams({ project: e.target.value })}>
                  {db.projects.map(p => (
                    <option key={p.id} value={p.id}>{p.code} · {p.name}{withSchedule.has(p.id) ? '' : ' (empty)'}</option>
                  ))}
                </select>
              </label>
              {ready ? (
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => setPanelOpen(true)}>
                  <Icon name="history" />
                  {baseline ? `Baseline v${baseline.version}` : 'Baseline'}
                  {pending ? <span className="ms-pending-dot" title={`v${pending.version} waiting for approval`}><span className="sr-only">, v{pending.version} waiting for approval</span></span> : null}
                </button>
              ) : null}
              {canPlanSchedule(role.id) ? (
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => setNamesOpen(true)}>
                  <Icon name="pencil" />
                  Phase names
                </button>
              ) : null}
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
              <button type="button" className="btn btn--primary btn--sm" onClick={retry}>
                <Icon name="rotate-ccw" />
                Retry
              </button>
            </div>
          ) : null}
          {load.status !== 'ready' ? null : !schedule.rows.length ? (
            <div className="ms-state">
              <Icon name="chart-gantt" />
              <p><strong>No schedule yet.</strong> Plan the phases from {labels.Requirement} to {labels.Hypercare}, then submit baseline v1 for PM approval.</p>
              <p className="hint">Development items link to functions, so start from the Function List of {project.name}.</p>
              <a className="btn btn--primary btn--sm" href={`#/functions?project=${project.id}`}>
                <Icon name="list-tree" />
                Open Function List
              </a>
            </div>
          ) : (
            <>
              <div className="ms-toolbar" role="group" aria-label="View">
                <Segmented label="Zoom" options={ZOOM_OPTIONS} value={zoom} onChange={setZoom} />
                <Segmented label="Frozen columns" options={COLUMN_OPTIONS} value={columns} onChange={setColumns} />
                <Segmented label="Bars" options={BAR_OPTIONS} value={bars} onChange={setBars} />
                <button type="button" className="btn btn--secondary btn--sm ms-toggle" aria-pressed={showLinks} onClick={() => setShowLinks(on => !on)}>
                  <Icon name={showLinks ? 'check' : 'workflow'} />
                  Dependencies
                </button>
                <button type="button" className="btn btn--secondary btn--sm ms-toggle" aria-pressed={showCritical} onClick={() => setShowCritical(on => !on)}>
                  <Icon name={showCritical ? 'check' : 'route'} />
                  Critical path
                </button>
                {showCritical ? (
                  <span className="hint ms-cp-summary">
                    {critical.length
                      ? `${critical.length} critical ${critical.length === 1 ? 'item' : 'items'}${worstFloat < 0 ? `; the worst is ${-worstFloat} work ${worstFloat === -1 ? 'day' : 'days'} past its latest finish` : ''}`
                      : 'No unfinished item is critical.'}
                  </span>
                ) : null}
              </div>
              <Legend showBaseline={showBaseline} showLinks={showLinks} showCritical={showCritical} version={baseline?.version} />
              <p id="ms-drag-help" className="sr-only">
                Drag a bar to move it or its edges to change its dates. With the keyboard: arrow keys move the bar a day,
                Shift with an arrow changes the finish, Enter asks for the baseline change, Escape cancels.
              </p>
              <div
                className="table-scroll ms-scroll"
                ref={scroller}
                tabIndex={0}
                aria-label={`Master Schedule of ${project.name}, scrolls sideways`}
                data-scrolled={scrolled || undefined}
                onScroll={event => setScrolled(event.currentTarget.scrollLeft > 0)}
              >
                <table className="data-table ms-table" data-bars={bars} data-columns={columns} data-zoom={zoom} style={{ '--ms-timeline': range.width + 'px', '--ms-grid': range.grid }}>
                  <caption className="sr-only">Master Schedule of {project.name}: items by phase with baseline and actual or forecast dates, work days, finish variance and progress</caption>
                  <thead>
                    <tr>
                      <th scope="col" className="ms-col ms-col--name label-sm">Phase / item</th>
                      <th scope="col" className="ms-col ms-col--start label-sm">Start</th>
                      <th scope="col" className="ms-col ms-col--end label-sm">End</th>
                      <th scope="col" className="ms-col ms-col--days label-sm num">Days</th>
                      <th scope="col" className="ms-col ms-col--var label-sm num"><abbr title="Finish variance in work days">Var.</abbr></th>
                      <th scope="col" className="ms-col ms-col--progress label-sm">Progress</th>
                      <TimelineHead range={range} />
                    </tr>
                  </thead>
                  {schedule.phases.map(phase => <PhaseRows key={phase.name} phase={phase} range={range} showBaseline={showBaseline} showCritical={showCritical} names={names} labels={labels} dragger={dragger} />)}
                </table>
                {showLinks ? (
                  <DependencyLines
                    scroller={scroller}
                    links={schedule.links}
                    range={range}
                    dayPx={range.dayPx}
                    raised={showBaseline}
                    showCritical={showCritical}
                    layoutKey={`${project.id}|${bars}|${columns}|${zoom}|${schedule.rows.length}`}
                  />
                ) : null}
              </div>
            </>
          )}
        </section>
      </div>

      {request ? (
        <RebaselineModal
          open
          onClose={() => setRequest(null)}
          project={project}
          version={baseline?.version ?? 0}
          candidates={request.candidates}
          intro="The new dates come from the bar you moved. A PM approves them before they become the baseline."
        />
      ) : null}

      <PhaseNames open={namesOpen} onClose={() => setNamesOpen(false)} project={project} labels={labels} />

      <BaselinePanel
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        project={project}
        revisions={revisions}
        candidates={candidates}
      />
    </main>
  )
}
