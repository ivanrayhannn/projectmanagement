import { AnnotationsPanel } from '../annotations/AnnotationsPanel'
import { installChangeDetector } from '../handoff/compare'
import { ReadyFramesPanel } from '../handoff/ReadyFramesPanel'
import { LayersTree, PagesList } from './LayersPanel'
import { registerPanel } from './panels'
import { PropertiesPanel } from './PropertiesPanel'
import './inspect'

// "Ada perubahan" badges: diff each marked frame against its snapshot (memoised).
installChangeDetector()

registerPanel({ id: 'pages', title: 'Pages', side: 'left', mode: 'design', order: 10, component: PagesList })
registerPanel({ id: 'layers', title: 'Layers', side: 'left', mode: 'design', order: 20, component: LayersTree })
// Dev Mode lists only frames handed off with "Ready for dev", grouped per page (pages + full tree behind a toggle).
registerPanel({ id: 'ready', title: 'Ready for dev', side: 'left', mode: 'dev', order: 20, component: ReadyFramesPanel })
// Annotations: same list in both modes, below Layers (design) and below the Ready list (Dev Mode).
registerPanel({ id: 'annotations', title: 'Anotasi', side: 'left', mode: 'both', order: 30, component: AnnotationsPanel })
// Design mode only; Dev Mode shows the Inspect panel (ui/inspect) in this slot.
registerPanel({ id: 'properties', title: 'Properti', side: 'right', mode: 'design', order: 10, component: PropertiesPanel })
