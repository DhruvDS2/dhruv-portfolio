// Hand-built low-poly landmark models (Lane B, B5). One builder per landmark id, in the
// canonical plan frame of mesh.ts (origin = footprint centre, +x east along the streets,
// +z south along the avenues, y up in REAL metres; verticalScale is applied in the shader).
//
// Sources. Every number below is either
//   (W) from the English Wikipedia article named in the block, read 2026-11-21, or
//   (D) derived from (W) numbers by the arithmetic shown, or
//   (P) ESTIMATED from the reference photo named in the block (ref-photos/SOURCES.md, not
//       committed) because Wikipedia doesn't give it. Estimates are proportions of a (W) size.
// Plan sizes marked (F) come from the matched city.bin footprint (oriented width/depth).
//
// Each model stays well under ~400 triangles (counts in the header of each block, checked by
// the dev log in LandmarkModels.tsx); all of them together are ONE draw call.
import { ModelMesh, PART, inset, ngon, rect, type P2 } from "./mesh"
import { CROWN_COLORS as C, type CrownLight } from "./lights"

const FT = 0.3048

/** Window-light settings per model (shaders/windows.ts windowLight()). */
export interface ModelWindows {
  density: number                              // × windowDensity(roof height, …)
  grid?: readonly [number, number, number]     // (cellM, floorM, strict); default WINDOW_GRID
  boost?: readonly [number, number, number]    // (fromM, toM, brightness ×) for a height range
  warm?: readonly [number, number, number]     // (fromM, toM, amount): faint warm facade lift (ESB top)
  /** Facade atlas type (shaders/windows.ts FACADE_TYPES): 0 glass (default), 1 masonry, 2 residential. */
  type?: 0 | 1 | 2
}

export interface ModelSpec {
  name: string
  /** Main roof in metres: window rows stop here; base darkening is relative to it. */
  roofM: number
  windows: ModelWindows
  /**
   * Plan placement. "box": centred on the matched footprint, turned to its street-grid
   * rotation, with `fp` = its oriented width (x) and depth (z) in the canonical frame.
   * "longEdge": the plan edge `edge` is laid along the footprint's long axis and the plan's
   * bounding box (in that edge's frame) is centred on the footprint (Flatiron: its longest
   * side is Broadway, which is off the street grid).
   */
  place: "box" | { longEdge: readonly [P2, P2] }
  /**
   * Crown lights (C3, lights.ts). The builder tags each light's pieces with m.lit(k, …), where k
   * is the 1-based index in this list; the heights are the same sourced numbers as the geometry.
   */
  lights?: readonly CrownLight[]
  build(m: ModelMesh, fp: { w: number; d: number }): void
}

