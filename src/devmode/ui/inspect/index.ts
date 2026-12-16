import { InspectPanel } from './InspectPanel'
import { CodeTab } from './CodeTab'
import { InspectTab } from './InspectTab'
import { registerInspectTab } from './tabs'
import { registerPanel } from '../panels'

registerInspectTab({ id: 'inspect', label: 'Inspect', order: 10, component: InspectTab })
registerInspectTab({ id: 'code', label: 'Code', order: 20, component: CodeTab })

registerPanel({ id: 'inspect', title: 'Inspect', side: 'right', mode: 'dev', order: 10, component: InspectPanel })

export { registerInspectTab } from './tabs'
export type { InspectTabDef, InspectTabProps } from './tabs'
