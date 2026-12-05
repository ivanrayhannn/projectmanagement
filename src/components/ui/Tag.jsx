import Icon from './Icon.jsx'

// Small mono pill with a tone: info | positive | warning | danger | neutral | accent (or a project status).
export default function Tag({ tone = 'neutral', icon, children, title }) {
  return (
    <span className={'status-pill tag tone-' + tone} title={title}>
      {icon ? <Icon name={icon} /> : null}
      {children}
    </span>
  )
}
