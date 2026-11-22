// @dhruv/globe constants: the whole look in one place (docs/GLOBE.md "Measured spec").
// Lane G owns this file (it is not the city's frozen constants.ts).

// Colors are sRGB hex, written to the framebuffer as-is (hexToRgb in materials.ts).
// Grayscale except the journey (a route color) and "now" (the 1 2 3 red), DESIGN.md §2.
export const GLOBE_COLORS = {
  bg: "#050607",        // --bg: page and scene background, also the ribbon casing + dot fill
  land: "#3A3F47",      // land points (--block-top)
  landNear: "#5A616B",  // land points near a stop, and the cursor brighten target
  rim: "#2A2F36",       // 1px silhouette line
  accent: "#F6BC26",    // the journey line: About's section accent, GTFS hex (decision 29; same as
                        // the About page's TheLine)
  now: "#D82233",       // "now" ring + pulse: GTFS 1 2 3 red (decision 29)
  stopRing: "#FFFFFF",  // station dot ring
  label: "#EDEDED",     // --ink: active stop name
  label2: "#7C828C",    // --ink-2: numbers, neighbour names
} as const

/** Land points (one THREE.Points). Sizes are CSS px, rounded to whole device px. */
export const POINTS = {
  // Facing size = pitchFill × the lattice's on-screen pitch, clamped to [sizeMinCss, sizeCss]:
  // 2 px on desktop (pitch 3.6 px), 1 px on phones (25k lattice, pitch 2 px; at 1.5 px the dots
  // merge into moiré), back to 2 px when zoomed in. The limb is limbScale of that.
  sizeCss: 2,
  sizeMinCss: 1,
  pitchFill: 0.55,
  limbScale: 0.75,
  limbAlpha: 0.45,      // opacity at the silhouette …
  limbFadeFacing: 0.5,  // … reaching 1 at this facing (cos of the angle to the view axis ≈ 30° in)
  nearInnerDeg: 2,      // fully #5A616B within this angle of a stop …
  nearOuterDeg: 5,      // … back to #3A3F47 at this angle
} as const

/** Cursor lift (the Heidelberg feel, kept subtle). Off under reduced motion. */
export const CURSOR = {
  radiusDeg: 8,         // points within this angle react (smooth falloff to 0 at the edge)
  lift: 0.02,           // fraction of the radius, at the centre
  brighten: 0.45,       // mix toward GLOBE_COLORS.landNear, at the centre
  easeMs: 600,          // a trail sample fades out over this
  samples: 12,          // slot 0 = the cursor now; 1..11 = the trail
  sampleMs: 50,         // the spot the cursor leaves is kept every this many ms …
  sampleDeg: 2,         // … or whenever it moves on by more than this
} as const

/** Silhouette line. Ocean fill is 0: the ocean stays empty. */
export const RIM = { widthCss: 1 } as const

/** Journey ribbon: screen-space, constant width (the city's subway-ribbon technique). */
export const RIBBON = {
  coreCss: 2,           // accent core
  casingCss: 1,         // GLOBE_COLORS.bg each side, so the line reads over the land points
  dimAlpha: 0.3,        // legs after the active stop
} as const

/** Station dots (one instanced mesh with the "now" rings). CSS px. */
export const STOPS = {
  radius: 5,
  activeRadius: 6.5,
  ring: 2,              // white ring width
  nowRing: 9,           // static red ring radius (centre of its 2px stroke)
  nowRingWidth: 2,
  hitPx: 12,            // click/hover radius
  pulse: {              // hard-edged ring that only grows; fades at the end of each loop
    periodS: 2,
    fromPx: 9,
    toPx: 20,
    widthPx: 2,
    peakAlpha: 0.9,
  },
} as const

/** Labels: troika SDF text, self-hosted font (apps/web/public/fonts/README.md). */
export const LABELS = {
  fontUrl: "/fonts/JetBrainsMono-Medium.ttf",
  fontPx: 11,
  advanceEm: 0.6,       // JetBrains Mono: every glyph advances 0.6 em
  capEm: 0.73,
  descentEm: 0.3,
  offsetPx: 6,          // gap between the dot's edge and the label
  gapPx: 6,             // gap between the number and the name
  padPx: 3,             // collision padding
  outlinePx: 2,         // hard knockout in GLOBE_COLORS.bg (no blur) so text stays legible over the
                        // line and the land, like the ribbon's casing. Not a halo.
  fadeS: 0.15,
  facingIn: 0.12,       // a label appears once its stop faces the camera this much …
  facingOut: 0.02,      // … and stays until it drops below this (Cloudflare's hysteresis)
} as const

