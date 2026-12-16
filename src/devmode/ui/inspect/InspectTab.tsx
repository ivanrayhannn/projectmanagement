import type { ReactNode } from 'react'
import { COLOR_FORMATS, cssColor, formatColor, type ColorFormat } from '../../inspect/color'
import { formatLetterSpacing, formatLineHeight, formatPadding, formatPercent, formatShadow, formatTokenValue, px } from '../../inspect/format'
import { formatNumber } from '../../inspect/measure'
import type { InspectData, PaintInfo, TokenRef } from '../../inspect/properties'
import type { RGBA } from '../../model/types'
import { useStore, useStoreApi } from '../../store/react'
import { CopyValue } from './copy'
import type { InspectTabProps } from './tabs'

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

function Section({ title, id, children }: { title: string; id: string; children: ReactNode }) {
  return (
    <section className="ip-section" data-section={id}>
      <h3 className="ip-section-title">{title}</h3>
      {children}
    </section>
  )
}

function Row({ label, prop, children }: { label: string; prop: string; children: ReactNode }) {
  return (
    <div className="ip-row" data-prop={prop}>
      <span className="ip-label">{label}</span>
      <div className="ip-values">{children}</div>
    </div>
  )
}

function TokenChip({ token }: { token: TokenRef }) {
  const title = [token.kind === 'variable' ? 'Variable' : 'Style', token.collection, token.mode, token.aliasOf && `alias → ${token.aliasOf}`]
    .filter(Boolean)
    .join(' · ')
  return (
    <CopyValue text={token.tokenName} className="ip-token" title={`${title}. Klik untuk menyalin nama token.`}>
      <span className="ip-token-dot" aria-hidden />
      {token.tokenName}
    </CopyValue>
  )
}

function Swatch({ color }: { color: RGBA }) {
  return (
    <span className="ip-swatch" aria-hidden>
      <span style={{ background: cssColor(color) }} />
    </span>
  )
}

function ColorText({ color, format }: { color: RGBA; format: ColorFormat }) {
  const text = formatColor(color, format)
  return (
    <CopyValue text={text} className="ip-color">
      <Swatch color={color} />
      <span>{text}</span>
    </CopyValue>
  )
}

function PaintRow({ paint, label, prop, format }: { paint: PaintInfo; label: string; prop: string; format: ColorFormat }) {
  let value: ReactNode
  if (paint.kind === 'solid' && paint.color) value = <ColorText color={paint.color} format={format} />
  else if (paint.kind === 'gradient' && paint.stops) {
    const css = `linear-gradient(90deg, ${paint.stops.map((s) => `${formatColor(s.color, format)} ${formatNumber(s.position * 100)}%`).join(', ')})`
    value = (
      <CopyValue text={css} className="ip-color">
        <span className="ip-swatch" aria-hidden>
          <span style={{ background: `linear-gradient(90deg, ${paint.stops.map((s) => `${cssColor(s.color)} ${s.position * 100}%`).join(', ')})` }} />
        </span>
        <span>Gradien ({paint.stops.length} stop)</span>
      </CopyValue>
    )
  } else value = <CopyValue text={paint.type} />
  return (
    <Row label={label} prop={prop}>
      {paint.token && <TokenChip token={paint.token} />}
      {value}
      {!paint.visible && <span className="ip-note">tersembunyi</span>}
    </Row>
  )
}

const DIRECTION: Record<string, string> = { horizontal: 'Horizontal', vertical: 'Vertikal', grid: 'Grid' }
const ALIGN: Record<string, string> = {
  start: 'Start', min: 'Start', center: 'Center', end: 'End', max: 'End',
  spaceBetween: 'Space between', baseline: 'Baseline', stretch: 'Stretch',
}
const SIZING: Record<string, string> = { fixed: 'Fixed', hug: 'Hug', fill: 'Fill' }
const label = (map: Record<string, string>, v: string) => map[v] ?? v
const cap = (v: string) => (v ? v[0].toUpperCase() + v.slice(1) : v)

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

