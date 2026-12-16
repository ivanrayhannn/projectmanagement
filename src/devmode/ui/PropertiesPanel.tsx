import { absoluteBounds, getNode } from '../model/loader'
import { HandoffSection } from '../handoff/HandoffSection'
import { useStore } from '../store/react'

const fmt = (v: number) => String(Math.round(v * 100) / 100)

/** Basic read-only properties for design mode. Dev Mode uses the Inspect panel (ui/inspect). */
export function PropertiesPanel() {
  const doc = useStore((s) => s.document)
  const selection = useStore((s) => s.selection)
  if (!doc) return null
  if (!selection.length) return <p className="panel-empty">Pilih layer di kanvas atau daftar layer.</p>
  if (selection.length > 1) return <p className="panel-empty">{selection.length} layer dipilih</p>
  const node = getNode(doc, selection[0])
  if (!node) return null
  const abs = absoluteBounds(doc, node.id)
  const t = node.transform ?? [1, 0, 0, 1, 0, 0]
  const rows: [string, string][] = [
    ['Nama', node.name],
    ['Tipe', node.type],
    ['X', fmt(t[4])],
    ['Y', fmt(t[5])],
    ['W', fmt(node.width)],
    ['H', fmt(node.height)],
  ]
  if (abs) rows.push(['Absolut', `${fmt(abs.x)}, ${fmt(abs.y)}`])
  return (
    <>
      <dl className="props" data-testid="props">
        {rows.map(([k, v]) => (
          <div key={k} className="props-row" data-prop={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <HandoffSection id={node.id} />
    </>
  )
}