// ── Empire State Building ───────────────────────────────────────────────────
// (W) "Empire State Building": roof 1,250 ft; tip 1,454 ft; antenna 204 ft; observation deck on
//     the 86th-floor roof at 1,050 ft; 102 floors; lot 424 ft east–west × 187 ft north–south; the
//     five-storey base fills the lot; the setback above the 5th storey is 60 ft deep; further
//     setbacks at the 21st, 25th, 30th, 72nd, 81st and 85th storeys; the mast is a 158 ft steel
//     shaft above the 86th floor: "four rectangular tiers topped by a cylindrical shaft with a
//     conical pinnacle".
// (D) storey = 1,050 ft / 86 = 3.72 m; a setback "at the Nth storey" sits at N × storey.
// (D) tower above the base, east–west: 424 − 2 × 60 ft = 92.6 m.
// (P) Empire_State_Building_(aerial_view).jpg (from the south-west at ~45°, so a tier's visible
//     width ∝ its width + depth): the north–south depth above the base (Wikipedia's "60 ft on all
//     sides" would leave a 20 m slab, which the photo doesn't show), the widths of the
//     21st/25th/30th/72nd/81st/85th tiers relative to the shaft, and the mast and antenna widths.
// (F) the matched footprint is 149 m long (the lot is 129.2 m), so the lot is anchored to the
//     footprint's east end (the Fifth Avenue frontage) and runs 129.2 m west.
const ESB_STOREY = (1050 * FT) / 86
// Crown lights (C3, decision 6: red/white/blue tiers + a white spire). The tiers are the model's own
// setbacks: red = floors 73–81, white = 82–86, blue = the mast's four rectangular tiers, white =
// the cylindrical shaft, the pinnacle and the antenna. Piers every 4 m (the window grid above).
const ESB_Y86 = 86 * ESB_STOREY
const ESB_Y_SHAFT = ESB_Y86 + 158 * FT * 0.72
const esb: ModelSpec = {
  name: "Empire State Building",
  roofM: 1250 * FT,
  // Top ~30 floors (72nd and up) lit a little brighter and a touch warmer: the floodlit crown.
  windows: { density: 1.4, grid: [4, ESB_STOREY, 0], boost: [72 * ESB_STOREY, 1250 * FT, 1.3], warm: [72 * ESB_STOREY, 1050 * FT, 0.07], type: 1 },
  place: "box",
  lights: [
    { kind: "flood", color: C.red, intensity: 1, y: [72 * ESB_STOREY - 1, 81 * ESB_STOREY + 1], bottom: 1, top: 0.85, piers: [4, 0.3, 0.2], glow: 0.85 },
    { kind: "flood", color: C.white, intensity: 1, y: [81 * ESB_STOREY - 1, ESB_Y86 + 1], bottom: 1, top: 0.88, piers: [4, 0.3, 0.2], glow: 0.7 },
    { kind: "flood", color: C.blue, intensity: 1, y: [ESB_Y86 - 1, ESB_Y_SHAFT + 1], bottom: 1, top: 0.9, glow: 1 },
    { kind: "spire", color: C.white, intensity: 1, y: [ESB_Y_SHAFT, 1454 * FT], base: 0.75, beaconM: 0, blink: false, glow: 0.6 },
    // R1 (REALISM RUN): the floodlit facade: warm-white floodlights from the setback terraces wash the main
    // shaft (floors 31–72) and the tiers below it, brightest just under each terrace's lights (bottom-bright
    // per band would need the terrace heights: one band, brighter toward the crown, keeps it simple).
    { kind: "flood", color: C.flood, intensity: 0.62, y: [21 * ESB_STOREY, 72 * ESB_STOREY - 1], bottom: 0.35, top: 1, piers: [4, 0.3, 0.3], glow: 0 },
  ],
  build(m, fp) {
    const s = ESB_STOREY
    const lotW = 424 * FT, lotD = 187 * FT
    const x0 = fp.w / 2 - lotW / 2 // lot centre: east edge on the footprint's east edge
    const tier = (w: number, d: number, y0: number, y1: number) => m.prism(rect(w, d, x0), y0, y1, PART.body)
    m.footprint.push(rect(lotW, lotD, x0))
    tier(lotW, lotD, 0, 5 * s)                         // base, floors 1–5 (W)
    tier(lotW - 2 * 60 * FT, 40, 5 * s, 21 * s)        // 6–21 (W width, P depth)
    m.lit(5, () => {                                   // floodlit (R1)
      tier(80, 40, 21 * s, 25 * s)                     // 22–25 (P)
      tier(68, 40, 25 * s, 30 * s)                     // 26–30 (P)
      tier(58, 40, 30 * s, 72 * s)                     // 31–72, the main shaft (P)
    })
    m.lit(1, () => tier(40, 29, 72 * s, 81 * s))       // 73–81 (P)              red
    m.lit(2, () => {
      tier(25, 19, 81 * s, 85 * s)                     // 82–85 (P)              white
      tier(18, 13, 85 * s, 86 * s)                     // 86th floor, observation deck (P)
    })
    // Mast: 158 ft steel shaft above the 86th floor (W): four rectangular tiers (P sizes),
    // then the cylindrical shaft and the conical pinnacle up to the 1,250 ft roof (W).
    const y86 = ESB_Y86, yShaft = ESB_Y_SHAFT, yRoof = 1250 * FT
    const tiers = [[12, 9], [10.5, 8], [9.5, 7.5], [8.5, 7]] as const
    const th = (yShaft - y86) / tiers.length
    m.lit(3, () => tiers.forEach(([w, d], i) => m.prism(rect(w, d, x0), y86 + i * th, y86 + (i + 1) * th, PART.mast))) // blue
    m.lit(4, () => {                                                                                                   // white spire
      const cyl = ngon(8, 3.6, x0, 0, Math.PI / 8)
      m.prism(cyl, yShaft, yRoof - 6, PART.mast, { cap: false })
      m.loft(cyl, yRoof - 6, ngon(8, 1.4, x0, 0, Math.PI / 8), yRoof, PART.mast)
      // Antenna: 204 ft above the roof to the 1,454 ft tip (W); width (P).
      m.loft(rect(1.6, 1.6, x0), yRoof, rect(0.5, 0.5, x0), 1454 * FT, PART.mast)
    })
  },
}

