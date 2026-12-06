import { Fragment, useMemo, useState } from 'react'
import Icon from '../../components/ui/Icon.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import PageHeader from '../../components/ui/PageHeader.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { FUNCTION_STATUS } from '../../data/functions.js'
import { memberById } from '../../data/lookup.js'
import { useDb } from '../../store/db.js'
import { buildFunctionTree } from '../../lib/functionTree.js'
import { setHashParams, useHashRoute } from '../../lib/useHashRoute.js'
import './functions.css'

const COMPLEXITY_TONE = { Low: 'neutral', Medium: 'info', High: 'warning' }

function progressTone(progress) {
  if (progress >= 100) return 'var(--color-positive)'
  if (progress > 0) return 'var(--color-accent)'
  return 'var(--color-text-faint)'
}

function Progress({ value }) {
  return (
    <span className="fl-progress">
      <ProgressBar value={value} tone={progressTone(value)} />
      <span className="fl-progress__value">{value}%</span>
    </span>
  )
}

// Chevron that opens and closes one branch; leaves get a spacer so names stay aligned.
function Toggle({ node, open, onToggle }) {
  if (!node.children.length) return <span className="fl-toggle fl-toggle--leaf" aria-hidden="true"></span>
  return (
    <button
      type="button"
      className="fl-toggle"
      aria-expanded={open}
      aria-label={`${open ? 'Collapse' : 'Expand'} ${node.name}`}
      onClick={() => onToggle(node.id)}
    >
      <Icon name="chevron-right" />
    </button>
  )
}

function FunctionRow({ node, depth, collapsed, onToggle }) {
  const open = !collapsed.has(node.id)
  const status = FUNCTION_STATUS[node.status]
  const pic = memberById[node.pic]
  const parent = node.children.length > 0
  return (
    <Fragment>
      <tr className={'fl-row fl-row--function' + (parent ? ' is-parent' : '')} aria-level={depth + 1}>
        <td>
          <span className="fl-name" style={{ '--depth': depth }}>
            <Toggle node={node} open={open} onToggle={onToggle} />
            <span className="fl-name__text">
              <span className="fl-name__title">{node.name}</span>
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
          ) : <span className="hint">—</span>}
        </td>
        <td>{parent ? <span className="hint">Rolled up</span> : <Tag tone={status.tone}>{status.label}</Tag>}</td>
        <td><Progress value={node.progress} /></td>
      </tr>
      {open ? node.children.map(child => (
        <FunctionRow key={child.id} node={child} depth={depth + 1} collapsed={collapsed} onToggle={onToggle} />
      )) : null}
    </Fragment>
  )
}

function ModuleRows({ module, collapsed, onToggle }) {
  const open = !collapsed.has(module.id)
  return (
    <Fragment>
      <tr className="fl-row fl-row--module" aria-level={1}>
        <td colSpan={3}>
          <span className="fl-name">
            <Toggle node={module} open={open} onToggle={onToggle} />
            <span className="fl-name__text">
              <span className="fl-name__title">{module.name}</span>
              <span className="mono-faint">Module · {module.count} {module.count === 1 ? 'function' : 'functions'}</span>
            </span>
          </span>
        </td>
        <td className="num fl-mandays">{module.mandays}</td>
        <td colSpan={2}><span className="hint fl-module-desc">{module.description}</span></td>
        <td><Progress value={module.progress} /></td>
      </tr>
      {open && module.children.length === 0 ? (
        <tr className="fl-row"><td colSpan={7} className="hint fl-empty-module">No function in this module yet.</td></tr>
      ) : null}
      {open ? module.children.map(fn => (
        <FunctionRow key={fn.id} node={fn} depth={1} collapsed={collapsed} onToggle={onToggle} />
      )) : null}
    </Fragment>
  )
}

