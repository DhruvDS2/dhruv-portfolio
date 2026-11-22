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

/** Camera + interaction (G3). Pass `controls` (true or these options) to turn them on. */
export interface GlobeControlsOptions {
  drag?: boolean              // drag to rotate, with inertia (default true)
  zoom?: boolean              // pinch, or ctrl/⌘+wheel; a plain wheel always scrolls the page (default true)
  autoRotate?: number | false // idle spin in °/s (default 2); stops for good on the first interaction
  zoomRange?: [number, number] // default [1, 4.5]: the whole globe … about a city region
  stopZoom?: number           // zoom of a stop flight (default 1.8)
  /** Where a focused stop lands, as fractions of the canvas (default: the disc's centre). */
  anchor?: { x: number; y: number }
  /** View presets for flyToPreset: "crop" (VIEW_PRESETS), "whole" (VIEW_PRESETS_WHOLE), or your
   *  own. Default: "crop" when framing.offsetY > 0.05, else "whole". */
  presets?: "crop" | "whole" | Record<string, GlobeView>
}

export interface GlobeFlightOptions {
  duration?: number           // seconds (default 1.1); 0, or reduced motion, = an instant cut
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
  /** Fly the view centre to `view` (ease [.76,0,.24,1]). Resolves when it lands or is
   *  interrupted (a drag, a newer flight). Counts as an interaction (stops the idle spin). */
  flyTo(view: GlobeView, options?: GlobeFlightOptions): Promise<void>
  /** Fly to a named preset ("world", "usa", …); unknown names resolve at once. */
  flyToPreset(name: string, options?: GlobeFlightOptions): Promise<void>
  /** Make stop `index` active and fly so it lands on the anchor: the lit part of the line sweeps
   *  to it during the flight and the legs after it dim to 30%. */
  focusStop(index: number, options?: GlobeFlightOptions & { zoom?: number }): Promise<void>
  /** (Re)play the first-view intro: the line draws leg by leg with a camera follow, then settles
   *  on "now". Under reduced motion it only sets the end state. */
  playIntro(): void
  stopAutoRotate(): void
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
  /** Camera + interaction (G3): drag/inertia, pinch + ctrl/⌘+wheel zoom, idle spin, flights.
   *  Default off (a static globe, as in G2). */
  controls?: boolean | GlobeControlsOptions
  /** Play the intro once, the first time the canvas is ≥ 35% in view (needs `controls`). */
  intro?: boolean
  /** The first user drag or zoom on the canvas (not flights started through the handle). */
  onInteract?: () => void
  ref?: Ref<GlobeHandle>
}