// ── One World Trade Center ──────────────────────────────────────────────────
// (W) "One World Trade Center": occupies a 200 ft square; 185 ft windowless base; from the 20th
//     floor up the square's edges are chamfered back into eight tall isosceles triangles (an
//     elongated square antiprism), a perfect octagon near its middle, ending in a glass parapet
//     shaped as a square turned 45°; roof 1,368 ft with a 33 ft 4 in parapet; 407.9 ft spire;
//     architectural height 1,776 ft.
// (F) footprint 62.4 × 62.3 m matches the 200 ft (61.0 m) square, so the base uses it.
// (P) One_World_Trade_Center_Building_(2021).jpg: the top square's size (its corner radius as a
//     fraction of the base side), the spire's base ring and widths.
// Crown lights (C3, decision 6: a bright white spire beacon + a light facade edge): the spire's
// base ring, the spire ramping up to an 8 m beacon at the 1,776 ft tip (a slow subtle blink, off
// under reduced motion), and a ~1 px line on the eight chamfered edges of the taper.
const OWTC_Y = { base: 185 * FT, roof: 1368 * FT, par: 1368 * FT + (33 + 4 / 12) * FT, tip: 1776 * FT }
const owtc: ModelSpec = {
  name: "One World Trade Center",
  roofM: 1368 * FT,
  windows: { density: 1.2 },
  place: "box",
  // R1 (REALISM RUN, Dhruv: "a lit tower (bright facade edges) + a spire beacon", not the long white streak):
  // the whole glass taper glows cool white behind vertical mullions, its eight chamfer edges are bright lines,
  // the parapet is a lit ring, and the spire is a DIM blue-violet (it no longer reads as a white streak; the
  // reference aerial shows it lit blue/purple) under the white beacon at the tip.
  lights: [
    { kind: "flood", color: C.ledWhite, intensity: 0.95, y: [OWTC_Y.par - 1, OWTC_Y.par + 6], bottom: 1, top: 1, glow: 0.5 },
    { kind: "spire", color: C.spireViolet, intensity: 0.72, y: [OWTC_Y.par + 5, OWTC_Y.tip], base: 0.55, beaconM: 8, blink: true, glow: 1 },
    { kind: "edge", color: C.glassLit, intensity: 0.9, y: [OWTC_Y.base, OWTC_Y.roof], dir: 1, widthPx: 1.5, fill: 0.34, mullions: [3, 0.5], glow: 0 },
    { kind: "edge", color: C.glassLit, intensity: 0.9, y: [OWTC_Y.base, OWTC_Y.roof], dir: -1, widthPx: 1.5, fill: 0.34, mullions: [3, 0.5], glow: 0 },
  ],
  build(m, fp) {
    const yBase = OWTC_Y.base, yRoof = OWTC_Y.roof, yPar = OWTC_Y.par, yTip = OWTC_Y.tip
    const B = rect(fp.w, fp.d)
    m.footprint.push(B)
    m.prism(B, 0, yBase, PART.body, { cap: false })
    // Top square turned 45°: corners at radius r on the base's axes. The face-on photo shows the
    // top ~0.65 of the base's width with perspective, so r = 0.36 × side (P); a regular octagon
    // then falls ~2/3 of the way up the taper.
    const rx = 0.36 * fp.w, rz = 0.36 * fp.d
    // rect() order is (−,−) (+,−) (+,+) (−,+); T[k] must sit between B[k] and B[k+1].
    const T: P2[] = [[0, -rz], [rx, 0], [0, rz], [-rx, 0]]
    m.antiprism(B, yBase, T, yRoof, PART.body, [3, 4])        // chamfer edges + the lit glass (lights 3 and 4)
    m.prism(inset(T, 0.97), yRoof, yPar, PART.body)            // glass parapet (W height)
    // Spire: from the roof to 1,776 ft (W); base ring and taper widths (P).
    m.lit(1, () => m.prism(ngon(8, 0.2 * fp.w, 0, 0, Math.PI / 8), yPar, yPar + 5, PART.mast))
    m.lit(2, () => m.loft(rect(3, 3), yPar + 5, rect(0.8, 0.8), yTip, PART.mast))
  },
}

