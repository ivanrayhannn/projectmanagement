import { InspectPanel } from './InspectPanel'
import { CodeTab } from './CodeTab'
import { ExportPanel, ExportTab } from './ExportTab'
import { InspectTab } from './InspectTab'
import { registerInspectTab } from './tabs'
import { registerPanel } from '../panels'

registerInspectTab({ id: 'inspect', label: 'Inspect', order: 10, component: InspectTab })
registerInspectTab({ id: 'code', label: 'Code', order: 20, component: CodeTab })
registerInspectTab({ id: 'export', label: 'Export', order: 30, component: ExportTab })

registerPanel({ id: 'inspect', title: 'Inspect', side: 'right', mode: 'dev', order: 10, component: InspectPanel })
// Design mode gets the same export section under Properti (export is read-only).
registerPanel({ id: 'export', title: 'Export', side: 'right', mode: 'design', order: 20, component: ExportPanel })

export { registerInspectTab } from './tabs'
export type { InspectTabDef, InspectTabProps } from './tabs'
