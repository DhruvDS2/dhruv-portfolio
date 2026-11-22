import type { CSSProperties } from "react"

/** Where the globe looks: the (lat, lon) at the centre of the disc, and a zoom factor
 *  (1 = the whole sphere at FRAME.radiusFrac of the container's shorter side). */
export interface GlobeView {
  lon: number
  lat: number
  zoom?: number
}

// G2 props. G3–G5 add cities, autoplay, focusAfter and presets (ARCHITECTURE.md §4).
export interface GlobeProps {
  landmask: string          // URL of landmask.json, e.g. "/data/landmask.json"
  view?: GlobeView          // default DEFAULT_VIEW (the mock's opening view over India)
  ocean?: boolean           // sphere disc + 1px rim (one extra draw call); default true
  className?: string
  style?: CSSProperties
  ariaLabel?: string        // copy comes from the app; without it the canvas is aria-hidden
}
