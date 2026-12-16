import { registerOverlay } from '../registry'
import { HoverOverlay, SelectionOverlay } from './SelectionOverlay'
import { TextEditor } from './TextEditor'

// Built-in overlays. Order leaves room: T-2 measurement/spacing overlays can use 30-60.
registerOverlay({ id: 'hover', layer: 'svg', order: 10, component: HoverOverlay })
registerOverlay({ id: 'selection', layer: 'svg', order: 20, component: SelectionOverlay })
registerOverlay({ id: 'text-editor', layer: 'html', order: 100, component: TextEditor, when: (s) => !s.devMode })
