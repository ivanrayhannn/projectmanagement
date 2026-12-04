// Thin wrapper around the <iconify-icon> web component (Lucide set, registered offline in lib/icons.js).
export default function Icon({ name, size, label, className, style }) {
  return (
    <iconify-icon
      icon={'lucide:' + name}
      class={className}
      aria-hidden={label ? undefined : 'true'}
      aria-label={label}
      role={label ? 'img' : undefined}
      style={size ? { fontSize: typeof size === 'number' ? size + 'px' : size, ...style } : style}
    ></iconify-icon>
  )
}
