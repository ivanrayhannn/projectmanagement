// Minimal .xlsx writer for the browser: cell values, a fixed style set, merges, list validations,
// frozen header rows and DrawingML flow diagrams (shapes, arrows, pictures) from the flow model.
import { zipSync, strToU8 } from 'fflate'
import { escapeXml } from '../escapeXml.js'

const EMU = 9525 // per px at 96 dpi

const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const NS_PKG = 'http://schemas.openxmlformats.org/package/2006/relationships'
const NS_XDR = 'http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing'
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main'

export const esc = escapeXml

// ---- Styles: refer to them by name in cells ({ v, s: 'header' }) ----
export const STYLE = { default: 0, title: 1, hint: 2, header: 3, label: 4, input: 5, inputBold: 6, section: 7, required: 8, example: 9 }

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="${NS_MAIN}">
<fonts count="7">
<font><sz val="10"/><color rgb="FF262626"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="10"/><color rgb="FF262626"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="14"/><color rgb="FF1F3864"/><name val="Arial"/><family val="2"/></font>
<font><i/><sz val="9"/><color rgb="FF595959"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="10"/><color rgb="FF1F3864"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="10"/><color rgb="FFC00000"/><name val="Arial"/><family val="2"/></font>
</fonts>
<fills count="8">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1F3864"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE2EFDA"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFDEEBF7"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="49" fontId="0" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="49" fontId="1" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="5" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="6" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="49" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

export function colName(index) {
  let n = index + 1
  let name = ''
  while (n > 0) {
    const r = (n - 1) % 26
    name = String.fromCharCode(65 + r) + name
    n = Math.floor((n - 1) / 26)
  }
  return name
}

function cellXml(ref, cell) {
  if (cell == null) return ''
  const { v, s = 'default' } = typeof cell === 'object' ? cell : { v: cell }
  const style = STYLE[s] ?? 0
  if (v === null || v === undefined || v === '') return style ? `<c r="${ref}" s="${style}"/>` : ''
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${style}"><v>${v}</v></c>`
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
}

