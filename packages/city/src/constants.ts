import type { ZoneDef } from "./types"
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

export const CAMERA = {
  pitchDeg: -34, yawDeg: -32, parallaxYawDeg: 14, parallaxPitchDeg: 6, lerp: 0.05,
  // Realism run (decision 77, Dhruv): the map camera becomes a PERSPECTIVE aerial (the references are perspective
  // obliques). R4 implements it in CameraRig; zoom = dolly distance; screen-px sizing goes through R4's view-scale helper.
  model: "perspective" as "perspective" | "orthographic",
  fovDeg: 35,
} as const

// Layer gap: Dhruv picked 550 at the Gate 1 layer-gap preview (2026-11-21).
export const LAYERS = { gapDefault: 550, gapMin: 0, gapMax: 800 } as const // brief: gapMax 600 — raised so the 800 "dramatic" option stays reachable

// Vertical exaggeration: the shader draws heightMetres × verticalScale × UNITS_PER_METRE.
// Final default is a Gate 1 question (2 / 4 / 6).
// Decision 81 (Dhruv, Nov 23): 1.5× real height for day AND night (was 4.0, for the old orthographic look); the
// perspective camera (decision 77) gives the depth the exaggeration used to fake. ?vs= still overrides for comparisons.
export const VERTICAL = { scaleDefault: 1.5, min: 1, max: 8 } as const

export const ZOOM = { maxOverCore: 6, marginPct: 0.08 } as const // brief: marginPct 0.10; code ships FIT_MARGIN 1.08

// Default "tight core" frame (59th St / Central Park South → FiDi + Downtown Brooklyn).
// These are the values that shipped in 7bc57bf and Dhruv approved.
// brief: { north: 40.7681, south: 40.700, west: -74.020, east: -73.975, bkEast: -73.975, bkSouth: 40.686 }
export const CORE_BOUNDS_LATLON = { north: 40.7664, south: 40.688, west: -74.02, east: -73.95 } as const

