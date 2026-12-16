import { InspectPanel } from './InspectPanel'
import { CodePlaceholder, InspectTab } from './InspectTab'
import { registerInspectTab } from './tabs'
import { registerPanel } from '../panels'

registerInspectTab({ id: 'inspect', label: 'Inspect', order: 10, component: InspectTab })
// Placeholder until T-4 registers the real Code tab under the same id.
registerInspectTab({ id: 'code', label: 'Code', order: 20, component: CodePlaceholder })

registerPanel({ id: 'inspect', title: 'Inspect', side: 'right', mode: 'dev', order: 10, component: InspectPanel })

export { registerInspectTab } from './tabs'
export type { InspectTabDef, InspectTabProps } from './tabs'
