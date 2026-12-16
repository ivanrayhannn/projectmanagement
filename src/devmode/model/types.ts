// Types for the FigCraft document format (document.json inside a .figcraft zip).
// They describe the file as it is stored; Dev Mode never rewrites these shapes.
// Data owned by Dev Mode (edits, annotations, snapshots...) lives in separate structures.

export type NodeId = number
export type Matrix = [number, number, number, number, number, number] // a b c d tx ty

export interface RGBA { r: number; g: number; b: number; a: number }

export type BlendMode = string

export interface ColorStop { position: number; color: RGBA }

export interface SolidPaint {
  type: 'solid'
  color: RGBA
  opacity?: number
  visible?: boolean
  blend?: BlendMode
}

// Gradients are not used by the sample file; the shape below is tolerant on purpose.
export interface GradientPaint {
  type: 'gradientLinear' | 'gradientRadial' | 'gradientAngular' | 'gradientDiamond' | 'linear' | 'radial'
  stops?: ColorStop[]
  gradient_stops?: ColorStop[]
  transform?: Matrix
  handles?: { x: number; y: number }[]
  opacity?: number
  visible?: boolean
  blend?: BlendMode
}

export interface UnknownPaint { type: string; opacity?: number; visible?: boolean; [k: string]: unknown }

export type Paint = SolidPaint | GradientPaint | UnknownPaint

export interface StrokeProps {
  weight: number
  align: 'inside' | 'center' | 'outside'
  sides?: { top: number; right: number; bottom: number; left: number } | null
  cap_start?: string
  cap_end?: string
  join?: string
  miter_limit?: number
  dashes?: number[]
}

export interface Corners { radii: [number, number, number, number]; smoothing: number }

export interface Effect {
  type: 'dropShadow' | 'innerShadow' | 'layerBlur' | 'backgroundBlur' | string
  color?: RGBA
  offset?: [number, number]
  radius: number
  spread?: number
  blend?: BlendMode
  show_behind?: boolean
  visible?: boolean
}

export type LineHeight = { unit: 'auto' } | { unit: 'pixels' | 'percent'; value: number }
export interface LetterSpacing { unit: 'pixels' | 'percent'; value: number }

export interface TextStyle {
  font_family: string
  font_style: string
  font_size: number
  line_height: LineHeight
  letter_spacing: LetterSpacing
  decoration: 'none' | 'underline' | 'strikethrough' | string
  case: 'original' | 'upper' | 'lower' | 'title' | string
  fills: Paint[] | null
  link: unknown
}

export interface AutoLayout {
  mode: 'none' | 'horizontal' | 'vertical' | 'grid' | string
  wrap: boolean
  gap: number
  cross_gap?: number
  padding: [number, number, number, number] // top right bottom left
  main_align: string
  cross_align: string
  content_align?: string
  strokes_included?: boolean
  reverse_z?: boolean
  [k: string]: unknown
}

export interface ChildLayout {
  sizing_h: 'fixed' | 'hug' | 'fill' | string
  sizing_v: 'fixed' | 'hug' | 'fill' | string
  absolute?: boolean
  min_w?: number | null
  max_w?: number | null
  min_h?: number | null
  max_h?: number | null
  [k: string]: unknown
}

export interface VectorVertex { x: number; y: number; radius?: number }
export interface VectorSegment { a: number; b: number; ta: [number, number]; tb: [number, number] }
export interface VectorRegion { loops: number[][]; winding: 'nonZero' | 'evenOdd' | string }
export interface VectorNetwork { vertices: VectorVertex[]; segments: VectorSegment[]; regions: VectorRegion[] }

export type NodeType =
  | 'page' | 'frame' | 'group' | 'rectangle' | 'text' | 'ellipse' | 'vector'
  | 'component' | 'componentSet' | 'instance' | 'line' | 'polygon' | 'star' | string

export interface FigNode {
  id: NodeId
  name: string
  type: NodeType
  parent?: NodeId
  children?: NodeId[]
  width: number
  height: number
  transform?: Matrix // relative to the parent; absent means identity
  visible?: boolean
  locked?: boolean
  fills?: Paint[] | null
  strokes?: Paint[] | null
  stroke?: StrokeProps | null
  corners?: Corners | null
  opacity?: number | null
  blend?: BlendMode
  clip?: boolean
  effects?: Effect[] | null
  // text
  characters?: string
  style?: TextStyle
  auto_resize?: 'none' | 'height' | 'widthAndHeight' | string
  align_h?: 'left' | 'center' | 'right' | 'justified' | string
  align_v?: 'top' | 'center' | 'bottom' | string
  // layout
  layout?: AutoLayout | null
  child_layout?: ChildLayout | null
  // ellipse
  start?: number
  sweep?: number
  inner?: number
  // vector
  network?: VectorNetwork
  // components
  component?: NodeId
  props?: Record<string, unknown>
  prop_refs?: Record<string, string> | null
  overrides?: string[] | null
  source?: NodeId | null
  description?: string
  bound?: Record<string, string> | null // property -> VariableID
  // page
  background?: RGBA
  [k: string]: unknown
}

export interface VariableCollection { id: string; name: string; modes: { id: string; name: string }[] }
export interface VariableValue { type: string; value: unknown }
export interface Variable {
  id: string
  name: string
  collection: string
  resolvedType: 'string' | 'float' | 'boolean' | 'color' | string
  values: Record<string, VariableValue> // modeId -> value
  description?: string
}

export interface FigDocument {
  format: string
  version: number
  name: string
  pages: NodeId[]
  nodes: Record<string, FigNode>
  next_id?: number
  styles: unknown[]
  variables: { collections: VariableCollection[]; variables: Variable[] }
  current_page?: NodeId
  comments: unknown[]
  [k: string]: unknown
}

export interface Rect { x: number; y: number; width: number; height: number }

/** Result of reading a .figcraft archive. */
export interface LoadedFile {
  document: FigDocument
  thumbnail?: Uint8Array
  /** Stable key for per-document local data (name + content hash). */
  key: string
  fileName: string
}
