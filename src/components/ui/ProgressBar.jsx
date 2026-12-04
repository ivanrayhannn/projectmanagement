// Decorative 6px progress bar. `tone` is any CSS colour, normally a status token.
export default function ProgressBar({ value, tone = 'var(--color-accent)' }) {
  const width = Math.max(0, Math.min(100, value))
  return (
    <span className="progress" aria-hidden="true" style={{ '--progress-tone': tone }}>
      <span className="progress__fill" style={{ width: width + '%' }}></span>
    </span>
  )
}
