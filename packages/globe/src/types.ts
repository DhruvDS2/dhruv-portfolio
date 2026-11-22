import type { CSSProperties, Ref } from "react"

/** One city on the line. Same shape as the app's AboutGlobe contract (components/globe). */
export interface GlobeStop {
  id: string            // = the content slug (matches globe.bin's STOP section)
  name: string          // label text, from content
  lat: number
  lon: number
  now?: boolean
}

/** Where the globe looks: the (lat, lon) at the centre of the disc, and a zoom factor
 *  (1 = the whole sphere at framing.radius of the container's shorter side). */
export interface GlobeView {
  lat: number
  lon: number
  zoom?: number
}

/** Where the sphere sits in its container. */
export interface GlobeFraming {
  radius?: number       // sphere radius / container's shorter side at zoom 1 (default 0.42)
  offsetY?: number      // centre offset as a fraction of the container height, + = down
                        // (Dub-style crop by the section bottom: e.g. radius 0.62, offsetY 0.28)
}

/** "auto": the 25k mobile lattice below 640 CSS px wide, else 40k. "low": the 1.25° grid. */
export type GlobeQuality = "auto" | "high" | "mobile" | "low"

/** Imperative handle for per-frame work (G3 camera, G4 intro) without React re-renders. */
export interface GlobeHandle {
  setView(view: Partial<GlobeView>): void
  getView(): Required<GlobeView>
  setFraming(framing: GlobeFraming): void
  /** Legs drawn, 0 … stops.length − 1 (fractional = part of a leg). */
  setDrawProgress(progress: number): void
  setActiveStop(index: number): void
  /** A stop's centre in CSS px from the canvas's top-left, and whether it's on the visible side. */
  getStopScreen(index: number): { x: number; y: number; visible: boolean } | null
  getCanvas(): HTMLCanvasElement | null
  invalidate(): void
}

export interface GlobeProps {
  stops: readonly GlobeStop[]
  data?: string               // globe.bin URL (default "/data/globe.bin")
  fallback?: string           // landmask.json URL: quality "low", or when globe.bin fails
  view?: GlobeView            // default DEFAULT_VIEW
  framing?: GlobeFraming
  activeStop?: number         // index; default the `now` stop (else the last)
  drawProgress?: number       // default stops.length − 1 (fully drawn)
  onStopClick?: (index: number, stop: GlobeStop) => void
  onStopHover?: (index: number | null) => void
  quality?: GlobeQuality      // default "auto"
  reducedMotion?: boolean     // default: prefers-reduced-motion
  accent?: string             // journey color (default GLOBE_COLORS.accent, About #F6BC26)
  className?: string
  style?: CSSProperties
  ariaLabel?: string          // copy comes from the app; without it the canvas is aria-hidden
  ref?: Ref<GlobeHandle>
}
