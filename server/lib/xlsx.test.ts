import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { SAMPLE_SHEET } from '../../src/lib/functionImport.js'
import { buildXlsx } from '../../src/lib/xlsx/write.js'
import { readWorkbook, WorkbookError } from './xlsx'

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'

// A workbook written by hand, with the cell kinds Excel uses.
function handWritten() {
  return zipSync({
    'xl/workbook.xml': strToU8(`<?xml version="1.0"?><workbook xmlns="${NS}" xmlns:r="r"><sheets><sheet name="Hidden" sheetId="2" state="hidden" r:id="rId2"/><sheet name="Data &amp; more" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>'),
    'xl/sharedStrings.xml': strToU8(`<sst xmlns="${NS}"><si><t>Code</t></si><si><r><t>Lead </t></r><r><t xml:space="preserve">capture</t></r><rPh><t>x</t></rPh></si><si><t>A &lt;b&gt; &#233;</t></si></sst>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet xmlns="${NS}"><sheetData>
      <row r="2"><c r="B2" t="s"><v>0</v></c><c r="D2" t="s"><v>1</v></c></row>
      <row r="3"><c r="B3"><v>3.5</v></c><c r="C3" t="b"><v>1</v></c><c r="D3" t="inlineStr"><is><t>inline</t></is></c><c r="E3" t="str"><f>A1</f><v>calc</v></c><c r="F3" t="s"><v>2</v></c></row>
      <row r="4"><c><v>1</v></c><c><v>2</v></c></row>
    </sheetData></worksheet>`),
    'xl/worksheets/sheet2.xml': strToU8(`<worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1"><v>9</v></c></row></sheetData></worksheet>`),
  })
}

describe('readWorkbook', () => {
  it('reads shared, rich, inline, boolean, formula and number cells', () => {
    const [hidden, data] = readWorkbook(handWritten())
    expect(hidden).toEqual({ name: 'Hidden', hidden: true, rows: [[9]] })
    expect(data.name).toBe('Data & more')
    expect(data.rows).toEqual([[], [undefined, 'Code', undefined, 'Lead capture'], [undefined, 3.5, 'TRUE', 'inline', 'calc', 'A <b> é'], [1, 2]])
  })

  it('reads back what the app writes', () => {
    const bytes = buildXlsx([{ name: 'Function List', rows: SAMPLE_SHEET.map(r => ({ cells: r.map(v => ({ v })) })) }])
    const [sheet] = readWorkbook(bytes)
    expect(sheet.rows.map(r => Array.from(r, v => v ?? ''))).toEqual(SAMPLE_SHEET.map(r => r.map(v => v)).map(r => {
      const out = [...r]
      while (out.length && out[out.length - 1] === '') out.pop()
      return out
    }))
  })

  it('says when a file is not a workbook', () => {
    expect(() => readWorkbook(strToU8('name,code\nA,B'))).toThrow(WorkbookError)
    expect(() => readWorkbook(zipSync({ 'word/document.xml': strToU8('<w/>') }))).toThrow('This file is not an Excel workbook (.xlsx).')
  })
})