// Every node id that has children, to collapse the whole tree at once.
function branchIds(modules) {
  const ids = []
  const walk = node => {
    if (node.children.length) ids.push(node.id)
    node.children.forEach(walk)
  }
  modules.forEach(walk)
  return ids
}

/** Route "/functions": Function List (WBS) of one project — modules, functions and sub-functions with man-day weighted progress. */
export default function FunctionList() {
  const db = useDb()
  const { params } = useHashRoute()
  const projectId = db.projects.some(p => p.id === params.get('project')) ? params.get('project') : 'crm'
  const project = db.projects.find(p => p.id === projectId) ?? db.projects[0]
  const tree = useMemo(() => buildFunctionTree(db.modules, db.functions, project?.id), [db.modules, db.functions, project?.id])
  const [collapsedByProject, setCollapsedByProject] = useState({})
  const collapsed = collapsedByProject[project?.id] ?? new Set()
  const setCollapsed = next => setCollapsedByProject(prev => ({ ...prev, [project.id]: next }))
  const toggle = id => {
    const next = new Set(collapsed)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setCollapsed(next)
  }
  const withFunctions = new Set(db.functions.map(f => f.projectId))
  const allIds = branchIds(tree.modules)
  const allCollapsed = allIds.length > 0 && allIds.every(id => collapsed.has(id))

  if (!project) return null

  return (
    <main className="page">
      <div className="layout-stack">
        <PageHeader
          eyebrow={`${project.code} · Function List`}
          eyebrowIcon="list-tree"
          title="Function List"
          summary={tree.count
            ? `${project.name} · ${tree.count} functions in ${tree.modules.length} modules · ${tree.mandays} man-days · ${tree.progress}% done, weighted by man-days`
            : `${project.name} · no function yet`}
        />

        <section className="card fl-card" aria-labelledby="fl-title">
          <div className="panel-head">
            <div className="panel-head__text">
              <h2 id="fl-title" className="card-title">Modules & functions</h2>
              <span className="hint">Parent progress is the man-day weighted average of the rows below it</span>
            </div>
            <div className="wrap-row">
              <label className="fl-project">
                <span className="label-mono">Project</span>
                <select className="select-field" value={project.id} onChange={e => setHashParams({ project: e.target.value })}>
                  {db.projects.map(p => (
                    <option key={p.id} value={p.id}>{p.code} · {p.name}{withFunctions.has(p.id) ? '' : ' (empty)'}</option>
                  ))}
                </select>
              </label>
              {tree.count ? (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(allIds))}>
                  <Icon name={allCollapsed ? 'chevrons-up-down' : 'chevrons-down-up'} />
                  {allCollapsed ? 'Expand all' : 'Collapse all'}
                </button>
              ) : null}
            </div>
          </div>

          {tree.count === 0 ? (
            <div className="fl-empty">
              <Icon name="list-tree" />
              <p><strong>No function yet</strong> — import from Excel or create manually.</p>
              <p className="hint">Break {project.name} into modules and functions to estimate man-days and track weighted progress.</p>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table fl-table">
                <caption className="sr-only">Function List of {project.name}: modules, functions and sub-functions</caption>
                <thead>
                  <tr>
                    <th scope="col" className="label-mono">Module / function</th>
                    <th scope="col" className="label-mono">Type</th>
                    <th scope="col" className="label-mono">Complexity</th>
                    <th scope="col" className="label-mono num">Man-days</th>
                    <th scope="col" className="label-mono">PIC</th>
                    <th scope="col" className="label-mono">Status</th>
                    <th scope="col" className="label-mono">Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {tree.modules.map(m => <ModuleRows key={m.id} module={m} collapsed={collapsed} onToggle={toggle} />)}
                </tbody>
                <tfoot>
                  <tr className="fl-row fl-row--total">
                    <th scope="row" colSpan={3}>Project total</th>
                    <td className="num fl-mandays">{tree.mandays}</td>
                    <td colSpan={2}></td>
                    <td><Progress value={tree.progress} /></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
