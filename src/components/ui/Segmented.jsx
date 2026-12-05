// Segmented filter control (radio-group semantics). options: [{ value, label, count? }]
export default function Segmented({ label, options, value, onChange }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          className="segmented__option"
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count != null ? <span className="segmented__count">{option.count}</span> : null}
        </button>
      ))}
    </div>
  )
}
