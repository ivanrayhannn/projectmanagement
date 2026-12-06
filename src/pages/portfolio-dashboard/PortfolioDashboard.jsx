import { useMemo, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import { PROJECT_CATEGORIES, REPORTING_PERIOD } from '../../data/portfolio.js'
import { STATUS, STATUS_RANK } from '../../data/status.js'
import { TEAM } from '../../data/team.js'
import { FormModal, Field } from '../../components/ui/Modal.jsx'
import NewTaskModal from '../../components/records/NewTaskModal.jsx'
import { useDb } from '../../store/db.js'
import { createProject, updateProject } from '../../store/actions.js'
import { downloadCsv } from '../../lib/exportCsv.js'
import { TODAY } from '../../lib/dates.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import KpiRow from './KpiRow.jsx'
import ProjectTable from './ProjectTable.jsx'
import ProjectSpotlight from './ProjectSpotlight.jsx'
import MilestoneList from './MilestoneList.jsx'
import AttentionList from './AttentionList.jsx'
import { DashboardSkeleton, EmptyPortfolio, LoadError } from './LoadStates.jsx'
import { mockMode, useMockLoad } from '../../lib/mockApi.js'
import './dashboard.css'

// Sort keys that read naturally A→Z by default; numeric/status keys start descending.
const ASC_FIRST = new Set(['name', 'target'])

const SORT_KEYS = {
  name: (a, b) => a.name.localeCompare(b.name),
  status: (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
  // Actual %, then the schedule gap (further behind plan first among equals).
  progress: (a, b) => a.actual - b.actual || (a.actual - a.plan) - (b.actual - b.plan),
  // ISO dates compare as text.
  target: (a, b) => a.target.localeCompare(b.target),
  overdue: (a, b) => a.overdue - b.overdue,
}
const DEFAULT_SORT = { key: 'status', dir: 'asc' }

// Ties fall back to go-live, then name, so the order never depends on insertion order.
function sortProjects(list, { key, dir }) {
  const sign = dir === 'asc' ? 1 : -1
  return [...list].sort((a, b) => SORT_KEYS[key](a, b) * sign || SORT_KEYS.target(a, b) || SORT_KEYS.name(a, b))
}

// Category, free-text search (name, code or PIC), status and owner, all combined with AND.
function filterProjects(list, { category, q, status, pic }) {
  const needle = q.trim().toLowerCase()
  return list.filter(p =>
    (category === 'all' || p.category === category) &&
    (!status || p.status === status) &&
    (!pic || p.pic === pic) &&
    (!needle || [p.name, p.code, p.pic].some(text => text.toLowerCase().includes(needle))),
  )
}

// Plain-language summary of the active filters, e.g. "After Order · At Risk · owner Rangga Aditama · “core”".
function describeFilters({ category, q, status, pic }) {
  return [
    category !== 'all' ? PROJECT_CATEGORIES[category].short : null,
    status ? STATUS[status].label : null,
    pic ? `owner ${pic}` : null,
    q.trim() ? `“${q.trim()}”` : null,
  ].filter(Boolean).join(' · ')
}

// "progress-desc" in the URL → { key: 'progress', dir: 'desc' }; anything unknown → default.
function readSort(value) {
  const [key, dir] = String(value ?? '').split('-')
  return SORT_KEYS[key] && (dir === 'asc' || dir === 'desc') ? { key, dir } : DEFAULT_SORT
}

// Task-weighted plan and actual % across the portfolio.
function weightedProgress(projects) {
  const totals = projects.reduce(
    (acc, p) => ({ plan: acc.plan + p.plan * p.tasks, actual: acc.actual + p.actual * p.tasks, weight: acc.weight + p.tasks }),
    { plan: 0, actual: 0, weight: 0 },
  )
  const weight = totals.weight || 1
  return { planPct: Math.round(totals.plan / weight), actualPct: Math.round(totals.actual / weight) }
}

/** Route "/projects": Project Management — portfolio briefing across DX After Order, DX Before Order and CR projects. Mock data only. */
export default function PortfolioDashboard() {
  const db = useDb()
  const { params } = useHashRoute()
  // Data arrives through the stub API (see lib/mockApi.js): loading → ready, or error with Retry.
  const mock = mockMode(params)
  const load = useMockLoad('portfolio', mock)
  const PROJECTS = mock === 'empty' ? [] : db.projects
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)
  const [addingTask, setAddingTask] = useState(false)
  const category = PROJECT_CATEGORIES[params.get('category')] ? params.get('category') : 'all'
  const setCategory = value => setHashParams({ category: value === 'all' ? null : value })
  const setSelectedId = id => setHashParams({ id })
  // Sort lives in the URL (#/projects?sort=target-asc) so it survives reloads and shared links.
  const sort = readSort(params.get('sort'))

  // Search and filters live in the URL too: ?q=core&status=at-risk&pic=Rangga%20Aditama
  const filters = {
    q: params.get('q') ?? '',
    status: STATUS[params.get('status')] ? params.get('status') : '',
    pic: params.get('pic') ?? '',
  }
  const rows = useMemo(
    () => sortProjects(filterProjects(PROJECTS, { category, ...filters }), sort),
    [PROJECTS, sort.key, sort.dir, category, filters.q, filters.status, filters.pic],
  )
  // Everything below the filter bar (KPIs, spotlight + S-curve, milestones, attention, export) uses `rows`.
  const isFiltered = Boolean(filters.q || filters.status || filters.pic || category !== 'all')
  const preferred = PROJECTS.find(p => p.id === params.get('id')) ?? PROJECTS.find(p => p.id === 'crm')
  // Keep the chosen project when it is in view; otherwise show the first project that matches.
  const selected = rows.find(p => p.id === preferred?.id) ?? rows[0] ?? null
  const { planPct, actualPct } = useMemo(() => weightedProgress(rows), [rows])
  const owners = useMemo(() => [...new Set(PROJECTS.map(p => p.pic))].sort((a, b) => a.localeCompare(b)), [PROJECTS])
  const categoryOptions = [
    { value: 'all', label: 'All', count: PROJECTS.length },
    ...Object.entries(PROJECT_CATEGORIES).map(([value, meta]) => ({
      value,
      label: meta.short,
      count: PROJECTS.filter(p => p.category === value).length,
    })),
  ]
  const offTrack = PROJECTS.filter(p => p.status !== 'on-track').length
  const overdue = PROJECTS.reduce((sum, p) => sum + p.overdue, 0)
  const tasks = PROJECTS.reduce((sum, p) => sum + p.tasks, 0)
  const attention = useMemo(
    () =>
      rows.filter(p => p.status !== 'on-track')
        .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || (a.actual - a.plan) - (b.actual - b.plan))
        .slice(0, 3),
    [rows],
  )

  function exportBrief() {
    downloadCsv(`dx-portfolio-brief-${TODAY}${isFiltered ? '-filtered' : ''}.csv`,
      ['Code', 'Project', 'Category', 'Method', 'Status', 'Plan %', 'Actual %', 'Tasks', 'Overdue', 'PIC', 'Start', 'Target go-live', 'Note'],
      rows.map(p => [p.code, p.name, PROJECT_CATEGORIES[p.category].label, p.method, STATUS[p.status].label, p.plan, p.actual, p.tasks, p.overdue, p.pic, p.start, p.target, p.note]))
  }

  const clearFilters = () => setHashParams({ q: null, status: null, pic: null, category: null })

  function toggleSort(key) {
    const next = sort.key === key ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: ASC_FIRST.has(key) ? 'asc' : 'desc' }
    const isDefault = next.key === DEFAULT_SORT.key && next.dir === DEFAULT_SORT.dir
    setHashParams({ sort: isDefault ? null : `${next.key}-${next.dir}` })
  }

  return (
    <main className="page" data-node-id="dashboard.main">
      <div className="layout-stack">
        <PageHeader
          nodeId="dashboard.header"
          eyebrow={REPORTING_PERIOD}
          title="Portfolio briefing"
          summary={
            load.status === 'loading' ? 'Loading the portfolio…'
              : load.status === 'error' ? 'The portfolio is not loaded yet.'
                : `${PROJECTS.length} active projects · ${offTrack} need attention · ${overdue} overdue tasks across ${tasks.toLocaleString('en-US')} tasks`
          }
          actions={
            <>
              <button type="button" className="btn btn--secondary" onClick={exportBrief} disabled={load.status !== 'ready' || rows.length === 0}>
                <Icon name="download" />
                Export brief
              </button>
              <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                <Icon name="plus" />
                New project
              </button>
            </>
          }
        />

        {load.status === 'loading' ? <DashboardSkeleton /> : null}
        {load.status === 'error' ? <LoadError message={load.error} onRetry={load.retry} /> : null}
        {load.status === 'ready' && PROJECTS.length === 0 ? <EmptyPortfolio onCreate={() => setCreating(true)} /> : null}
        {load.status === 'ready' && PROJECTS.length > 0 ? (
          <>
            {isFiltered ? (
              <p className="pf-scope" role="status">
                <Icon name="filter" />
                <span>
                  KPIs, S-curve, milestones and attention show <strong>{rows.length} of {PROJECTS.length} projects</strong>
                  {' '}({describeFilters({ category, ...filters })}).
                </span>
                <button type="button" className="link-btn" onClick={clearFilters}>Show all projects</button>
              </p>
            ) : null}

            <KpiRow projects={rows} planPct={planPct} actualPct={actualPct} filtered={isFiltered} />

            <section className="pf-board" data-node-id="dashboard.board">
              <ProjectTable
                rows={rows}
                selectedId={selected?.id}
                onSelect={setSelectedId}
                sort={sort}
                onSort={toggleSort}
                category={category}
                onCategory={setCategory}
                categoryOptions={categoryOptions}
                filters={filters}
                onFilter={patch => setHashParams(patch)}
                onClearFilters={clearFilters}
                owners={owners}
                total={PROJECTS.length}
              />
              <section className="pf-detail" data-node-id="dashboard.detail">
                {selected ? (
                  <ProjectSpotlight project={selected} onEdit={() => setEditing(true)} onAddTask={() => setAddingTask(true)} />
                ) : (
                  <article className="pf-spotlight pf-spotlight--empty">
                    <Icon name="search" />
                    <p>No project matches these filters, so there is no S-curve to show.</p>
                    <button type="button" className="btn btn--secondary btn--sm" onClick={clearFilters}>Show all projects</button>
                  </article>
                )}
                <MilestoneList projects={rows} />
              </section>
            </section>

            <AttentionList projects={attention} inView={rows.length} onSelect={setSelectedId} />
          </>
        ) : null}
      </div>

      {selected ? <NewTaskModal open={addingTask} onClose={() => setAddingTask(false)} initial={{ target: { type: 'project', id: selected.id } }} /> : null}

      <FormModal
        open={creating}
        onClose={() => setCreating(false)}
        eyebrow="Project Management"
        title="New project"
        submitLabel="Create project"
        onSubmit={values => {
          const project = createProject(values)
          setHashParams({ id: project.id, category: null })
        }}
      >
        <Field label="Project name" wide>
          <input className="input" name="name" required />
        </Field>
        <Field label="Code">
          <input className="input" name="code" required placeholder="e.g. HRP-01" pattern="[A-Za-z0-9\-]{2,12}" title="2–12 letters, digits or dashes" />
        </Field>
        <Field label="Category">
          <select className="input" name="category" defaultValue="after-order">
            {Object.entries(PROJECT_CATEGORIES).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
          </select>
        </Field>
        <Field label="Method">
          <select className="input" name="method" defaultValue="Agile">
            <option>Agile</option>
            <option>Waterfall</option>
          </select>
        </Field>
        <Field label="PIC">
          <select className="input" name="pic" defaultValue={TEAM[0].name}>
            {TEAM.map(m => <option key={m.id} value={m.name}>{m.name}</option>)}
          </select>
        </Field>
        <Field label="Start">
          <input className="input" type="date" name="start" required defaultValue={TODAY} />
        </Field>
        <Field label="Target go-live">
          <input className="input" type="date" name="target" required defaultValue="2027-03-31" />
        </Field>
      </FormModal>

{selected ? (
      <FormModal
        open={editing}
        onClose={() => setEditing(false)}
        eyebrow={`${selected.code} · ${selected.name}`}
        title="Weekly update"
        submitLabel="Save update"
        onSubmit={values => updateProject(selected.id, {
          status: values.status,
          plan: Number(values.plan),
          actual: Number(values.actual),
          target: values.target,
          note: values.note,
          recovery: values.status === 'on-track' ? undefined : values.recovery.split('\n').map(line => line.trim()).filter(Boolean),
        })}
      >
        <Field label="Status">
          <select className="input" name="status" defaultValue={selected.status}>
            {Object.entries(STATUS).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
          </select>
        </Field>
        <Field label="Target go-live">
          <input className="input" type="date" name="target" required defaultValue={selected.target} />
        </Field>
        <Field label="Plan %">
          <input className="input" type="number" name="plan" min="0" max="100" required defaultValue={selected.plan} />
        </Field>
        <Field label="Actual %">
          <input className="input" type="number" name="actual" min="0" max="100" required defaultValue={selected.actual} />
        </Field>
        <Field label="Latest note" wide>
          <textarea className="input" name="note" required defaultValue={selected.note} />
        </Field>
        <Field label="Recovery plan (one action per line)" wide hint="Kept for at-risk and delayed projects">
          <textarea className="input" name="recovery" defaultValue={(selected.recovery ?? []).join('\n')} />
        </Field>
      </FormModal>
      ) : null}
    </main>
  )
}