/** Draw order (all layers skip the depth buffer; occlusion is analytic). */
export const ORDER = { rim: 0, land: 1, ribbon: 2, stops: 3, labels: 4 } as const

/** Screen framing: the sphere's radius as a fraction of the container's shorter side. */
export const FRAME = { radiusFrac: 0.42 } as const

/** Below this canvas width (CSS px) "auto" quality uses the 25k-point mobile lattice. */
export const QUALITY = { mobileMaxCssPx: 640 } as const

/** Default view: over the North Atlantic, where all ten stops and nine legs are in view. */
export const DEFAULT_VIEW = { lat: 38, lon: -30, zoom: 1 } as const

/**
 * View presets (the World / USA chips), as view centres. Two sets, because the framing changes
 * what is in frame (searched over all stops + leg samples, docs/GLOBE.md "G3"):
 * - VIEW_PRESETS: the Dub-style crop (desktop: radius 0.62, offsetY 0.3; the lower third of the
 *   disc is cut by the section and the chapter card sits top-right). World looks down from 58°N
 *   so India and California are both on the front and above the crop; USA is tilted (centre
 *   14°N, so the six US stops sit high on the disc with the curve of the Earth under them).
 * - VIEW_PRESETS_WHOLE: the whole disc (phones: radius 0.44, no crop).
 */
export const VIEW_PRESETS = {
  world: { lat: 58, lon: -12, zoom: 1 },
  usa: { lat: 14, lon: -91, zoom: 2.2 },
  india: { lat: 19, lon: 76, zoom: 2.4 },
} as const

export const VIEW_PRESETS_WHOLE = {
  world: { lat: 60, lon: -10, zoom: 1 },
  usa: { lat: 22.5, lon: -100.5, zoom: 2.6 },
  india: { lat: 19, lon: 76, zoom: 2.4 },
} as const

/** Camera + interaction (G3, GLOBE-RUN.md INTERACTION; measured references in docs/GLOBE.md). */
export const CONTROLS = {
  flightS: 1.1,                       // stop + preset flights
  ease: [0.76, 0, 0.24, 1] as const,  // cubic-bezier
  flightDip: 0.35,                    // long flights zoom out by up to this (× sin π·e) …
  flightDipFromDeg: 30,               // … starting at this many degrees of travel,
  flightDipFullDeg: 150,              // … fully at this many
  introLegS: 0.25,                    // the first view draws the line leg by leg
  introFollowTauS: 0.35,              // camera follow of the line's head (exponential smoothing)
  introFollowLat: [-30, 55] as const, // the follow never tilts further than this (legs cross the Arctic)
  introVisible: 0.35,                 // the intro starts once this much of the canvas is in view
  autoRotateDegS: 2,                  // idle spin (view longitude decreases, like the Earth's turn)
  autoRotateDelayS: 1.5,              // after the intro settles; stops for good on the first interaction
  zoomMin: 1,                         // the whole globe …
  zoomMax: 4.5,                       // … to about a city region (desktop: 1° ≈ 25 px)
  stopZoom: 1.8,                      // zoom of a stop flight
  latMin: -75,
  latMax: 80,
  zoomTauS: 0.08,                     // ctrl/⌘+wheel zoom eases toward its target
  wheelK: 0.01,                       // zoom × e^(−k·deltaY), deltaY clamped to ±60 px per event
  // Drag: the surface follows the pointer (1 px = 1/R rad at the centre). Inertia: Seasats decays
  // ×0.9 per 60 fps frame, i.e. τ = 0.16 s; it starts only if the pointer was still moving.
  inertiaTauS: 0.16,
  inertiaMinDegS: 1.5,
  inertiaSampleMs: 100,               // release velocity from the last 100 ms of samples …
  inertiaStaleMs: 80,                 // … and none if the pointer rested longer than this
  slopMousePx: 3,                     // a mouse drag starts after 3 px …
  slopTouchPx: 8,                     // … a touch decides after 8 px:
  horizontalBias: 1.2,                // rotate only if |dx| > 1.2·|dy|, else the page scrolls
} as const