function sheetXml(sheet, hasDrawing) {
  const parts = [`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_R}">`]
  if (sheet.tabColor) parts.push(`<sheetPr><tabColor rgb="FF${sheet.tabColor.replace('#', '')}"/></sheetPr>`)
  const view = [`<sheetView workbookViewId="0"${sheet.gridLines === false ? ' showGridLines="0"' : ''}${sheet.zoom ? ` zoomScale="${sheet.zoom}"` : ''}>`]
  if (sheet.freezeRows) view.push(`<pane ySplit="${sheet.freezeRows}" topLeftCell="A${sheet.freezeRows + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${sheet.freezeRows + 1}" sqref="A${sheet.freezeRows + 1}"/>`)
  view.push('</sheetView>')
  parts.push(`<sheetViews>${view.join('')}</sheetViews>`)
  parts.push('<sheetFormatPr defaultRowHeight="15"/>')
  if (sheet.cols?.length) {
    parts.push('<cols>' + sheet.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>')
  }
  parts.push('<sheetData>')
  ;(sheet.rows ?? []).forEach((row, r) => {
    if (!row) return
    const cells = (row.cells ?? []).map((cell, c) => cellXml(colName(c) + (r + 1), cell)).join('')
    const ht = row.ht ? ` ht="${row.ht}" customHeight="1"` : ''
    if (cells || ht) parts.push(`<row r="${r + 1}"${ht}>${cells}</row>`)
  })
  parts.push('</sheetData>')
  if (sheet.merges?.length) parts.push(`<mergeCells count="${sheet.merges.length}">${sheet.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`)
  if (sheet.validations?.length) {
    parts.push(`<dataValidations count="${sheet.validations.length}">` + sheet.validations.map(v =>
      `<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="${v.sqref}"><formula1>"${esc(v.list.join(','))}"</formula1></dataValidation>`,
    ).join('') + '</dataValidations>')
  }
  parts.push('<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>')
  parts.push(`<pageSetup orientation="landscape" paperSize="9"${sheet.fitWidth ? ' fitToHeight="0"' : ''}/>`)
  if (hasDrawing) parts.push('<drawing r:id="rId1"/>')
  parts.push('</worksheet>')
  return parts.join('')
}

// ---- DrawingML from the flow model ----
const emu = px => Math.round(px * EMU)
const hex = color => color.replace('#', '').toUpperCase()

function fillXml(color) {
  return color ? `<a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill>` : '<a:noFill/>'
}

function lineXml(shape) {
  if (!shape.stroke) return '<a:ln><a:noFill/></a:ln>'
  const dash = shape.dash ? `<a:prstDash val="${shape.dash}"/>` : ''
  const head = shape.head ? '<a:headEnd type="triangle" w="med" len="med"/>' : ''
  const tail = shape.tail ? '<a:tailEnd type="triangle" w="med" len="med"/>' : ''
  return `<a:ln w="${emu(shape.strokeW ?? 1)}">${fillXml(shape.stroke)}${dash}${head}${tail}</a:ln>`
}

function geomXml(shape) {
  if (shape.geom !== 'custom') return `<a:prstGeom prst="${shape.geom}"><a:avLst/></a:prstGeom>`
  const paths = shape.path.map(p => {
    const cmds = p.cmds.map(([op, ...v]) => {
      if (op === 'M') return `<a:moveTo><a:pt x="${emu(v[0])}" y="${emu(v[1])}"/></a:moveTo>`
      if (op === 'L') return `<a:lnTo><a:pt x="${emu(v[0])}" y="${emu(v[1])}"/></a:lnTo>`
      if (op === 'C') return `<a:cubicBezTo><a:pt x="${emu(v[0])}" y="${emu(v[1])}"/><a:pt x="${emu(v[2])}" y="${emu(v[3])}"/><a:pt x="${emu(v[4])}" y="${emu(v[5])}"/></a:cubicBezTo>`
      return '<a:close/>'
    }).join('')
    return `<a:path w="${emu(p.w)}" h="${emu(p.h)}"${shape.fill ? '' : ' fill="none"'}>${cmds}</a:path>`
  }).join('')
  return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst>${paths}</a:pathLst></a:custGeom>`
}

function textXml(text) {
  if (!text) return '<xdr:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></xdr:txBody>'
  const [l, t, r, b] = (text.inset ?? [5, 5, 5, 5]).map(emu)
  const paras = text.paras.map(p => {
    const runs = p.runs.map(run => {
      const attrs = `lang="en-US" sz="${Math.round((run.size ?? 10) * 100)}" b="${run.bold ? 1 : 0}"${run.italic ? ' i="1"' : ''}`
      return `<a:r><a:rPr ${attrs}><a:solidFill><a:srgbClr val="${hex(run.color ?? '#262626')}"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr><a:t>${esc(run.text)}</a:t></a:r>`
    }).join('')
    return `<a:p><a:pPr algn="${p.align ?? 'l'}"/>${runs}</a:p>`
  }).join('')
  return `<xdr:txBody><a:bodyPr wrap="${text.wrap === false ? 'none' : 'square'}" lIns="${l}" tIns="${t}" rIns="${r}" bIns="${b}" anchor="${text.anchor ?? 'ctr'}" rtlCol="0"/><a:lstStyle/>${paras}</xdr:txBody>`
}

function xfrmXml(shape) {
  const rot = shape.rot ? ` rot="${Math.round(shape.rot * 60000)}"` : ''
  const flip = `${shape.flipH ? ' flipH="1"' : ''}${shape.flipV ? ' flipV="1"' : ''}`
  return `<a:xfrm${rot}${flip}><a:off x="${emu(shape.x)}" y="${emu(shape.y)}"/><a:ext cx="${emu(shape.w)}" cy="${emu(shape.h)}"/></a:xfrm>`
}

function anchorOpen(shape) {
  return `<xdr:absoluteAnchor><xdr:pos x="${emu(shape.x)}" y="${emu(shape.y)}"/><xdr:ext cx="${emu(shape.w)}" cy="${emu(shape.h)}"/>`
}

/** DrawingML for a flow. Pictures become media files; returns { xml, media: [{ name, bytes, ext }] }. */
function drawingXml(flow, sheetIndex) {
  const media = []
  const offset = flow.offset ?? { x: 0, y: 0 }
  const items = flow.shapes.map((raw, i) => {
    const shape = { ...raw, x: raw.x + offset.x, y: raw.y + offset.y }
    const id = i + 2
    const name = esc(shape.name || `Shape ${id}`)
    if (shape.t === 'pic') {
      const decoded = decodeDataUrl(shape.src)
      if (!decoded) return ''
      const file = `image${sheetIndex}_${media.length + 1}.${decoded.ext}`
      media.push({ name: file, bytes: decoded.bytes, ext: decoded.ext })
      const rId = `rIdImg${media.length}`
      return `${anchorOpen(shape)}<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${id}" name="${name}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr>${xfrmXml(shape)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:absoluteAnchor>`
    }
    const txBox = shape.name === 'TextBox' ? ' txBox="1"' : ''
    return `${anchorOpen(shape)}<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${id}" name="${name}"/><xdr:cNvSpPr${txBox}/></xdr:nvSpPr><xdr:spPr>${xfrmXml(shape)}${geomXml(shape)}${fillXml(shape.fill)}${lineXml(shape)}</xdr:spPr>${textXml(shape.text)}</xdr:sp><xdr:clientData/></xdr:absoluteAnchor>`
  })
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="${NS_XDR}" xmlns:a="${NS_A}" xmlns:r="${NS_R}">${items.join('')}</xdr:wsDr>`
  return { xml, media }
}

function decodeDataUrl(src) {
  const match = /^data:image\/(png|jpe?g|gif);base64,(.+)$/i.exec(src ?? '')
  if (!match) return null
  const binary = atob(match[2])
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const ext = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase()
  return { bytes, ext }
}

/**
 * Build an .xlsx file. sheets: [{ name, cols: [widths], rows: [{ ht?, cells: [value | { v, s }] }],
 * merges?, validations?: [{ sqref, list }], freezeRows?, gridLines?, tabColor?, flow?: { shapes, offset? } }]
 */
export function buildXlsx(sheets, { title = 'DX Hub' } = {}) {
  const files = {}
  const overrides = []
  const sheetEntries = []
  const workbookRels = []
  sheets.forEach((sheet, i) => {
    const n = i + 1
    const hasDrawing = Boolean(sheet.flow?.shapes?.length)
    files[`xl/worksheets/sheet${n}.xml`] = strToU8(sheetXml(sheet, hasDrawing))
    overrides.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    sheetEntries.push(`<sheet name="${esc(sheet.name)}" sheetId="${n}" r:id="rId${n}"/>`)
    workbookRels.push(`<Relationship Id="rId${n}" Type="${NS_R}/worksheet" Target="worksheets/sheet${n}.xml"/>`)
    if (hasDrawing) {
      const { xml, media } = drawingXml(sheet.flow, n)
      files[`xl/drawings/drawing${n}.xml`] = strToU8(xml)
      overrides.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`)
      files[`xl/worksheets/_rels/sheet${n}.xml.rels`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_PKG}"><Relationship Id="rId1" Type="${NS_R}/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>`)
      if (media.length) {
        const rels = media.map((m, k) => {
          files[`xl/media/${m.name}`] = m.bytes
          return `<Relationship Id="rIdImg${k + 1}" Type="${NS_R}/image" Target="../media/${m.name}"/>`
        }).join('')
        files[`xl/drawings/_rels/drawing${n}.xml.rels`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_PKG}">${rels}</Relationships>`)
      }
    }
  })
  const stylesId = sheets.length + 1
  workbookRels.push(`<Relationship Id="rId${stylesId}" Type="${NS_R}/styles" Target="styles.xml"/>`)

  files['[Content_Types].xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${overrides.join('')}</Types>`)
  files['_rels/.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_PKG}"><Relationship Id="rId1" Type="${NS_R}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`)
  files['docProps/core.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(title)}</dc:title><dc:creator>DX Hub</dc:creator></cp:coreProperties>`)
  files['xl/workbook.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${NS_MAIN}" xmlns:r="${NS_R}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheetEntries.join('')}</sheets></workbook>`)
  files['xl/_rels/workbook.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${NS_PKG}">${workbookRels.join('')}</Relationships>`)
  files['xl/styles.xml'] = strToU8(STYLES_XML)
  return zipSync(files, { level: 6 })
}

export function downloadBytes(filename, bytes, type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
