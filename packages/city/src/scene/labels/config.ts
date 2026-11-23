// Landmark labels and markers (v1 part 5, CITY-BUILD.md B4): the look in one place.
// Colours come from COLORS (constants.ts) except the pulse, which is the 1 2 3 route red
// (DESIGN.md: MTA route colours; it is also the Interests accent). Light theme (C5): the
// `…Day` companions from THEME_SCENE (theme.ts).
import { COLORS, INTRO } from "../../constants"
import { THEME_SCENE } from "../../theme"

/**
 * Map labels, in collision priority order (first wins an overlap). `text` is the short map
 * name Dhruv gave for each landmark; position and height come from LANDMARKS (data/
 * landmarks.ts) by id. Tiers follow his brief and override LANDMARKS' tier for labels:
 * 270 Park is tier 2 here (it is tier 1 in LANDMARKS). A LANDMARKS entry missing from this
 * list is labelled with its full name at its own tier, after everything listed here.
 */
export const LANDMARK_LABELS: readonly { id: string; text: string; tier: 1 | 2 }[] = [
  { id: "tsq", text: "Times Square", tier: 1 }, // also the "you are here" pulse
  { id: "owtc", text: "One WTC", tier: 1 },
  { id: "esb", text: "Empire State", tier: 1 },
  { id: "chrysler", text: "Chrysler", tier: 1 },
  { id: "vanderbilt", text: "One Vanderbilt", tier: 1 },
  { id: "432park", text: "432 Park", tier: 1 },
  { id: "jpmc", text: "270 Park", tier: 2 },
  { id: "30hy", text: "30 Hudson Yards", tier: 2 },
  { id: "30rock", text: "30 Rock", tier: 2 },
  { id: "flatiron", text: "Flatiron", tier: 2 },
  { id: "woolworth", text: "Woolworth", tier: 2 },
]

/** The landmark whose marker carries the "you are here" pulse. */
export const YOU_ARE_HERE_ID = "tsq"

export const LABEL_STYLE = {
  // Self-hosted JetBrains Mono (apps/web/public/fonts/README.md). troika needs a .ttf/.otf/
  // .woff URL; without one it would fetch a font from a CDN at runtime.
  fontUrl: "/fonts/JetBrainsMono-Medium.ttf",
  fontPx: 11,             // CSS px at every zoom (DESIGN.md §3: map labels ≥ 10px)
  mobileFontPx: 10,       // below FRAMING.mobileBreakpointPx, where the map is small
  advanceEm: 0.6,         // JetBrains Mono: every glyph advances 600/1000 em (width before sync)
  capEm: 0.73,            // cap height (OS/2) …
  descentEm: 0.3,         // … and descender, for the collision box
  color: COLORS.ink,
  colorDay: THEME_SCENE.light.labelInk, // light theme ink (THEME.light.ink); same opacity
  opacity: 0.75,          // "COLORS.ink at reduced opacity"; 0.75 keeps night labels ≥ 4.5:1 over the tallest roofs (p3-to-i #3)
  offsetPx: [6, 4] as const, // label baseline-left, from the marker's centre: right, up
  padPx: 3,               // collision padding around each label box
  showPadPx: 6,           // a hidden label needs this much clearance to come back (no flicker)
  fadeS: 0.18,            // label fade in/out (collision, tier); instant under reduced motion
  tier2Zoom: 1.6,         // tier 2 appears above this camera.userData.zoomFactor
  // Intro (DESIGN.md §5: labels fade in last): after the rise, over INTRO.labelsMs.
  introDelayMs: INTRO.riseMs,
  introMs: INTRO.labelsMs,
  renderOrder: 41,
} as const

export const MARKER_STYLE = {
  color: COLORS.marker,   // teal #4FD1B5
  colorDay: THEME_SCENE.light.marker, // deep teal on the light land (≥ 3:1)
  sizePx: 6,              // square, CSS px, pixel-snapped
  liftPx: 9,              // marker centre above the roof point: its bottom edge 6 px above the tip, clear of a lit beacon (R1: One WTC)
  renderOrder: 40,
  pulse: {
    color: "#D82233",     // 1 2 3 red (GTFS); hard-edged ring, no glow
    periodS: 2,
    fromPx: 4,            // ring radius at the start of each loop …
    toPx: 15,             // … and at the end (eased out), while it fades 0.9 → 0
    widthPx: 1.5,
    peakAlpha: 0.9,
  },
} as const
