// Look of the station layer. Every DURATION and EASE comes from TRANSITION (@dhruv/city,
// frozen). The values below are not timing: they are the spec's colours and sizes, plus the
// fractions of a phase over which secondary parts move (each derived from TRANSITION.fold).
// Light/dark (lane C5): the panel and its rule are CSS variables (the --sg-* tokens in
// ../styles.css, with the dark values as fallbacks), so the reveal flips with <html data-theme>.
// The tint is the teal slab in both themes (the layer starts as the zone's label slab, which is
// teal by day too); the big name takes the page ink (--sg-ink), so it stays legible as the tint
// thins out over the light map (lane P3).
import { COLORS, TRANSITION } from "@dhruv/city/constants"
import type { ScreenRect } from "./types"

export const STATION_STYLE = {
  /** Teal slab colour (DESIGN.md --slab): the layer starts as the label slab itself. */
  tint: COLORS.slab,
  /** DIVE: tint 95% → 25%. FOLD: → 0, the band ends as a transparent window onto the canvas. */
  tintFrom: 0.95,
  tintTo: 0.25,
  /** DIVE: clip corner rounding 4px → 0. */
  radiusFrom: 4,
  radiusTo: 0,
  /** At the slab, the section name fits inside 80% of the slab's width and 62% of its height. */
  labelFit: [0.8, 0.62] as const,
  /** FOLD progress over which the big section name fades out (the sign's h1 takes over). */
  labelFade: [0.4, 0.9] as const,
  /** FOLD progress over which the band's own content (back pill) fades in. */
  windowFade: [0.6, 1] as const,
  /** Rows start when FOLD is this far through and each row takes the rest of FOLD:
   *  start = fold × 0.5, row duration = fold × 0.5 (0.4 s), TRANSITION.stagger apart. */
  rowsAt: 0.5,
  /** At most this many rows stagger; later rows in view start with the last slot (keeps the tail short). */
  maxStaggerRows: 8,
  /** The panel's top rule (spec: 3px white; dark ink by day) and fill (DESIGN.md --bg). */
  ruleWidthPx: 3,
  rule: "var(--sg-panel-rule, #FFFFFF)",
  panel: `var(--sg-bg, ${COLORS.bg})`,
  /** The big section name. The page ink, not a fixed light: by day the tint falls to 25% over the
   *  light map, where the night ink measured 1.3:1; --sg-ink stays ≥ 3.2:1 (large text) over the
   *  whole dive in both themes (lane P3, docs/gates/a11y-1122.md §4). */
  ink: `var(--sg-ink, ${COLORS.ink})`,
} as const

/** Band height in vh: 38, or 30 under TRANSITION.phoneBreakpointPx. */
export function bandVh(viewportWidth: number): number {
  return viewportWidth < TRANSITION.phoneBreakpointPx ? TRANSITION.bandVhPhone : TRANSITION.bandVh
}

/** The header band in viewport px (scroll top 0): what frameBand and setRenderRegion receive. */
export function bandRect(viewportWidth: number, viewportHeight: number, heightPx?: number): ScreenRect {
  const height = heightPx ?? Math.round((viewportHeight * bandVh(viewportWidth)) / 100)
  return { x: 0, y: 0, width: viewportWidth, height }
}

/** Fallback dive origin: a 20px rounded rect at the viewport centre (the phone's tapped-station size). */
export function centreRect(viewportWidth: number, viewportHeight: number): ScreenRect {
  const s = TRANSITION.phoneDiveRadiusPx
  return { x: viewportWidth / 2 - s / 2, y: viewportHeight / 2 - s / 2, width: s, height: s }
}