// ── Chrysler Building ───────────────────────────────────────────────────────
// (W) "Chrysler Building": 77 floors; roof 925 ft; top floor 899 ft; spire tip 1,046 ft; site a
//     trapezoid with 201 ft on Lexington Avenue (west), 205 ft on 43rd Street, 167 ft on 42nd
//     Street (the east side runs aslant); setbacks at floors 16, 18, 23, 28 and 31, none from the
//     31st to the 60th, then a Maltese-cross transition and the crown of "seven radiating
//     terraced arches", a groin vault of seven concentric members.
// (D) storey = 899 ft / 76 = 3.61 m (the 77th floor's level is 899 ft).
// (F) footprint 61.8 × 61.0 m matches the 205 ft × 201 ft frontages.
// (D) floor area 1,196,958 sq ft: 16 full-site floors take ~640,000, leaving ~9,100 sq ft per
//     floor for the other 61 → a shaft about 29 m square.
// (P) Chrysler_Building_by_David_Shankbone_Retouched.jpg: every other width as a ratio of the
//     29 m shaft (tiers above the base, the cross, the seven crown rings), and the split of the
//     60th-floor → roof span between the cross (~30%) and the arches.
const CHR_STOREY = (899 * FT) / 76
// Crown lights (C3, decision 6: a gold-white chevron crown): one chevron per face on each of the
// seven terraced rings (W count), on the rings' vertical walls (the same 0.55 wall share as the
// geometry below); the sloped shoulders between them stay steel.
const CHR_Y_CROWN = 65 * CHR_STOREY, CHR_RINGS = 7, CHR_WALL = 0.55
const chrysler: ModelSpec = {
  name: "Chrysler Building",
  roofM: 925 * FT,
  windows: { density: 1.0, grid: [4, CHR_STOREY, 0], type: 1 },
  place: "box",
  lights: [
    { kind: "chevron", color: C.goldWhite, intensity: 1, y: [CHR_Y_CROWN, 925 * FT], count: CHR_RINGS, wallFrac: CHR_WALL, thickness: 0.42, fill: 0.35, glow: 1.3 },
  ],
  build(m, fp) {
    const s = CHR_STOREY
    const hw = fp.w / 2, hd = fp.d / 2
    const south = (167 / 205) * fp.w // 42nd Street frontage, scaled to the footprint (W ratio)
    const site: P2[] = [[-hw, -hd], [hw, -hd], [-hw + south, hd], [-hw, hd]]
    m.footprint.push(site)
    m.prism(site, 0, 16 * s, PART.body)                     // floors 1–16 (W)
    const tier = (w: number, y0: number, y1: number) => m.prism(rect(w, w), y0, y1, PART.body)
    tier(50, 16 * s, 18 * s)                                // (P widths)
    tier(45, 18 * s, 23 * s)
    tier(40, 23 * s, 28 * s)
    tier(35, 28 * s, 31 * s)
    tier(29, 31 * s, 60 * s)                                // the shaft, 31st–60th (W floors, D width)
    // Maltese-cross transition above the 60th floor (W), to the 65th (P): two crossed boxes.
    const yC = CHR_Y_CROWN
    m.prism(rect(24, 17), 60 * s, yC, PART.body)
    m.prism(rect(17, 24), 60 * s, yC, PART.body)
    // Crown: seven concentric terraced rings (W count) shrinking like a dome (P sizes), each a
    // short wall and a sloped shoulder that steps in to the next ring; lighter tone (PART.crown).
    const yRoof = 925 * FT
    const rings = [11.9, 11.3, 10.1, 8.7, 7.0, 5.6, 4.0] // half widths (P); CHR_RINGS of them
    const rh = (yRoof - yC) / rings.length
    m.lit(1, () => rings.forEach((r, i) => {
      const y0 = yC + i * rh
      const next = rings[i + 1] ?? 2.4
      const sq = ngon(4, r * Math.SQRT2, 0, 0, Math.PI / 4)
      m.prism(sq, y0, y0 + rh * CHR_WALL, PART.crown, { cap: false })
      m.loft(sq, y0 + rh * CHR_WALL, ngon(4, next * Math.SQRT2, 0, 0, Math.PI / 4), y0 + rh, PART.crown)
    }))
    // Needle: roof → 1,046 ft (W).
    m.pyramid(ngon(4, 1.6 * Math.SQRT2, 0, 0, Math.PI / 4), yRoof, 1046 * FT, PART.mast)
  },
}

