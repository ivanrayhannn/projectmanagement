import { useState } from 'react'
import { CATEGORIES, DEFAULT_CATEGORY, MAX_TEXT, type AnnotationCategory } from './model'

/** Text + category editor used for new notes and for editing existing ones. */
export function AnnotationForm({ initialText = '', initialCategory = DEFAULT_CATEGORY, submitLabel, onSubmit, onCancel }: {
  initialText?: string
  initialCategory?: AnnotationCategory
  submitLabel: string
  onSubmit: (text: string, category: AnnotationCategory) => void
  onCancel: () => void
}) {
  const [text, setText] = useState(initialText)
  const [category, setCategory] = useState<AnnotationCategory>(initialCategory)
  const empty = !text.trim()
  const submit = () => {
    if (!empty) onSubmit(text, category)
  }
  return (
    <form
      className="ann-form"
      data-testid="annotation-form"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <textarea
        autoFocus
        rows={3}
        maxLength={MAX_TEXT}
        value={text}
        placeholder="Tulis catatan untuk elemen ini…"
        aria-label="Teks anotasi"
        data-testid="annotation-text"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            submit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            onCancel()
          }
        }}
      />
      <div className="ann-cats" role="radiogroup" aria-label="Kategori">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={category === c.id}
            className={`ann-cat${category === c.id ? ' is-on' : ''}`}
            style={{ ['--cat' as string]: c.color }}
            data-testid="annotation-category"
            data-category={c.id}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="ann-form-actions">
        <span className="ann-hint">Ctrl+Enter untuk simpan</span>
        <button type="button" onClick={onCancel} data-testid="annotation-cancel">Batal</button>
        <button type="submit" className="ann-primary" disabled={empty} data-testid="annotation-save">{submitLabel}</button>
      </div>
    </form>
  )
}
