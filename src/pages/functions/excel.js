// Function List Excel downloads. The workbook code loads on first use, outside the main bundle.
import { getDb, toast } from '../../store/db.js'
import { TODAY } from '../../lib/dates.js'

const load = () => Promise.all([import('../../lib/functionWorkbook.js'), import('../../lib/xlsx/write.js')])

/** The project's Function List as .xlsx, in the import layout so it can be edited and uploaded again. */
export async function downloadFunctionExport(project) {
  const [{ buildFunctionExport }, { downloadBytes }] = await load()
  const { modules, functions } = getDb()
  downloadBytes(`${project.code}-function-list-${TODAY}.xlsx`, buildFunctionExport({ project, modules, functions, today: TODAY }))
  toast(`${project.code} Function List exported`, 'info')
}

/** Blank import template with example rows, dropdowns and an Instructions sheet. */
export async function downloadFunctionTemplate() {
  const [{ buildFunctionTemplate }, { downloadBytes }] = await load()
  downloadBytes('DXHub-function-list-template.xlsx', buildFunctionTemplate())
  toast('Function List template downloaded', 'info')
}
