import Icon from '../../components/ui/Icon.jsx'
import Avatar from '../../components/ui/Avatar.jsx'
import Modal from '../../components/ui/Modal.jsx'
import ProgressBar from '../../components/ui/ProgressBar.jsx'
import Tag from '../../components/ui/Tag.jsx'
import { FUNCTION_STATUS } from '../../data/functions.js'
import { memberById } from '../../data/lookup.js'
import { setHashParams } from '../../lib/useHashRoute.js'

const COMPLEXITY_TONE = { Low: 'neutral', Medium: 'info', High: 'warning' }

// Finds a node and its ancestors in the built tree (module → function → sub-function).
export function findInTree(modules, id) {
  for (const module of modules) {
    const stack = module.children.map(node => ({ node, path: [] }))
    while (stack.length) {
      const { node, path } = stack.pop()
      if (node.id === id) return { node, module, parents: path }
      node.children.forEach(child => stack.push({ node: child, path: [...path, node] }))
    }
  }
  return null
}

const open = id => setHashParams({ fn: id })

function Fact({ label, children }) {
  return (
    <div className="fd-fact">
      <dt className="label-mono">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function Body({ project, module, node, parents }) {
  const parent = parents[parents.length - 1] ?? null
  const isParent = node.children.length > 0
  const status = FUNCTION_STATUS[node.status]
  const pic = memberById[node.pic]
  const share = module.mandays ? Math.round((node.mandays / module.mandays) * 100) : 0

  return (
    <div className="fd">
      <nav className="fd-path" aria-label="Location in the Function List">
        <span>{project.code}</span>
        <Icon name="chevron-right" />
        <span>{module.name}</span>
        {parents.map(p => (
          <span key={p.id} className="fd-path__step">
            <Icon name="chevron-right" />
            <button type="button" className="link-btn" onClick={() => open(p.id)}>{p.code}</button>
          </span>
        ))}
      </nav>

      <div className="wrap-row">
        {isParent ? <Tag tone="neutral" icon="list-tree">{node.children.length} sub-functions</Tag> : <Tag tone={status.tone}>{status.label}</Tag>}
        <Tag tone="accent">{node.type}</Tag>
        <Tag tone={COMPLEXITY_TONE[node.complexity]}>{node.complexity} complexity</Tag>
      </div>

      <p className={node.description ? 'fd-desc' : 'fd-desc hint'}>{node.description || 'No description yet.'}</p>

      <section className="fd-progress" aria-label="Progress">
        <div className="fd-progress__head">
          <span className="label-mono">Progress</span>
          <strong>{node.progress}%</strong>
        </div>
        <ProgressBar value={node.progress} tone={node.progress >= 100 ? 'var(--color-positive)' : 'var(--color-accent)'} />
        <span className="hint">
          {isParent
            ? `Man-day weighted average of ${node.children.length} sub-functions.`
            : node.status === 'done' ? 'Done.' : 'Updated from daily progress of its tasks.'}
        </span>
      </section>

      <dl className="fd-facts">
        <Fact label="Code"><span className="mono">{node.code}</span></Fact>
        <Fact label="Estimate">
          {node.mandays} man-days
          <span className="hint">{isParent ? ' · sum of sub-functions' : ''} · {share}% of {module.name}</span>
        </Fact>
        <Fact label="PIC">
          {pic ? (
            <span className="fd-person">
              <Avatar name={pic.name} size="sm" />
              <span>{pic.name}<span className="hint"> · {pic.role}</span></span>
            </span>
          ) : '—'}
        </Fact>
        <Fact label="Document">
          {node.doc ? (
            <span className="fd-doc">
              <Icon name="file-text" />
              <span>{node.doc.name}</span>
              <span className="mono-faint">{node.doc.kind} · v{node.doc.version}</span>
            </span>
          ) : <span className="hint">No FSD / UISS / TSD linked</span>}
        </Fact>
        <Fact label="Module">{module.name}</Fact>
        {parent ? (
          <Fact label="Parent function">
            <button type="button" className="link-btn" onClick={() => open(parent.id)}>{parent.code} · {parent.name}</button>
          </Fact>
        ) : null}
      </dl>

      {isParent ? (
        <section className="fd-children" aria-labelledby="fd-children-title">
          <h3 id="fd-children-title" className="label-mono section-label">Sub-functions · {node.children.length}</h3>
          <ul>
            {node.children.map(child => (
              <li key={child.id}>
                <button type="button" className="fd-child" onClick={() => open(child.id)}>
                  <span className="fd-child__name">
                    <span>{child.name}</span>
                    <span className="mono-faint">{child.code} · {child.mandays} md · {memberById[child.pic]?.name ?? '—'}</span>
                  </span>
                  <Tag tone={FUNCTION_STATUS[child.status].tone}>{FUNCTION_STATUS[child.status].label}</Tag>
                  <span className="fd-child__pct">{child.progress}%</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

/** Side panel for one function, opened with ?fn=<id> on the Function List. Full screen below 1024px. */
export default function FunctionDetail({ project, modules, fnId }) {
  const found = fnId ? findInTree(modules, fnId) : null
  return (
    <Modal
      side
      open={Boolean(found)}
      onClose={() => setHashParams({ fn: null })}
      eyebrow={found ? `${found.node.code} · Function` : ''}
      title={found?.node.name ?? ''}
    >
      {found ? <Body key={found.node.id} project={project} {...found} /> : null}
    </Modal>
  )
}
