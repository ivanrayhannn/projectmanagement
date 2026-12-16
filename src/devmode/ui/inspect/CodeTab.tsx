import { memo, useMemo, useState } from 'react'
import { DEFAULT_GENERATOR, getGenerator, getGenerators } from '../../codegen'
import { highlightLines, type Span } from '../../codegen/highlight'
import { useStore, useStoreApi } from '../../store/react'
import { useCopy } from './copy'
import type { InspectTabProps } from './tabs'

/** Lines shown before "Tampilkan semua" when the output is very long. */
export const CODE_LINE_LIMIT = 2000

/** Code tab: generated code for the selected layer (and its descendants) in the chosen language. */
export function CodeTab({ node, doc }: InspectTabProps) {
  const api = useStoreApi()
  const genId = useStore((s) => s.codeGenerator)
  const colorFormat = useStore((s) => s.colorFormat)
  const copy = useCopy()
  const generators = getGenerators()
  const gen = getGenerator(genId) ?? getGenerator(DEFAULT_GENERATOR) ?? generators[0]

  const result = useMemo(() => {
    try {
      return { code: gen.generate(node, doc, { colorFormat }), error: null as string | null }
    } catch (e) {
      return { code: '', error: e instanceof Error ? e.message : String(e) }
    }
  }, [gen, node, doc, colorFormat])
  const lines = useMemo(() => highlightLines(result.code, gen.language), [result.code, gen.language])

  // Expansion belongs to one output: selecting another layer or language collapses again.
  const [expandedFor, setExpandedFor] = useState<string | null>(null)
  const truncated = lines.length > CODE_LINE_LIMIT && expandedFor !== result.code
  const shown = truncated ? lines.slice(0, CODE_LINE_LIMIT) : lines

  return (
    <div className="code-tab" data-testid="code-tab">
      <div className="code-toolbar">
        <div className="code-langs" role="radiogroup" aria-label="Bahasa kode" data-testid="code-lang">
          {generators.map((g) => (
            <button
              key={g.id}
              type="button"
              role="radio"
              aria-checked={g === gen}
              className={g === gen ? 'is-active' : ''}
              data-gen={g.id}
              onClick={() => api.getState().setCodeGenerator(g.id)}
            >
              {g.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="code-copy"
          data-testid="code-copy"
          disabled={!result.code}
          onClick={() => copy(result.code)}
          title={`Salin kode ${gen.label}`}
        >
          Copy
        </button>
      </div>
      {result.error ? (
        <p className="code-error" role="alert" data-testid="code-error">Gagal membuat kode: {result.error}</p>
      ) : (
        <>
          <p className="code-meta" data-testid="code-meta">
            {gen.label} · {lines.length} baris
          </p>
          <CodeBlock lines={shown} language={gen.language} />
          {truncated && (
            <div className="code-more">
              <span>Menampilkan {CODE_LINE_LIMIT} dari {lines.length} baris.</span>
              <button type="button" data-testid="code-show-all" onClick={() => setExpandedFor(result.code)}>
                Tampilkan semua
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

const CodeBlock = memo(function CodeBlock({ lines, language }: { lines: Span[][]; language: string }) {
  const gutter = String(lines.length).length
  return (
    <pre className={`code-block lang-${language}`} data-testid="code-block" data-lang={language} tabIndex={0} style={{ ['--gutter' as string]: `${gutter + 1}ch` }}>
      <code>
        {lines.map((spans, i) => (
          <span className="code-line" key={i}>
            <span className="code-ln" aria-hidden="true">{i + 1}</span>
            <span className="code-text">
              {spans.map((s, j) => (s.cls === 'plain' ? s.text : <span key={j} className={`hl-${s.cls}`}>{s.text}</span>))}
              {'\n'}
            </span>
          </span>
        ))}
      </code>
    </pre>
  )
})