// ── One Vanderbilt ──────────────────────────────────────────────────────────
// (W) "One Vanderbilt": lot 200 × 215 ft; roof 1,301 ft; spire 1,401 ft; observatory 1,020 ft;
//     main roof on the 60th floor, crown screens from there to just above the 66th floor; the
//     tower tapers in "four distinct shapes" with "pavilions" at different heights that taper to
//     the antenna; a wedge-shaped void at the base on Vanderbilt Avenue.
// (F) footprint 65.9 × 61.3 m matches the 215 × 200 ft lot.
// (P) One_Vanderbilt_from_Empire_State_Building.jpg (taken from the ESB's 86th floor, ~level with
//     the crown, from the south-west like the scene camera). Scaled by the (W) roof → spire span
//     (~3.1 px per metre at that height): the shaft narrows to ~0.78 of the lot and ends ~335 m up;
//     the crown is three glass pavilions ~20 m wide: east to ~355 m, west to ~371 m, and the
//     middle one to the 1,301 ft roof with a sloped top carrying the spire.
// R1 (REALISM RUN, Dhruv: "subtle top lights"): the three crown pavilions glow cool white, brighter toward
// their tops (a rendering choice for "lit top", not a documented scheme).
const vanderbilt: ModelSpec = {
  name: "One Vanderbilt",
  roofM: 1301 * FT,
  windows: { density: 1.1 },
  place: "box",
  lights: [
    { kind: "flood", color: C.ledWhite, intensity: 0.8, y: [335, 1301 * FT], bottom: 0.4, top: 1, piers: [3, 0.3, 0.4], glow: 0 },
  ],
  build(m, fp) {
    const W = fp.w, D = fp.d
    m.footprint.push(rect(W, D))
    const yRoof = 1301 * FT, yShaft = 335
    // Tapering shaft in two lofts with a slight angled setback between them (P).
    m.loft(rect(W, D), 0, rect(W * 0.9, D * 0.9), 150, PART.body)
    m.loft(rect(W * 0.87, D * 0.87), 150, rect(W * 0.78, D * 0.78), yShaft, PART.body)
    // Crown pavilions (P), each with a top sloping down toward the south.
    const mid = rect(W * 0.3, D * 0.52, -W * 0.03, -D * 0.04)
    m.lit(1, () => {                                                                     // lit pavilions (R1)
      m.slant(rect(W * 0.38, D * 0.7, W * 0.19, D * 0.03), yShaft, [356, 356, 350, 350], PART.body)
      m.slant(rect(W * 0.36, D * 0.66, -W * 0.2, -D * 0.02), yShaft, [372, 372, 364, 364], PART.body)
      m.slant(mid, yShaft, [yRoof, yRoof, yRoof - 14, yRoof - 14], PART.body)
    })
    // Spire to 1,401 ft (W), on the high (north) edge of the middle pavilion.
    m.loft(rect(2.6, 2.6, -W * 0.03, -D * 0.22), yRoof - 3, rect(0.6, 0.6, -W * 0.03, -D * 0.22), 1401 * FT, PART.mast)
  },
}

