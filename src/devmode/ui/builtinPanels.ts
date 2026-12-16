import { ReadyFramesPanel } from '../handoff/ReadyFramesPanel'
import { LayersTree, PagesList } from './LayersPanel'
import { registerPanel } from './panels'
import { PropertiesPanel } from './PropertiesPanel'
import './inspect'

registerPanel({ id: 'pages', title: 'Pages', side: 'left', mode: 'design', order: 10, component: PagesList })
registerPanel({ id: 'layers', title: 'Layers', side: 'left', mode: 'design', order: 20, component: LayersTree })
// Dev Mode lists only frames handed off with "Ready for dev", grouped per page (pages + full tree behind a toggle).
registerPanel({ id: 'ready', title: 'Ready for dev', side: 'left', mode: 'dev', order: 20, component: ReadyFramesPanel })
// Design mode only; Dev Mode shows the Inspect panel (ui/inspect) in this slot.
registerPanel({ id: 'properties', title: 'Properti', side: 'right', mode: 'design', order: 10, component: PropertiesPanel })
