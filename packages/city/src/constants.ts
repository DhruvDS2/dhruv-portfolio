// Shared scene constants — CITY-BUILD.md §2.1. FROZEN: changed only by Lane I
// (the integrator). Need a new constant? File docs/handoffs/<lane>-to-I.md.
//
// Reconciled with the working code on 2026-11-21. Where the brief and the code
// disagreed, the working (already-approved) value wins; each difference is noted
// inline with "brief:".
//
// Units: the shared projection uses K = 111320 m per degree, so 1 scene unit = 1 metre.

export const UNITS_PER_METRE = 1

export const COLORS = {
  bg: "#050607",
  planeFill: "#0C0E10", planeFillOpacity: 0.42, // brief: planeL2 "rgba(12,14,16,0.42)"; split for three.js materials
  gridL2: 0.035, gridL1: 0.045,
  boroughFill: 0.045, boroughLine: 0.22, boroughLineL1: 0.12, njLine: 0.08,
  planeEdgeL1: 0.16, planeEdgeL2: 0.18, // plane outlines (preview.html; DESIGN.md --layer-line)
  top: "#3A3F47", topTall: "#4A505A", sideA: "#22262B", sideB: "#1A1D21",
  landmarkTop: "#4A505A", edge: 0.08,
  slab: "#2E6E5E", slabHover: "#3B8F79", marker: "#4FD1B5",
  entrance: "#E8A33D", entranceOpacity: 0.75,
  lineGap: "#141516", // dark gap between bundled subway lanes (dark-subway-map.png)
  ink: "#EDEDED", ink2: "#7C828C",
} as const

export const CAMERA = { pitchDeg: -34, yawDeg: -32, parallaxYawDeg: 14, parallaxPitchDeg: 6, lerp: 0.05 } as const

// Layer gap: Dhruv picked 550 at the Gate 1 layer-gap preview (2026-11-21).
export const LAYERS = { gapDefault: 550, gapMin: 0, gapMax: 800 } as const // brief: gapMax 600 — raised so the 800 "dramatic" option stays reachable

// Vertical exaggeration: the shader draws heightMetres × verticalScale × UNITS_PER_METRE.
// Final default is a Gate 1 question (2 / 4 / 6).
export const VERTICAL = { scaleDefault: 4.0, min: 1, max: 8 } as const

export const ZOOM = { maxOverCore: 6, marginPct: 0.08 } as const // brief: marginPct 0.10; code ships FIT_MARGIN 1.08

// Default "tight core" frame (59th St / Central Park South → FiDi + Downtown Brooklyn).
// These are the values that shipped in 7bc57bf and Dhruv approved.
// brief: { north: 40.7681, south: 40.700, west: -74.020, east: -73.975, bkEast: -73.975, bkSouth: 40.686 }
export const CORE_BOUNDS_LATLON = { north: 40.7664, south: 40.688, west: -74.02, east: -73.95 } as const

// Where the city sits on screen (shared by Lane A's camera and Lane F's hero copy).
export const FRAMING = {
  desktopCopyPx: 480,     // left 0–480px is the hero-copy column; the island's mass stays right of it
  cityWidthFrac: 0.64,    // the core fills ~64% of the canvas width
  cityCenterFrac: 0.66,   // horizontal screen position of the core's centre
  mobileBreakpointPx: 768,
  mobileCopyFrac: 0.45,   // below the breakpoint: top 45% is copy, the city fits the remaining 55%
} as const

export const INTRO = { planesMs: 600, linesMs: 1800, separateMs: 1600, entrancesMs: 800, riseMs: 1800, labelsMs: 700 } as const

// Window lights (v1 part 2). DESIGN.md §1: small, dim, pixel-sharp points of light, no
// glow. Drawn procedurally in the building shader (scene/shaders/windows.ts): zero draw calls.
export const WINDOWS = {
  // Grid on every side face: one window per cellM along the face, one floor per
  // floorM × verticalScale up it. The ground floor and the last half floor stay dark.
  cellM: 4,
  floorM: 3.5,
  paneFrac: [0.6, 0.3] as const,  // lit pane as a fraction of its cell (width, height); never under 1 CSS px

  // Lit share of windows by roof height: pLow up to lowM, pTall from tallM, smooth between.
  pLow: 0.04,
  pTall: 0.12,
  lowM: 20,
  tallM: 150,
  // Clustering (mean 1, so the lit share above holds): each building × building[0..1], and
  // busyShare of floors × busyMul (the rest a little less), so lights gather in rows and towers.
  cluster: { building: [0.35, 1.65] as const, busyShare: 0.12, busyMul: 4 },
  outerDensity: 0.5,     // × for outer-borough buildings (instanced aOuter = 1; part 5 fills it)
  mobileDensity: 0.5,    // × when the canvas is narrower than FRAMING.mobileBreakpointPx
  // Distance fade from the camera's street-level focus (metres): full density inside
  // fadeStartM, × fadeFar beyond fadeEndM. Follows the camera, so a zoomed-in borough is full.
  fadeStartM: 4500,
  fadeEndM: 10000,
  fadeFar: 0.3,
  // Quieter at the default view: × lowZoomDensity at zoomFactor ≤ 1, rising to × 1 at fullZoom.
  lowZoomDensity: 0.5,
  fullZoom: 2.5,

  // Colours (sRGB, DESIGN.md --window-warm / --window-cool / --entrance); never pure white.
  warm: "#E8C07A",
  cool: "#BFD3E6",
  amber: "#E8A33D",
  coolShare: 0.2,
  amberShare: 0.025,
  brightness: [0.55, 0.75] as const, // per-window scale of the colour

  // Level of detail: windows smaller than this on screen merge into power-of-two blocks
  // (CSS px; one lit pane per lit block, so the lit share stays the same at every zoom).
  minBlockPx: 2,

  // Flicker: each window keeps its state for a random epochS, then may switch, fading
  // over fadeS. ~0.13 of epoch ends switch (2p(1−p)), so ~40–60k windows on screen give
  // a few changes per second. Frozen under reduced motion.
  epochS: [400, 1200] as const,
  fadeS: [2, 4] as const,
} as const