// ── 432 Park Avenue ─────────────────────────────────────────────────────────
// (W) "432 Park Avenue": 1,396 ft; square floor plates with 93 ft sides; floor-to-floor
//     15 ft 6 in; six windows per elevation per floor, a regular grid of 10 ft square
//     apertures; the tower is centred within the block (Park–Madison, 56th–57th), the base
//     extends east along 56th Street to Park Avenue with a 75 ft Park Avenue frontage, and
//     there is a four-storey office wing on 57th Street.
// (W) "270 Park Avenue (2025–present)": a Park–Madison block is 400 ft along the streets.
// (F) the matched footprint is the whole L-shaped lot (83.8 × 61.5 m, drawn at the tower's
//     height), plus a sliver with the same height; both are hidden.
// (D) tower centre: 200 ft (half the block) west of the lot's Park Avenue edge, mid-block N–S.
// (P) podium heights (about four storeys) and the 57th Street wing's width.
// R1 (REALISM RUN, Dhruv: "subtle top lights"): the top two 15 ft 6 in bays glow warm white (a band, not a
// documented lighting scheme: a rendering choice for "lit top"), below the bloom's full strength.
const P432_TOP = 1396 * FT, P432_BAY = (15 + 6 / 12) * FT
const p432: ModelSpec = {
  name: "432 Park Avenue",
  roofM: 1396 * FT,
  windows: { density: 1.1, grid: [P432_BAY, P432_BAY, 1] },
  place: "box",
  lights: [
    { kind: "flood", color: C.topWhite, intensity: 0.85, y: [P432_TOP - 2 * P432_BAY, P432_TOP], bottom: 0.6, top: 1, piers: [P432_BAY, 0.35, 0.5], glow: 0 },
  ],
  build(m, fp) {
    const side = 93 * FT
    const east = fp.w / 2, north = -fp.d / 2, south = fp.d / 2
    const tx = east - 200 * FT // tower centre (D)
    const tower = rect(side, side, tx, 0)
    const podiumH = 18 // (P)
    const along56: P2[] = [[tx + side / 2, south - 75 * FT], [east, south - 75 * FT], [east, south], [tx + side / 2, south]]
    const wing57: P2[] = rect(side + 8, (fp.d - side) / 2, tx, north + (fp.d - side) / 4)
    m.footprint.push(tower, along56, wing57)
    m.prism(along56, 0, podiumH, PART.body)
    m.prism(wing57, 0, podiumH, PART.body)
    m.prism(tower, 0, P432_TOP - 2 * P432_BAY, PART.grid)
    m.lit(1, () => m.prism(tower, P432_TOP - 2 * P432_BAY, P432_TOP, PART.grid)) // the lit top (R1)
  },
}

