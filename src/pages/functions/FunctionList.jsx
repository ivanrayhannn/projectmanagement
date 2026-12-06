import { Fragment, useMemo, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Tag from '../../components/ui/Tag.jsx'
import Segmented from '../../components/ui/Segmented.jsx'
import { FUNCTION_STATUS } from '../../data/functions.js'
import { memberById } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { buildFunctionTree } from '../../lib/functionTree.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import { mockMode, useMockLoad } from '../../lib/mockApi.js'
import FunctionDetail from './FunctionDetail.jsx'
import FunctionImport from './FunctionImport.jsx'
import BulkEdit from './BulkEdit.jsx'
import { downloadFunctionExport, downloadFunctionTemplate } from './excel.js'
import './functions.css'

const COMPLEXITY_TONE = { Low: 'neutral', Medium: 'info', High: 'warning' }

function progressTone(progress) {
  if (progress >= 100) return 'var(--color-positive)'
  if (progress > 0) return 'var(--color-accent)'
  return 'var(--color-text-faint)'
}

// FSD / UISS / TSD reference of a function. Files open from attachments once they exist.
function DocRef({ doc }) {
  if (!doc) return <span className="hint">None</span>
  return (
    <span className="fl-doc" title={`${doc.name} · v${doc.version}`}>
      <Icon name="file-text" />
      <span>{doc.kind}</span>
      <span className="mono-faint">v{doc.version}</span>
    </span>
  )
}

function Progress({ value }) {
  return (
    <span className="fl-progress">
      <ProgressBar value={value} tone={progressTone(value)} />
      <span className="fl-progress__value">{value}%</span>
    </span>
  )
}

// Every function id under a node (the node itself when it is a function).
function functionIds(node, out = []) {
  if (node.code) out.push(node.id)
  node.children.forEach(child => functionIds(child, out))
  return out
}

// Selection checkbox; a mixed state shows as indeterminate. Clicks never open the detail panel.
function Check({ ids, selection, label }) {
  const picked = ids.filter(id => selection.ids.has(id)).length
  return (
    <label className="fl-check-hit" onClick={event => event.stopPropagation()}>
    <input
      type="checkbox"
      className="fl-check"
      checked={ids.length > 0 && picked === ids.length}
      ref={el => { if (el) el.indeterminate = picked > 0 && picked < ids.length }}
      disabled={!ids.length}
      aria-label={label}
      onClick={event => event.stopPropagation()}
      onChange={() => selection.set(ids, picked < ids.length)}
    />
    </label>
  )
}

// Chevron that opens and closes one branch; leaves get a spacer so names stay aligned.
function Toggle({ node, open, onToggle }) {
  if (!node.children.length) return <span className="fl-toggle fl-toggle--leaf" aria-hidden="true"></span>
  return (
    <button
      type="button"
      data-tree-focus
      data-node-id={node.id}
      className="fl-toggle"
      aria-expanded={open}
      aria-label={`${open ? 'Collapse' : 'Expand'} ${node.name}`}
      onClick={event => {
        // The row itself opens the detail panel; the chevron only folds the branch.
        event.stopPropagation()
        onToggle(node.id)
      }}
    >
      <Icon name="chevron-right" />
    </button>
  )
}

function FunctionRow({ node, depth, collapsed, onToggle, selectedId, selection }) {
  const open = !collapsed.has(node.id)
  const status = FUNCTION_STATUS[node.status]
  const pic = memberById[node.pic]
  const parent = node.children.length > 0
  return (
    <Fragment>
      <tr
        className={'fl-row fl-row--function data-row' + (parent ? ' is-parent' : '') + (selection.ids.has(node.id) ? ' is-selected' : '')}
        data-level={depth + 1}
        aria-current={node.id === selectedId ? 'true' : undefined}
        onClick={() => setHashParams({ fn: node.id })}
      >
        <td>
          <span className="fl-name" style={{ '--depth': depth }}>
            <Check ids={[node.id]} selection={selection} label={`Select ${node.code} ${node.name}`} />
            <Toggle node={node} open={open} onToggle={onToggle} />
            <span className="fl-name__text">
              {/* Leaves are stops for arrow-key navigation; branches use their toggle. */}
              <button
                type="button"
                className="fl-name__title fl-open"
                data-tree-focus={parent ? undefined : ''}
                title={node.description || undefined}
                aria-label={`Open details of ${node.code} ${node.name}`}
                onClick={event => {
                  event.stopPropagation()
                  setHashParams({ fn: node.id })
                }}
              >
                {node.name}
              </button>
              <span className="mono-faint">
                {node.code}
                {parent ? ` · ${node.children.length} sub-functions` : ''}
              </span>
            </span>
          </span>
        </td>
        <td><Tag tone="accent">{node.type}</Tag></td>
        <td><Tag tone={COMPLEXITY_TONE[node.complexity]}>{node.complexity}</Tag></td>
        <td className="num fl-mandays">{node.mandays}{parent ? <span className="sr-only"> (sum of sub-functions)</span> : null}</td>
        <td>
          {pic ? (
            <span className="fl-pic">
              <Avatar name={pic.name} size="sm" />
              <span>{pic.name.split(' ')[0]}</span>
            </span>
          ) : <span className="hint">Unassigned</span>}
        </td>
        <td>{parent ? <span className="hint">Rolled up</span> : <Tag tone={status.tone}>{status.label}</Tag>}</td>
        <td><DocRef doc={node.doc} /></td>
        <td><Progress value={node.progress} /></td>
      </tr>
      {open ? node.children.map(child => (
        <FunctionRow key={child.id} node={child} depth={depth + 1} collapsed={collapsed} onToggle={onToggle} selectedId={selectedId} selection={selection} />
      )) : null}
    </Fragment>
  )
}

function ModuleRows({ module, collapsed, onToggle, selectedId, selection }) {
  const open = !collapsed.has(module.id)
  return (
    <Fragment>
      <tr className="fl-row fl-row--module" data-level={1}>
        <td colSpan={3}>
          <span className="fl-name">
            <Check ids={functionIds(module)} selection={selection} label={`Select all functions in ${module.name}`} />
            <Toggle node={module} open={open} onToggle={onToggle} />
            <span className="fl-name__text">
              <span className="fl-name__title">{module.name}</span>
              <span className="mono-faint">Module · {module.count} {module.count === 1 ? 'function' : 'functions'}</span>
            </span>
          </span>
        </td>
        <td className="num fl-mandays">{module.mandays}</td>
        <td colSpan={3}><span className="hint fl-module-desc">{module.description}</span></td>
        <td><Progress value={module.progress} /></td>
      </tr>
      {open && module.children.length === 0 ? (
        <tr className="fl-row"><td colSpan={8} className="hint fl-empty-module">No function in this module yet.</td></tr>
      ) : null}
      {open ? module.children.map(fn => (
        <FunctionRow key={fn.id} node={fn} depth={1} collapsed={collapsed} onToggle={onToggle} selectedId={selectedId} selection={selection} />
      )) : null}
    </Fragment>
  )
}

// Ids of every node with children, split into modules and functions, for the depth levels.
function branchIds(modules) {
  const functions = []
  const walk = node => {
    if (node.children.length) functions.push(node.id)
    node.children.forEach(walk)
  }
  modules.forEach(m => m.children.forEach(walk))
  return { modules: modules.filter(m => m.children.length).map(m => m.id), functions }
}

// Depth levels: what stays open. A level matches when the collapsed set is exactly its set.
const LEVELS = [
  { value: 'modules', label: 'Modules' },
  { value: 'functions', label: 'Functions' },
  { value: 'all', label: 'All' },
]

function collapsedFor(level, ids) {
  if (level === 'modules') return new Set([...ids.modules, ...ids.functions])
  if (level === 'functions') return new Set(ids.functions)
  return new Set()
}

function sameSet(a, b) {
  return a.size === b.size && [...a].every(id => b.has(id))
}

// Collapsed branches per project, kept in localStorage so the tree opens as it was left.
const TREE_KEY = 'dxhub-function-tree'

function readCollapsed() {
  try {
    return JSON.parse(window.localStorage.getItem(TREE_KEY)) ?? {}
  } catch {
    return {}
  }
}

function useCollapsed(projectId) {
  const [byProject, setByProject] = useState(readCollapsed)
  const collapsed = new Set(byProject[projectId] ?? [])
  const setCollapsed = next => {
    const updated = { ...byProject, [projectId]: [...next] }
    setByProject(updated)
    try {
      window.localStorage.setItem(TREE_KEY, JSON.stringify(updated))
    } catch {
      // Storage full or blocked: the tree still works for this visit.
    }
  }
  return [collapsed, setCollapsed]
}

/**
 * Selected function ids of the current project. Switching project starts empty; ids that no
 * longer exist (e.g. after an import) drop out. set(ids, on) adds or removes several at once.
 */
function useSelection(projectId, validIds) {
  const [state, setState] = useState({ projectId, ids: [] })
  const ids = new Set(state.projectId === projectId ? state.ids.filter(id => validIds.has(id)) : [])
  return {
    ids,
    set(list, on) {
      const next = new Set(ids)
      list.forEach(id => (on ? next.add(id) : next.delete(id)))
      setState({ projectId, ids: [...next] })
    },
    clear: () => setState({ projectId, ids: [] }),
  }
}

/**
 * Keyboard for the tree (on its tbody): ↑ ↓ move between rows, → opens a branch or steps into it,
 * ← closes a branch or jumps to its parent, Home / End go to the first / last row.
 */
function onTreeKeyDown(event, { collapsed, toggle }) {
  const body = event.currentTarget
  const items = [...body.querySelectorAll('[data-tree-focus]')]
  const current = items.indexOf(event.target)
  if (current === -1) return
  const focus = el => el?.focus()
  const row = event.target.closest('tr')
  const isBranch = event.target.matches('.fl-toggle')
  const id = event.target.dataset.nodeId
  switch (event.key) {
    case 'ArrowDown':
      focus(items[current + 1])
      break
    case 'ArrowUp':
      focus(items[current - 1])
      break
    case 'Home':
      focus(items[0])
      break
    case 'End':
      focus(items[items.length - 1])
      break
    case 'ArrowRight':
      if (isBranch && collapsed.has(id)) toggle(id)
      else if (isBranch) focus(items[current + 1])
      break
    case 'ArrowLeft': {
      if (isBranch && !collapsed.has(id)) {
        toggle(id)
        break
      }
      const level = Number(row.dataset.level)
      let prev = row.previousElementSibling
      while (prev && Number(prev.dataset.level) >= level) prev = prev.previousElementSibling
      focus(prev?.querySelector('.fl-toggle'))
      break
    }
    default:
      return
  }
  event.preventDefault()
}

// Placeholder rows while the list loads: module rows and indented function rows.
function TreeSkeleton() {
  const rows = [0, 1, 1, 1, 0, 1, 1]
  return (
    <div className="fl-skeleton" role="status" aria-live="polite">
      <span className="sr-only">Loading the Function List…</span>
      {rows.map((depth, i) => (
        <div key={i} className="fl-skeleton__row" style={{ '--depth': depth }} aria-hidden="true">
          <span className="skeleton" style={{ width: depth ? '38%' : '26%', height: 14 }}></span>
          <span className="skeleton" style={{ width: 64, height: 18 }}></span>
          <span className="skeleton" style={{ width: 40, height: 12 }}></span>
          <span className="skeleton" style={{ width: 120, height: 8 }}></span>
        </div>
      ))}
    </div>
  )
}

/** Route "/functions": Function List (WBS) of one project: modules, functions and sub-functions with man-day weighted progress. */
export default function FunctionList() {
  const db = useDb()
  const { params } = useHashRoute()
  const mock = mockMode(params)
  const projectId = db.projects.some(p => p.id === params.get('project')) ? params.get('project') : 'crm'
  // Each project's list loads through the stub API: skeleton, then the tree, or an error with Retry.
  const load = useMockLoad('functions:' + projectId, mock)
  const project = db.projects.find(p => p.id === projectId) ?? db.projects[0]
  const functions = mock === 'empty' ? [] : db.functions
  const tree = useMemo(() => buildFunctionTree(db.modules, functions, project?.id), [db.modules, functions, project?.id])
  const [collapsed, setCollapsed] = useCollapsed(project?.id)
  const toggle = id => {
    const next = new Set(collapsed)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setCollapsed(next)
  }
  const withFunctions = new Set(db.functions.map(f => f.projectId))
  const ids = branchIds(tree.modules)
  const level = LEVELS.find(l => sameSet(collapsedFor(l.value, ids), collapsed))?.value ?? null

  const selectedId = load.status === 'ready' ? params.get('fn') : null
  const [importing, setImporting] = useState(false)
  const allIds = tree.modules.flatMap(m => functionIds(m))
  const parentIds = new Set(ids.functions)
  const selection = useSelection(project?.id, new Set(allIds))
  const [bulkOpen, setBulkOpen] = useState(false)

  if (!project) return null

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow={`${project.code} · Function List`}
          eyebrowIcon="list-tree"
          title="Function List"
          summary={load.status === 'loading' ? `${project.name} · loading functions…`
            : load.status === 'error' ? `${project.name} · functions not loaded`
              : tree.count
            ? `${project.name} · ${tree.count} functions in ${tree.modules.length} modules · ${tree.mandays} man-days · ${tree.progress}% done, weighted by man-days`
            : `${project.name} · no function yet`}
        />

        <section className="card fl-card" aria-labelledby="fl-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="fl-title" className="card-title">Modules & functions</h2>
              <span className="hint">Parent progress is the man-day weighted average of the rows below it. Keyboard: ↑ ↓ move, ← → close and open.</span>
            </div>
            <div className="wrap-row">
              <label className="fl-project">
                <span className="label-mono">Project</span>
                <select className="select-field" value={project.id} onChange={e => setHashParams({ project: e.target.value, fn: null })}>
                  {db.projects.map(p => (
                    <option key={p.id} value={p.id}>{p.code} · {p.name}{withFunctions.has(p.id) ? '' : ' (empty)'}</option>
                  ))}
                </select>
              </label>
              {load.status === 'ready' ? (
                <>
                  <button type="button" className="btn btn--secondary btn--sm" onClick={() => setImporting(true)}>
                    <Icon name="upload" />
                    Import Excel
                  </button>
                  <button type="button" className="btn btn--secondary btn--sm" onClick={() => downloadFunctionExport(project)} disabled={!tree.count}>
                    <Icon name="download" />
                    Export Excel
                  </button>
                </>
              ) : null}
              {load.status === 'ready' && tree.count ? (
                <Segmented label="Show tree down to" options={LEVELS} value={level} onChange={value => setCollapsed(collapsedFor(value, ids))} />
              ) : null}
            </div>
          </div>

          {load.status === 'loading' ? <TreeSkeleton /> : null}
          {load.status === 'error' ? (
            <div className="fl-state fl-state--error" role="alert">
              <Icon name="triangle-alert" />
              <p><strong>The Function List could not be loaded.</strong> {load.error}</p>
              <button type="button" className="btn btn--primary btn--sm" onClick={load.retry}>
                <Icon name="rotate-ccw" />
                Retry
              </button>
            </div>
          ) : null}
          {load.status !== 'ready' ? null : tree.count === 0 ? (
            <div className="fl-state">
              <Icon name="list-tree" />
              <p><strong>No function yet.</strong> Import functions from Excel, or download the template to fill in first.</p>
              <p className="hint">Break {project.name} into modules and functions to estimate man-days and track weighted progress.</p>
              <div className="wrap-row">
                <button type="button" className="btn btn--primary btn--sm" onClick={() => setImporting(true)}>
                  <Icon name="upload" />
                  Import from Excel
                </button>
                <button type="button" className="btn btn--secondary btn--sm" onClick={downloadFunctionTemplate}>
                  <Icon name="download" />
                  Download template
                </button>
              </div>
            </div>
          ) : (
            <>
            {selection.ids.size ? (
              <div className="fl-selbar" role="region" aria-label="Selected functions">
                <span aria-live="polite">
                  <strong>{selection.ids.size}</strong> of {allIds.length} {allIds.length === 1 ? 'function' : 'functions'} selected
                </span>
                <div className="wrap-row">
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => setBulkOpen(true)}>
                    <Icon name="pencil" />
                    Edit selected
                  </button>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={selection.clear}>Clear selection</button>
                </div>
              </div>
            ) : null}
            <div className="table-scroll fl-scroll">
              <table className="data-table fl-table">
                <caption className="sr-only">Function List of {project.name}: modules, functions and sub-functions</caption>
                <thead>
                  <tr>
                    <th scope="col" className="label-mono">
                      <span className="fl-name fl-name--head">
                        <Check ids={allIds} selection={selection} label="Select all functions" />
                        Module / function
                      </span>
                    </th>
                    <th scope="col" className="label-mono">Type</th>
                    <th scope="col" className="label-mono">Complexity</th>
                    <th scope="col" className="label-mono num">Man-days</th>
                    <th scope="col" className="label-mono">PIC</th>
                    <th scope="col" className="label-mono">Status</th>
                    <th scope="col" className="label-mono">Doc</th>
                    <th scope="col" className="label-mono">Progress</th>
                  </tr>
                </thead>
                <tbody onKeyDown={event => onTreeKeyDown(event, { collapsed, toggle })}>
                  {tree.modules.map(m => <ModuleRows key={m.id} module={m} collapsed={collapsed} onToggle={toggle} selectedId={selectedId} selection={selection} />)}
                </tbody>
                <tfoot>
                  <tr className="fl-row fl-row--total">
                    <th scope="row" colSpan={3}>Project total</th>
                    <td className="num fl-mandays">{tree.mandays}</td>
                    <td colSpan={3}></td>
                    <td><Progress value={tree.progress} /></td>
                  </tr>
                </tfoot>
              </table>
            </div>
            </>
          )}
        </section>
      </div>

      <FunctionDetail project={project} modules={tree.modules} fnId={selectedId} />
      <FunctionImport open={importing} onClose={() => setImporting(false)} project={project} />
      <BulkEdit
        open={bulkOpen}
        ids={[...selection.ids]}
        parentIds={parentIds}
        project={project}
        onClose={() => setBulkOpen(false)}
        onSaved={() => {
          setBulkOpen(false)
          selection.clear()
        }}
      />
    </main>
  )
}
