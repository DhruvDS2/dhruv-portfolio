// Mutable per-globe state shared by the React shell (Globe.tsx), the scene's useFrame, the camera
// controls (controls.ts) and the imperative handle. Never React state: nothing here re-renders.
import { DEFAULT_VIEW, FRAME } from "./constants"
import type { Journey } from "./journey"
import type { GlobeFraming, GlobeView } from "./types"

export interface GlobeStore {
  view: Required<GlobeView>
  framing: Required<GlobeFraming>
  activeStop: number
  /** What the ribbon shows as "lit up to" (uActive). Equals activeStop, except while a stop
   *  flight sweeps it from the old stop to the new one. −1 = follow activeStop. */
  sweep: number
  drawProgress: number
  reducedMotion: boolean
  visible: boolean
  onScreen: boolean
  stopCount: number
  sx: Float32Array      // stop centres, CSS px from the canvas top-left (written each frame)
  sy: Float32Array
  dotAlpha: Float32Array
  hover: number
  canvas: HTMLCanvasElement | null
  /** Canvas size and the sphere's radius at zoom 1, CSS px (written each frame). */
  width: number
  height: number
  baseRadiusPx: number
  /** Stops (degrees) and the resolved legs, for flights and the intro's camera follow. */
  stopLat: Float32Array
  stopLon: Float32Array
  journey: Journey | null
  nowIndex: number
  /** The cursor shown when no stop is hovered ("grab" while the globe can be dragged). */
  idleCursor: string
  /** A drag or pinch is in progress (the hover cursor leaves "grabbing" alone). */
  dragging: boolean
  invalidate: () => void
  onStopClick?: (index: number) => void
  onStopHover?: (index: number | null) => void
}

export function createStore(): GlobeStore {
  return {
    view: { ...DEFAULT_VIEW },
    framing: { radius: FRAME.radiusFrac, offsetY: 0 },
    activeStop: -1,
    sweep: -1,
    drawProgress: 1e9,
    reducedMotion: false,
    visible: true,
    onScreen: true,
    stopCount: 0,
    sx: new Float32Array(0),
    sy: new Float32Array(0),
    dotAlpha: new Float32Array(0),
    hover: -1,
    canvas: null,
    width: 0,
    height: 0,
    baseRadiusPx: 0,
    stopLat: new Float32Array(0),
    stopLon: new Float32Array(0),
    journey: null,
    nowIndex: -1,
    idleCursor: "",
    dragging: false,
    invalidate: () => {},
  }
}
