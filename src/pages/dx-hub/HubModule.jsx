import Icon from '../../components/ui/Icon.jsx'

// One module tile on the DX Hub flow map: icon, title, link to the module page, body, optional footer chips.
export default function HubModule({ icon, tone = 'info', title, href, className, children, footer }) {
  return (
    <article className={'hub-module tone-' + tone + (className ? ' ' + className : '')}>
      <header className="hub-module__head">
        <span className="hub-module__icon" aria-hidden="true"><Icon name={icon} /></span>
        <h3 className="hub-module__title">{title}</h3>
        <a href={href} className="hub-module__link" aria-label={'Open ' + title}>
          <Icon name="arrow-up-right" />
        </a>
      </header>
      <div className="hub-module__body">{children}</div>
      {footer ? <footer className="hub-module__foot">{footer}</footer> : null}
    </article>
  )
}