// ── 270 Park Avenue (JPMorgan Chase) ────────────────────────────────────────
// (W) "270 Park Avenue (2025–present)": 1,388 ft; 60 floors; 24 massive columns carry the
//     building above an 80 ft lobby; above it, setbacks to the west and east taper to a
//     pinnacle, forming seven rectangular masses of varying sizes.
// (F) the matched footprint (113.1 × 51.9 m; its stored height, 213 m, is the demolished
//     Union Carbide building's) gives the plan.
// (P) 270_Park_Avenue_at_Night.jpg (2026, complete): the lobby is lifted on diagonal braces that
//     meet at the base (drawn here as a flare from a set-in lobby out to the full plan); four
//     stacked masses step in on both sides to the top, ~1 : 0.85 : 0.73 : 0.54 of the width,
//     with tops at ~0.48, 0.73 and 0.89 of the height; vertical fins on every face.
// Crown lights (C3, decision 6: a bright white crown): the upper 55% of the top mass (the
// fourth mass, 0.89 → 1.0 of the height, below) as one sharp-edged band, brightest at the top,
// the fins (FIN_SPACING_M / FIN_WIDTH in modelShader.ts) reading as dark lines through it.
const JPMC_TOP = 1388 * FT
const jpmc: ModelSpec = {
  name: "270 Park Avenue",
  roofM: 1388 * FT,
  windows: { density: 1.0 },
  place: "box",
  lights: [
    { kind: "flood", color: C.ledWhite, intensity: 1, y: [JPMC_TOP * (0.89 + 0.11 * 0.45), JPMC_TOP + 1], bottom: 0.75, top: 0.92, piers: [3, 0.28, 0.4], glow: 0.6 }, // R1: brighter, so it reads (and blooms) at the overview
  ],
  build(m, fp) {
    const W = fp.w, D = fp.d
    m.footprint.push(rect(W, D))
    const yLobby = 80 * FT, yTop = 1388 * FT
    // Flared base (P inset): the set-in lobby, then the braces spreading out to the full plan.
    m.prism(rect(W * 0.78, D * 0.74), 0, yLobby * 0.3, PART.body, { cap: false })
    m.loft(rect(W * 0.78, D * 0.74), yLobby * 0.3, rect(W, D), yLobby, PART.body, { cap: false })
    // Stacked masses [west edge, east edge (fractions of W from the centre), top in metres] (P).
    const masses: Array<[number, number, number]> = [
      [-0.5, 0.5, 0.48 * yTop],
      [-0.47, 0.38, 0.73 * yTop],
      [-0.42, 0.31, 0.89 * yTop],
      [-0.35, 0.19, yTop],
    ]
    let y = yLobby
    masses.forEach(([a, b, top], i) => {
      const mass = () => m.prism(rect((b - a) * W, D, ((a + b) / 2) * W), y, top, PART.fins)
      if (i === masses.length - 1) m.lit(1, mass) // the crown band lives on the top mass
      else mass()
      y = top
    })
  },
}

// ── Flatiron Building ───────────────────────────────────────────────────────
// (W) "Flatiron Building": 22 storeys, 307 ft after the 1905 expansion (originally 285 ft, 20
//     storeys and an attic; a 21st-storey penthouse was added on top); each storey above
//     ground measures 190 ft on Broadway, 173 ft on Fifth Avenue and 87 ft on 22nd Street; the
//     vertex is about 6.5 ft wide; Fifth Avenue and 22nd Street meet at a right angle.
// (D) plan: right angle at Fifth Avenue / 22nd Street (south-west), 87 ft east along 22nd, 173 ft
//     north along Fifth, a 6.5 ft prow; the Broadway side then measures 190.6 ft (W says 190).
// (P) cornice projection and the penthouse setback.
const flatironPlan: P2[] = [
  [0, 0],                   // Fifth Ave / 22nd St (south-west, right angle)
  [87 * FT, 0],             // Broadway / 22nd St (south-east)
  [6.5 * FT, -173 * FT],    // prow, Broadway side
  [0, -173 * FT],           // prow, Fifth Avenue side
]
const flatiron: ModelSpec = {
  name: "Flatiron Building",
  roofM: 285 * FT,
  windows: { density: 1.3, grid: [4, (285 * FT) / 20, 0], type: 1 },
  place: { longEdge: [flatironPlan[1], flatironPlan[2]] },
  build(m) {
    m.footprint.push(flatironPlan)
    const y = 285 * FT
    m.prism(flatironPlan, 0, y - 3, PART.body)
    m.prism(inset(flatironPlan, 1.05), y - 3, y, PART.body)          // cornice (P)
    m.prism(inset(flatironPlan, 0.82), y, 307 * FT, PART.body)       // penthouse (P setback)
  },
}

/** Model builders by landmark id (src/data/landmarks.ts). */
export const MODELS: Record<string, ModelSpec> = {
  esb, owtc, chrysler, vanderbilt, "432park": p432, jpmc, flatiron,
}
