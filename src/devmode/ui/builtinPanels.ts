import { LayersTree, PagesList } from './LayersPanel'
import { registerPanel } from './panels'
import { PropertiesPanel } from './PropertiesPanel'

registerPanel({ id: 'pages', title: 'Pages', side: 'left', mode: 'both', order: 10, component: PagesList })
registerPanel({ id: 'layers', title: 'Layers', side: 'left', mode: 'both', order: 20, component: LayersTree })
// Shown in both modes for now; T-3 narrows this to 'design' and adds an Inspect panel for 'dev'.
registerPanel({ id: 'properties', title: 'Properti', side: 'right', mode: 'both', order: 10, component: PropertiesPanel })