function ComponentBlock({ data }: { data: InspectData }) {
  const c = data.component
  if (!c) return null
  const variantEntries = Object.entries(c.variant)
  return (
    <div className="ip-component" data-testid="inspect-component">
      <div className="ip-component-head">
        <span className="ip-component-label">{c.role === 'instance' ? 'Komponen' : 'Komponen utama'}</span>
        <CopyValue text={c.componentName} className="ip-component-name" />
      </div>
      {c.description && <p className="ip-component-desc">{c.description}</p>}
      {variantEntries.map(([k, v]) => (
        <Row key={`v-${k}`} label={k} prop={`variant:${k}`}>
          <CopyValue text={v} />
        </Row>
      ))}
      {c.props.map((p) => {
        const text = typeof p.value === 'string' ? p.value : JSON.stringify(p.value) ?? ''
        return (
          <Row key={`p-${p.name}`} label={p.name} prop={`prop:${p.name}`}>
            <CopyValue text={text} />
            {c.role === 'instance' && !p.isDefault && <span className="ip-note" title={`Default: ${String(p.defaultValue ?? '—')}`}>diubah</span>}
          </Row>
        )
      })}
      {c.overrides.length > 0 && (
        <Row label="Override" prop="overrides">
          <CopyValue text={c.overrides.join(', ')} />
        </Row>
      )}
    </div>
  )
}

function LayoutSection({ data }: { data: InspectData }) {
  const l = data.layout
  const al = l.autoLayout
  const s = l.sizing
  return (
    <Section title="Layout" id="layout">
      <div className="ip-grid2">
        <Row label="W" prop="width"><CopyValue text={px(l.width)} /></Row>
        <Row label="H" prop="height"><CopyValue text={px(l.height)} /></Row>
        <Row label="X" prop="x"><CopyValue text={px(l.x)} /></Row>
        <Row label="Y" prop="y"><CopyValue text={px(l.y)} /></Row>
      </div>
      <Row label="Absolut" prop="absolute">
        <CopyValue text={`${px(l.absoluteX)}, ${px(l.absoluteY)}`} />
      </Row>
      {l.rotation !== 0 && <Row label="Rotasi" prop="rotation"><CopyValue text={`${formatNumber(l.rotation)}°`} /></Row>}
      {al && (
        <>
          <Row label="Auto layout" prop="direction"><CopyValue text={label(DIRECTION, al.direction)} /></Row>
          <Row label="Gap" prop="gap"><CopyValue text={px(al.gap)} /></Row>
          {al.crossGap != null && <Row label="Gap silang" prop="crossGap"><CopyValue text={px(al.crossGap)} /></Row>}
          <Row label="Padding" prop="padding">
            <CopyValue text={formatPadding(al.padding)} />
          </Row>
          <div className="ip-padding" data-prop="padding-sides">
            {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
              <span key={side} className="ip-padding-side">
                <span className="ip-mini-label">{side[0].toUpperCase()}</span>
                <CopyValue text={formatNumber(al.padding[side])} title={`Padding ${side}: ${px(al.padding[side])}`} />
              </span>
            ))}
          </div>
          <Row label="Align utama" prop="mainAlign"><CopyValue text={label(ALIGN, al.mainAlign)} /></Row>
          <Row label="Align silang" prop="crossAlign"><CopyValue text={label(ALIGN, al.crossAlign)} /></Row>
          {al.wrap && <Row label="Wrap" prop="wrap"><CopyValue text="Wrap" /></Row>}
        </>
      )}
      {s && (
        <>
          <Row label="Sizing" prop="sizing">
            <CopyValue text={`${label(SIZING, s.horizontal)} × ${label(SIZING, s.vertical)}`} title="Horizontal × vertikal" />
          </Row>
          {s.absolute && <Row label="Posisi" prop="absolutePosition"><CopyValue text="Absolute" /></Row>}
          {s.minWidth != null && <Row label="Min W" prop="minWidth"><CopyValue text={px(s.minWidth)} /></Row>}
          {s.maxWidth != null && <Row label="Max W" prop="maxWidth"><CopyValue text={px(s.maxWidth)} /></Row>}
          {s.minHeight != null && <Row label="Min H" prop="minHeight"><CopyValue text={px(s.minHeight)} /></Row>}
          {s.maxHeight != null && <Row label="Max H" prop="maxHeight"><CopyValue text={px(s.maxHeight)} /></Row>}
        </>
      )}
    </Section>
  )
}

