// Station dive page layer (docs/TRANSITIONS-RUN.md §A, docs/TRANSITIONS.md). Lane S2.
// The frozen contract types (TransitionPhase, ScreenRect, CityApi, SectionId) live in
// @dhruv/city; this file only adds what the page layer needs on top of them.
import type { CityApi, ScreenRect, SectionId, TransitionPhase } from "@dhruv/city"
import type { gsap } from "gsap"

export type { ScreenRect, SectionId, TransitionPhase }

/** The gsap instance. Passed in (not imported here) so pages that never animate never load gsap:
 *  `import { gsap } from "gsap"`, or `(await import("gsap")).gsap` on the first navigation intent. */
export type Gsap = typeof gsap

/** Where the station layer rests between phases. */
export type StationState = "map" | "dived" | "folded"

/** The camera pose along the station dive, both already eased by the timeline (0..1). */
export interface DivePose {
  /** 0 = map view, 1 = dollied TRANSITION.diveZoom× into the station, pitch at TRANSITION.divePitch. */
  dive: number
  /** 0 = station centred in the viewport, 1 = station centred in the header band. */
  band: number
}

/**
 * What the timeline drives on the r3f side. The three CityApi methods are the frozen
 * contract; `setDivePose` is how ONE timeline moves the camera: the timeline owns time and
 * easing, the camera only maps a pose to a camera transform (ref + invalidate, no tween of
 * its own). See docs/handoffs/s2-to-i.md.
 */
export interface StationCamera extends Pick<CityApi, "getLabelRect" | "frameBand" | "setRenderRegion"> {
  /** Called on every frame of DIVE / FOLD / UNFOLD / UNDIVE. Synchronous; must call invalidate(). */
  setDivePose(id: SectionId, pose: Readonly<DivePose>): void
}

/** The fixed overlay that grows from the label slab (StationOverlay renders it). */
export interface StationOverlayElements {
  /** position: fixed, full viewport, aria-hidden, pointer-events: none. Hidden at rest. */
  overlay: HTMLElement
  /** scaleY wrapper (transform-origin top): 1 → band height / viewport height during FOLD. */
  band: HTMLElement
  /** clip-path: inset(...) from the slab rect to the viewport during DIVE. */
  clip: HTMLElement
  /** Teal fill: opacity 0.95 → 0.25 (DIVE) → 0 (FOLD). */
  tint: HTMLElement
  /** Counter-scaled content box: scaleY(1 / band scale), transform-origin centre. */
  counter: HTMLElement
  /** The section name: slab-sized → big and centred (DIVE), fades out (FOLD). */
  label: HTMLElement
}

/** The in-flow page (StationPanel renders it); server-rendered in its folded end state. */
export interface StationPanelElements {
  /** Wrapper of window + panel: the reduced-motion crossfade target. */
  page: HTMLElement
  /** The in-flow band region (transparent window onto the canvas); its content fades in at the end of FOLD. */
  window: HTMLElement
  /** The solid panel with the 3px white top rule; translateY tracks the band's bottom edge. */
  panel: HTMLElement
}

/** Everything one station timeline touches. Panel parts are optional: a page that mounts late still folds. */
export type StationLayerElements = StationOverlayElements & Partial<StationPanelElements>

export type PhaseEdge = "start" | "end"

export interface BuildStationOptions {
  /** The gsap instance (see Gsap). */
  gsap: Gsap
  /**
   * One phase or a sequence played in order, e.g. ENTER = ["dive", "fold"],
   * BACK = ["unfold", "undive"], PAGE_TO_PAGE = ["unfold", "ride", "dive", "fold"].
   */
  phase: TransitionPhase | readonly TransitionPhase[]
  /** The station entered by DIVE / FOLD (and left by UNFOLD / UNDIVE unless `fromId` is set). */
  id: SectionId
  /** Page → page: the station UNFOLD (and UNDIVE) leave. Defaults to `id`. */
  fromId?: SectionId
  /**
   * The zone label slab on screen in the MAP pose: where DIVE grows from and UNDIVE shrinks
   * back to. A function is called when that phase first renders (after the ride, for page →
   * page). null / missing → camera.getLabelRect(id) → a 20px rect at the viewport centre.
   */
  fromRect?: ScreenRect | null | (() => ScreenRect | null)
  /**
   * Corner radius of the clip at the slab end of DIVE / UNDIVE, px (default STATION_STYLE.radiusFrom,
   * 4px). Phones grow the dive from the tapped station as a TRANSITION.phoneDiveRadiusPx (20px)
   * rounded rect (S5; t4-to-i #3a). It always eases to STATION_STYLE.radiusTo (0) at full viewport.
   */
  fromRadiusPx?: number
  camera: StationCamera
  /** The layer's elements, or a resolver called on each phase's renders until it returns them. */
  layer: StationLayerElements | (() => StationLayerElements | null)
  /**
   * Rows that stagger in during FOLD ([data-station-row]); an array, or a resolver retried until
   * non-empty. Each FOLD / UNFOLD resolves (and caches) its own list, so page → page staggers the new
   * page's rows, not the ones UNFOLD hid (t4-to-i #3b).
   */
  rows?: ArrayLike<HTMLElement> | (() => ArrayLike<HTMLElement>)
  /** Text for the big section name, written when DIVE first renders. Omit to keep the current text. */
  label?: string
  /** prefers-reduced-motion: the whole sequence becomes a TRANSITION.reducedMotionFade crossfade. */
  reducedMotion?: boolean
  /** Deep link: apply the end state now, no animation (callbacks still fire, at time 0). */
  deepLink?: boolean
  /** Page → page: the ride animation, added at the "ride" label. Default: an instant cut (decision #10). */
  ride?: gsap.core.Animation | null
  /** Phase boundaries. The page shell updates the URL on ("fold", "start") and focuses the h1 on ("fold", "end"). */
  onPhase?: (phase: TransitionPhase, edge: PhaseEdge) => void
  /** Build paused (to nest into a master timeline or to scrub). Default false: plays on the next tick. */
  paused?: boolean
}
