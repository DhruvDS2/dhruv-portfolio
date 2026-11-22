// Page-shell contract (Lane S3) for the station-dive timeline (S2 page layer, S4 travel) and the
// map canvas (Lane F). Plain constants + browser-only helpers; no React, no "use client".
// packages/* can't import app code, so S2 mirrors these string literals; keep them in sync and
// change them only through docs/handoffs/s3-to-i.md.
//
// DOM (server-rendered end state; deep links show it with no animation):
//   [data-shell="root"]      wrapper, position: relative; z-index: 1 (the canvas sits at z 0)
//   [data-shell="band"]      transparent window onto the fixed canvas: 38vh (30vh < 768px)
//   [data-shell="panel"]     solid #050607 panel with the 3px white top rule; scrolls normally
//   [data-shell="sign"]      the station sign; contains the page's only <h1 id="station-h1">
//   [data-shell="content"]   12-column grid; its direct children are the page's rows
//   [data-shell="footer"]    name + "Back to the map"
// Stagger targets for FOLD (rows in, 70 ms apart): sign, then `[data-shell="content"] > *`, then
// footer. The shell never hides anything by default; the timeline sets its own from-states.
import { TRANSITION } from "@dhruv/city/constants"
import type { ScreenRect } from "@dhruv/city" // type-only: no three.js in the bundle

export const SHELL_SELECTORS = {
  root: '[data-shell="root"]',
  band: '[data-shell="band"]',
  panel: '[data-shell="panel"]',
  sign: '[data-shell="sign"]',
  content: '[data-shell="content"]',
  rows: '[data-shell="content"] > *',
  footer: '[data-shell="footer"]',
} as const

/** id of the page's single <h1> (rendered by the station sign). */
export const STATION_H1_ID = "station-h1"

/**
 * Dispatched on `window` by the transition timeline when FOLD ends (and when a reduced-motion
 * crossfade ends). The shell then moves focus to the h1:
 *   window.dispatchEvent(new Event("station:fold-end"))
 */
export const FOLD_END_EVENT = "station:fold-end"

/**
 * While a station transition runs, the timeline sets this attribute on <html> to the current
 * TransitionPhase ("ride" | "dive" | "fold" | "unfold" | "undive") and removes it at the end.
 * If it is present when the route changes, the shell waits for FOLD_END_EVENT before moving
 * focus (fallback: FOCUS_FALLBACK_MS); otherwise focus moves on the next frame.
 */
export const PHASE_ATTR = "data-station-phase"

/** Safety net if FOLD_END_EVENT never arrives: dive + fold + 0.5 s. */
export const FOCUS_FALLBACK_MS = Math.round((TRANSITION.dive + TRANSITION.fold + 0.5) * 1000)

/** Band heights from the frozen TRANSITION contract, as CSS lengths. */
export const BAND_HEIGHT = {
  desktop: `${TRANSITION.bandVh}vh`,
  phone: `${TRANSITION.bandVhPhone}vh`,
} as const

// The shell uses Tailwind's `md:` (min-width: 48rem = 768px) for the phone/desktop switch.
// Compile-time guard: if the frozen breakpoint ever changes, this line stops type-checking.
const PHONE_BREAKPOINT_IS_TAILWIND_MD: 768 = TRANSITION.phoneBreakpointPx
void PHONE_BREAKPOINT_IS_TAILWIND_MD

/** Moves focus to the station h1 without scrolling. Returns false if there is no h1. */
export function focusStationHeading(): boolean {
  if (typeof document === "undefined") return false
  const h1 = document.getElementById(STATION_H1_ID)
  if (!h1) return false
  h1.focus({ preventScroll: true })
  return true
}

/** The band's on-screen rect (CSS px, viewport space) for CityApi.frameBand / setRenderRegion. */
export function getBandRect(): ScreenRect | null {
  if (typeof document === "undefined") return null
  const el = document.querySelector(SHELL_SELECTORS.band)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.top, width: r.width, height: r.height }
}