function AppearanceSection({ data, format }: { data: InspectData; format: ColorFormat }) {
  const a = data.appearance
  const isText = !!data.typography
  // Text colour is shown under Typography.
  const fills = isText ? [] : a.fills
  const r = a.radius
  const showBlend = a.blend !== 'normal' && a.blend !== 'passThrough' && a.blend !== 'pass_through'
  const rows: ReactNode[] = []
  fills.forEach((p, i) => rows.push(<PaintRow key={`f${i}`} paint={p} label={fills.length > 1 ? `Fill ${i + 1}` : 'Fill'} prop={`fill-${i}`} format={format} />))
  a.strokes.forEach((p, i) => rows.push(<PaintRow key={`s${i}`} paint={p} label={a.strokes.length > 1 ? `Stroke ${i + 1}` : 'Stroke'} prop={`stroke-${i}`} format={format} />))
  if (a.stroke) {
    rows.push(
      <Row key="sw" label="Tebal" prop="strokeWeight">
        <CopyValue text={px(a.stroke.weight)} />
        <span className="ip-note">{cap(a.stroke.align)}</span>
      </Row>,
    )
    if (a.stroke.dashes.length) rows.push(<Row key="sd" label="Dash" prop="strokeDashes"><CopyValue text={a.stroke.dashes.map(formatNumber).join(' ')} /></Row>)
  }
  if (r) {
    rows.push(
      <Row key="r" label="Radius" prop="radius">
        {r.uniform != null ? (
          <CopyValue text={px(r.uniform)} />
        ) : (
          <CopyValue text={`${px(r.topLeft)} ${px(r.topRight)} ${px(r.bottomRight)} ${px(r.bottomLeft)}`} title="Kiri-atas, kanan-atas, kanan-bawah, kiri-bawah" />
        )}
      </Row>,
    )
  }
  if (a.opacity !== 1) rows.push(<Row key="o" label="Opacity" prop="opacity"><CopyValue text={formatPercent(a.opacity)} /></Row>)
  if (showBlend) rows.push(<Row key="b" label="Blend" prop="blend"><CopyValue text={a.blend} /></Row>)
  a.shadows.forEach((s, i) => {
    rows.push(
      <div key={`sh${i}`} className="ip-shadow" data-prop={`shadow-${i}`}>
        <Row label={s.type === 'inner' ? 'Inner shadow' : 'Shadow'} prop={`shadow-${i}-color`}>
          <ColorText color={s.color} format={format} />
          {!s.visible && <span className="ip-note">tersembunyi</span>}
        </Row>
        <div className="ip-shadow-values">
          {([['X', s.x], ['Y', s.y], ['Blur', s.blur], ['Spread', s.spread]] as const).map(([k, v]) => (
            <span key={k} className="ip-padding-side">
              <span className="ip-mini-label">{k}</span>
              <CopyValue text={px(v)} />
            </span>
          ))}
        </div>
        <Row label="CSS" prop={`shadow-${i}-css`}>
          <CopyValue text={`box-shadow: ${formatShadow(s, format)};`} className="ip-mono" />
        </Row>
      </div>,
    )
  })
  a.blurs.forEach((b, i) => rows.push(
    <Row key={`bl${i}`} label={b.type === 'layer' ? 'Layer blur' : 'Background blur'} prop={`blur-${i}`}><CopyValue text={px(b.radius)} /></Row>,
  ))
  if (!rows.length) return null
  return <Section title="Tampilan" id="appearance">{rows}</Section>
}

