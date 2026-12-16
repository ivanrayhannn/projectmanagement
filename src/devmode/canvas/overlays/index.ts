import { CompareOverlay } from '../../handoff/CompareOverlay'
import { ReadyOverlay } from '../../handoff/ReadyOverlay'
import { registerOverlay } from '../registry'
import { AutoLayoutOverlay, HoverOverlay, MeasureOverlay } from './InspectOverlays'
import { SelectionOverlay } from './SelectionOverlay'
import { TextEditor } from './TextEditor'

// Built-in overlays. Slots 30-60 hold the Dev Mode inspection layers.
registerOverlay({ id: 'hover', layer: 'svg', order: 10, component: HoverOverlay })
registerOverlay({ id: 'selection', layer: 'svg', order: 20, component: SelectionOverlay })
registerOverlay({ id: 'autolayout-spacing', layer: 'svg', order: 30, component: AutoLayoutOverlay, when: (s) => s.devMode })
registerOverlay({ id: 'measure', layer: 'svg', order: 50, component: MeasureOverlay, when: (s) => s.devMode })
// Handoff labels sit below hover/selection so selection outlines stay on top.
registerOverlay({ id: 'handoff-ready', layer: 'svg', order: 5, component: ReadyOverlay })
// Compare highlights (changes since the Ready snapshot) sit between the labels and hover/selection.
registerOverlay({ id: 'handoff-compare', layer: 'svg', order: 7, component: CompareOverlay, when: (s) => s.compareFrameId != null })
registerOverlay({ id: 'text-editor', layer: 'html', order: 100, component: TextEditor, when: (s) => !s.devMode })
