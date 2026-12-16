import { LayersTree, PagesList } from './LayersPanel'
import { registerPanel } from './panels'
import { PropertiesPanel } from './PropertiesPanel'
import './inspect'

registerPanel({ id: 'pages', title: 'Pages', side: 'left', mode: 'both', order: 10, component: PagesList })
registerPanel({ id: 'layers', title: 'Layers', side: 'left', mode: 'both', order: 20, component: LayersTree })
// Design mode only; Dev Mode shows the Inspect panel (ui/inspect) in this slot.
registerPanel({ id: 'properties', title: 'Properti', side: 'right', mode: 'design', order: 10, component: PropertiesPanel })
