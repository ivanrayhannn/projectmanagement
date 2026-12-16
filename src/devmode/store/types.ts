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

export type DevModeState = DocumentSlice & SelectionSlice & ViewportSlice & DevModeSlice & EditsSlice & InspectSlice

export interface SliceContext {
  set: SetState<DevModeState>
  get: GetState<DevModeState>
  storage: KVStorage
}

export type Slice<T> = (ctx: SliceContext) => T
