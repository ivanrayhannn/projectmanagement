// Initials avatar. `size="sm"` is the 24px table variant.
export function initials(name) {
  return name.split(' ').map(word => word[0]).slice(0, 2).join('')
}

export default function Avatar({ name, size, outlined = false, title }) {
  const className = ['avatar', size === 'sm' && 'avatar--sm', outlined && 'avatar--outlined'].filter(Boolean).join(' ')
  return (
    <span className={className} aria-hidden="true" title={title}>
      {initials(name)}
    </span>
  )
}
