import type { Annotation, AnnotationCategory, AnnotationFilter } from '../annotations/model'
import type { HandoffMap } from '../handoff/model'
import type { ColorFormat } from '../inspect/color'
import type { DesignEdits } from '../model/edits'
import type { FigDocument, FigNode, LoadedFile, NodeId, Rect } from '../model/types'
import type { GetState, SetState } from './createStore'
import type { KVStorage } from './storage'

export interface Viewport { x: number; y: number; zoom: number } // screen = page * zoom + (x, y)

export interface DocumentSlice {
  file: LoadedFile | null
  /** Original document as loaded. Never mutated. */
  baseDocument: FigDocument | null
  /** Effective document = baseDocument + edits. Render and inspect from this. */
  document: FigDocument | null
  currentPageId: NodeId | null
  loadError: string | null
  loadFile: (file: LoadedFile) => void
  setLoadError: (msg: string | null) => void
  setPage: (id: NodeId) => void
}

export interface SelectionSlice {
  selection: NodeId[]
  hoverId: NodeId | null
  editingTextId: NodeId | null
  select: (ids: NodeId[] | NodeId | null, opts?: { additive?: boolean }) => void
  setHover: (id: NodeId | null) => void
  startTextEdit: (id: NodeId) => boolean
  stopTextEdit: () => void
}

export interface ViewportSlice {
  viewport: Viewport
  canvasSize: { width: number; height: number }
  setViewport: (v: Partial<Viewport>) => void
  setCanvasSize: (w: number, h: number) => void
  panBy: (dx: number, dy: number) => void
  zoomAt: (factor: number, screenX: number, screenY: number) => void
  zoomToRect: (rect: Rect, padding?: number) => void
  zoomToFit: () => void
}

export interface DevModeSlice {
  devMode: boolean
  setDevMode: (on: boolean) => void
  toggleDevMode: () => void
}

export interface EditsSlice {
  edits: DesignEdits
  undoStack: DesignEdits[]
  redoStack: DesignEdits[]
  /** True while a pointer gesture (drag/resize) is running; its steps form one undo entry. */
  gestureActive: boolean
  canEdit: () => boolean
  /** Returns false (and changes nothing) when editing is not allowed, e.g. in Dev Mode. */
  updateNode: (id: NodeId, patch: Partial<FigNode>) => boolean
  deleteNodes: (ids: NodeId[]) => boolean
  beginGesture: () => boolean
  endGesture: () => void
  undo: () => boolean
  redo: () => boolean
  resetEdits: () => boolean
}

export interface InspectSlice {
  /** Colour notation used everywhere in the Inspect panel. Persisted. */
  colorFormat: ColorFormat
  /** Active tab of the Inspect panel ('inspect', 'code', ...). Persisted. */
  inspectTab: string
  /** Generator id used by the Code tab ('css', 'tailwind', 'react', 'swiftui', 'compose'). Persisted. */
  codeGenerator: string
  setColorFormat: (format: ColorFormat) => void
  setInspectTab: (id: string) => void
  setCodeGenerator: (id: string) => void
}

export interface HandoffSlice {
  /** "Ready for dev" entries keyed by frame id (string). Persisted per document, outside document.json. */
  handoff: HandoffMap
  /** Dev Mode left panel: show the full layer tree instead of only Ready frames. Persisted. */
  handoffShowAllLayers: boolean
  /** Node the canvas should zoom to after a page switch (consumed by the canvas). */
  revealRequest: NodeId | null
  /** True when the node is a top-level frame and marking is allowed (design mode). */
  canMarkReady: (id: NodeId) => boolean
  /** Design mode only. Takes a snapshot of the frame subtree. Re-marking refreshes it. */
  markReadyForDev: (id: NodeId, note?: string) => boolean
  /** Design mode only. Refreshes the snapshot of an already marked frame. */
  remarkReady: (id: NodeId, note?: string) => boolean
  /** Design mode only. */
  unmarkReadyForDev: (id: NodeId) => boolean
  /** Design mode only. Changes the note without touching the snapshot. */
  setHandoffNote: (id: NodeId, note: string) => boolean
  /** Both modes. Keeps the snapshot; re-marking in design mode makes it 'ready' again. */
  markCompleted: (id: NodeId) => boolean
  setHandoffShowAllLayers: (on: boolean) => void
  /** Switch page if needed, select the node and zoom the canvas to it. */
  revealNode: (id: NodeId) => boolean
  consumeRevealRequest: () => boolean
  /** Frame whose changes since its snapshot are shown (Compare). Not persisted. */
  compareFrameId: NodeId | null
  /** Element highlighted inside the Compare view (may be a removed node that only exists in the snapshot). */
  compareFocusId: NodeId | null
  /** Opens Compare for a marked frame and reveals it on the canvas. Both modes. */
  openCompare: (frameId: NodeId) => boolean
  closeCompare: () => void
  setCompareFocus: (id: NodeId | null) => void
}

export type AnnotationPopover = { kind: 'view' | 'edit'; id: string } | { kind: 'new'; nodeId: NodeId }

export interface AnnotationsSlice {
  /** Notes pinned to elements. Persisted per document, outside document.json. Both modes may edit. */
  annotations: Annotation[]
  /** Pins on the canvas. Persisted (global preference). */
  showAnnotations: boolean
  /** Popover open on the canvas: viewing/editing a note, or writing a new one. */
  annotationPopover: AnnotationPopover | null
  annotationHoverId: string | null
  /** Pin highlighted after clicking it in the list. */
  annotationFocusId: string | null
  annotationFilter: AnnotationFilter
  addAnnotation: (nodeId: NodeId, text: string, opts?: { category?: AnnotationCategory; author?: string; offset?: { x: number; y: number } }) => Annotation | null
  updateAnnotation: (id: string, patch: { text?: string; category?: AnnotationCategory; offset?: { x: number; y: number } | null }) => boolean
  removeAnnotation: (id: string) => boolean
  toggleAnnotationResolved: (id: string) => boolean
  setShowAnnotations: (on: boolean) => void
  /** Opens the "new note" popover for a node on the current page (default: the single selected node). */
  startAnnotationDraft: (nodeId?: NodeId) => boolean
  /** Selects the element and opens the note's popover. */
  openAnnotation: (id: string, mode?: 'view' | 'edit') => boolean
  closeAnnotationPopover: () => void
  setAnnotationHover: (id: string | null) => void
  /** Switch page if needed, select and zoom to the element, highlight the pin. */
  revealAnnotation: (id: string) => boolean
  setAnnotationFilter: (f: AnnotationFilter) => void
}

export type DevModeState = DocumentSlice & SelectionSlice & ViewportSlice & DevModeSlice & EditsSlice & InspectSlice & HandoffSlice & AnnotationsSlice

export interface SliceContext {
  set: SetState<DevModeState>
  get: GetState<DevModeState>
  storage: KVStorage
}

export type Slice<T> = (ctx: SliceContext) => T