// Where the city sits on screen (shared by Lane A's camera and Lane F's hero copy).
export const FRAMING = {
  phoneSheetPx: 72, // collapsed phone bottom sheet; the phone framing keeps this room at the bottom (s5-to-i #1)
  desktopCopyPx: 480,     // left 0–480px is the hero-copy column; the island's mass stays right of it
  cityWidthFrac: 0.64,    // the core fills ~64% of the canvas width
  cityCenterFrac: 0.66,   // horizontal screen position of the core's centre
  mobileBreakpointPx: 768,
  /** @deprecated Nov 22 (part 6): labels measure the hero copy's real fade (scene/labels/keepout.ts); nothing reads this. */
  mobileCopyFrac: 0.45,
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

// ── Zones v2 (contract, Nov 21, 2026). FROZEN: change only through the orchestrator. ──
// Polygons live in public/data/zones.json (Lane D). Anchors are approximate (≈) street corners
// from Dhruv's zone spec; Lane D checks them against the footprints at ?gap=0.
export const ZONES: readonly ZoneDef[] = [
  { id: "about",      label: "About",      subtitle: "Midtown · Times Square",       anchorLatLon: [40.7580, -73.9855], order: 1, navOrder: 0, letter: "A", accent: "#F6BC26" },
  { id: "projects",   label: "Projects",   subtitle: "Union Square",                 anchorLatLon: [40.7359, -73.9906], order: 2, navOrder: 1, letter: "P", accent: "#009952" },
  { id: "experience", label: "Experience", subtitle: "Wall Street",                  anchorLatLon: [40.7060, -74.0090], order: 3, navOrder: 2, letter: "E", accent: "#0062CF" },
  { id: "interests",  label: "Interests",  subtitle: "Upper West Side",              anchorLatLon: [40.7836, -73.9800], order: 0, navOrder: 3, letter: "I", accent: "#D82233" },
  { id: "life",       label: "Life",       subtitle: "Cooking, and everything else", anchorLatLon: [40.7745, -73.9590], order: 0, navOrder: 4, letter: "L", accent: "#7C858C" },
  { id: "say-hi",     label: "Say hi",     subtitle: "Battery · last stop",          anchorLatLon: [40.7033, -74.0170], order: 4, navOrder: 5, letter: "S", accent: "#7C858C" },
] as const

export const ZONE_STYLE = {
  tint: "#2E6E5E", opacity: 0.18, hoverOpacity: 0.30,
  windowBoostHover: 1.4,          // uWindowBoost on buildings inside the hovered zone
  labelLiftPx: 6,
  edge: { dashed: true, widthPx: 1, opacity: 0.25 },
} as const

// ── Station dive (docs/TRANSITIONS-RUN.md). FROZEN contract. Seconds / degrees / vh. ──
export const TRANSITION = {
  dive: 0.95, fold: 0.8, unfold: 0.65, undive: 0.85,
  bandVh: 38, bandVhPhone: 30, phoneBreakpointPx: 768,
  diveZoom: 3, divePitch: -60,
  easeInOut: [0.76, 0, 0.24, 1], easeOut: [0.22, 1, 0.36, 1],
  stagger: 0.07, rowRisePx: 14,
  reducedMotionFade: 0.2,
  phoneRideScale: 0.7, phoneDiveRadiusPx: 20,
} as const

// ── Subway ride (docs/RIDE-RUN.md). FROZEN contract (Phase 0, Nov 22, 2026). Seconds / degrees. ──
// Ride duration: linear in TravelPath.lengthM between the shortest and longest of the 30 pairs,
// clamped to [rideMin, rideMax], × mobileScale under TRANSITION.phoneBreakpointPx; + transferPause per transfer.
export const RIDE = {
  descend: 0.5, rideMin: 1.2, rideMax: 2.4, transferPause: 0.15,
  l2Opacity: 0.25, otherLines: 0.4, ridePitch: -18, mobileScale: 0.7,
  transferPenaltyStops: 3, // Dijkstra: a transfer costs three stops (T1; Dhruv raised it from 2 on Nov 22, decision 27)
  simplifyM: 3,            // polyline simplification tolerance, metres (T1)
  maxExtraDrawCalls: 2,    // T2's budget for the lead train light + dimming
} as const

// Section stations: real GTFS parent stops (MTA gtfs_subway.zip, stops.txt location_type 1),
// checked against data-raw/gtfs on Nov 22, 2026. A complex lists every parent stop joined by
// transfers.txt; T1 boards/alights at whichever of them its shortest path uses.
export const RIDE_STATIONS = {
  about:      { name: "Times Sq-42 St", stopIds: ["127", "R16", "725", "902"] }, // 1/2/3, N/Q/R/W, 7, S. Start position.
  interests:  { name: "79 St",          stopIds: ["122"] },                      // 1 (Broadway–7 Av)
  life:       { name: "77 St",          stopIds: ["627"] },                      // 6 (Lexington Av)
  projects:   { name: "14 St-Union Sq", stopIds: ["635", "R20", "L03"] },        // 4/5/6, N/Q/R/W, L; then along the project line
  experience: { name: "Wall St",        stopIds: ["230"] },                      // 2/3 (William St)
  "say-hi":   { name: "South Ferry",    stopIds: ["142"] },                      // 1
} as const

// ── City final run (docs/CITY-FINAL-RUN.md). FROZEN names (Phase 0, Nov 22, 2026). Values marked
// "tuning" belong to the named lane, which records any change in its handoff. ──
/** Decision 1: render Manhattan (borough 1) only, from the Battery to 110th St (the top of Central Park).
 *  The 110th St line comes from NYC Street Centerline inkn-q76z (data-raw/zones-streets.geojson, the
 *  same source as the zones' 110th St edge); C1 writes the exact clip to public/data/bounds.json. */
export const SCOPE = {
  borough: 1, south: "The Battery", northStreet: "110 St (Cathedral Pkwy / Central Park North)",
  boundsUrl: "/data/bounds.json",
  haze: { points: 6000, maxOpacity: 0.35 }, // tuning (C1): the out-of-focus "more city" beyond the edge; never interactive
} as const

/** Decision 4: TRAVEL = LAYER SPLIT. Seconds / degrees. Replaces RIDE's descend/ride camera (T2). */
export const TRAVEL = {
  separate: 1.1, rideMin: 1.3, rideMax: 2.6, rejoin: 1.4,
  liftFrac: 0.5,          // lift = liftFrac × LAYERS.gapDefault ("about half the earlier gap"); tuning (C4)
  networkOpacity: 0.45,   // lines on the lower slab during a trip; 0 at rest (decision 3)
  slabEdgePx: 1,
  sideCam: { yawOffsetDeg: 70, pitchDeg: -12, zoomFactor: 2.4 },  // tuning (C4): side-oblique, see between the layers
  closeCam: { pitchDeg: -30, zoomFactor: 5 },                      // tuning (C4): close oblique street view at the destination
  phoneScale: 0.7,        // as RIDE.mobileScale
} as const

/** Decision 7: LIGHT / DARK. Dark = the current night look (COLORS). Light = day/dusk. Line colours are the
 *  same GTFS hexes in both. Lanes read these through packages/city/src/theme.ts (C5), never by literal. */
export const THEME = {
  dark: {
    bg: "#050607", land: "#0C0E10", water: "#050607", haze: "#0B0E12",
    top: "#3A3F47", topTall: "#4A505A", roof: "#454B54", sideA: "#22262B", sideB: "#1A1D21",
    windowsLit: 0.38, ink: "#EDEDED", ink2: "#7C828C", slabEdge: 0.18,
  },
  light: { // tuning (C5, Nov 22): bg = the app's --sg-bg (clear colour + hero fade + pages); land lighter
    // than the water (decision 7: "light land"); ink 14.6:1 and ink2 5.9:1 on bg (WCAG AA).
    bg: "#E4E8EC", land: "#F1F3F5", water: "#D3DAE1", haze: "#C9D2DB",
    top: "#F4F5F7", topTall: "#FFFFFF", roof: "#ECEEF1", sideA: "#D5DAE0", sideB: "#C3C9D0",
    windowsLit: 0.05, ink: "#14171A", ink2: "#4F5862", slabEdge: 0.28,
  },
} as const

/** Decision 6: a SOFT glow on these four crowns ONLY (the one exception to RULES' no-glow). ?landmarkGlow=0 turns it off. */
export const LANDMARK_GLOW = { param: "landmarkGlow", defaultOn: true, ids: ["esb", "owtc", "jpmc", "chrysler"] } as const

// ── REALISM RUN (docs/REALISM-RUN.md). FROZEN names (Phase 0, Nov 22, 2026); values marked "tuning" belong
// to the named lane, which records changes in its handoff. ──
/** Navigation model (decision 68). Seconds. */
export const NAV = {
  mode: "platform" as "platform" | "split",  // ?travel=split brings back C4's layer split (dormant)
  toPlatform: { dive: 1.2, stairs: 1.1 },    // tuning (R4): one continuous move map → entrance → down the stairs
  train: { arrive: 1.9, doors: 0.55, doorClip: 0.75 }, // arrive = decel into the platform; doorClip = next platform grows from the door rect
  exit: { stairs: 0.9, pullOut: 1.1 },       // tuning (R4): up the stairs, then out to the overview
  phoneScale: 0.8,
} as const
/** The platform scene (R3). Metres (scene units = metres). Real IRT/BMT side platforms run ~150 m (8–10 cars). */
export const PLATFORM = {
  lengthM: 150, widthM: 9, depthM: 11,       // depth below street to the platform floor (tuning: R3)
  stairWidthM: 2.2, ceilingM: 3.6,
  tactileEdgeM: 0.6,                          // the yellow edge strip
} as const
/** Night bloom (decision 65): threshold-based, night only. Tuning (R1). */
export const BLOOM = { param: "bloom", aliasParam: "landmarkGlow", threshold: 0.78, intensity: 2.2, radius: 0.7, nightOnly: true } as const
/** Night window density (R1 tuning): Midtown/FiDi 55–70% lit, elsewhere lower. */
export const NIGHT = { windowsLitCore: 0.62, windowsLitElse: 0.42 } as const
/** Committed asset budgets (decision 66). */
export const ASSET_BUDGET = { orthoMB: 30, texturesMB: 12 } as const

