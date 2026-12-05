import Icon from './Icon.jsx'

// Page title block: mono eyebrow (period/context), h1, one-line summary, actions on the right.
export default function PageHeader({ eyebrow, eyebrowIcon = 'clock', title, summary, actions, nodeId }) {
  return (
    <section className="page-header" data-node-id={nodeId}>
      <div className="page-header__text">
        {eyebrow ? (
          <span className="page-eyebrow label-mono">
            <Icon name={eyebrowIcon} />
            {eyebrow}
          </span>
        ) : null}
        <h1 className="page-title">{title}</h1>
        {summary ? <p className="page-summary">{summary}</p> : null}
      </div>
      {actions ? <div className="layout-cluster">{actions}</div> : null}
    </section>
  )
}
