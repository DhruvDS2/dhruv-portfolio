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