function TypographySection({ data, format }: { data: InspectData; format: ColorFormat }) {
  const t = data.typography
  if (!t) return null
  return (
    <Section title="Tipografi" id="typography">
      <Row label="Font" prop="fontFamily"><CopyValue text={t.fontFamily} /></Row>
      <Row label="Gaya" prop="fontStyle">
        <CopyValue text={t.fontStyle} />
        <CopyValue text={String(t.fontWeight)} title={`font-weight: ${t.fontWeight}`} />
      </Row>
      <Row label="Ukuran" prop="fontSize"><CopyValue text={px(t.fontSize)} /></Row>
      <Row label="Line height" prop="lineHeight">
        <CopyValue text={formatLineHeight(t.lineHeight)} />
        {t.lineHeight.unit !== 'px' && <span className="ip-note">{px(t.lineHeight.px)}</span>}
      </Row>
      <Row label="Letter sp." prop="letterSpacing"><CopyValue text={formatLetterSpacing(t.letterSpacing)} /></Row>
      <Row label="Rata" prop="align">
        <CopyValue text={cap(t.alignH)} title="Horizontal" />
        <CopyValue text={cap(t.alignV)} title="Vertikal" />
      </Row>
      {t.case !== 'original' && <Row label="Case" prop="case"><CopyValue text={cap(t.case)} /></Row>}
      {t.decoration !== 'none' && <Row label="Dekorasi" prop="decoration"><CopyValue text={cap(t.decoration)} /></Row>}
      {t.fills.map((p, i) => <PaintRow key={i} paint={p} label={t.fills.length > 1 ? `Warna ${i + 1}` : 'Warna'} prop={`textColor-${i}`} format={format} />)}
      <div className="ip-text-block" data-prop="characters">
        <div className="ip-text-head">
          <span className="ip-label">Isi teks</span>
          {t.token && <TokenChip token={t.token} />}
        </div>
        <CopyValue text={t.characters} className="ip-text-content" title="Klik untuk menyalin isi teks">
          <pre>{t.characters}</pre>
        </CopyValue>
      </div>
    </Section>
  )
}

function TokensSection({ data, format }: { data: InspectData; format: ColorFormat }) {
  if (!data.tokens.length) return null
  return (
    <Section title="Token" id="tokens">
      {data.tokens.map((t) => (
        <Row key={`${t.kind}-${t.property}`} label={t.property} prop={`token:${t.property}`}>
          <TokenChip token={t} />
          <CopyValue text={formatTokenValue(t, format)} />
        </Row>
      ))}
    </Section>
  )
}

export function ColorFormatPicker() {
  const api = useStoreApi()
  const format = useStore((s) => s.colorFormat)
  return (
    <div className="ip-format" role="radiogroup" aria-label="Format warna" data-testid="color-format">
      {COLOR_FORMATS.map((f) => (
        <button
          key={f}
          type="button"
          role="radio"
          aria-checked={format === f}
          className={format === f ? 'is-active' : ''}
          data-format={f}
          onClick={() => api.getState().setColorFormat(f)}
        >
          {f.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Tab
// ---------------------------------------------------------------------------

export function InspectTab({ data }: InspectTabProps) {
  const format = useStore((s) => s.colorFormat)
  return (
    <div className="ip-inspect" data-testid="inspect-tab">
      <ComponentBlock data={data} />
      <LayoutSection data={data} />
      <AppearanceSection data={data} format={format} />
      <TypographySection data={data} format={format} />
      <TokensSection data={data} format={format} />
    </div>
  )
}

/** Shown in the Code tab until code generation lands (T-4). */
export function CodePlaceholder() {
  return (
    <div className="ip-placeholder" data-testid="code-placeholder">
      <strong>Code</strong>
      <p>Segera: cuplikan CSS dan kode untuk layer terpilih.</p>
    </div>
  )
}
