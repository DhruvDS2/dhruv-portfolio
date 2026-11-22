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

const FT = 0.3048

/** Window-light settings per model (shaders/windows.ts windowLight()). */
export interface ModelWindows {
  density: number                              // × windowDensity(roof height, …)
  grid?: readonly [number, number, number]     // (cellM, floorM, strict); default WINDOW_GRID
  boost?: readonly [number, number, number]    // (fromM, toM, brightness ×) for a height range
  warm?: readonly [number, number, number]     // (fromM, toM, amount): faint warm facade lift (ESB top)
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
// (P) Empire_State_Building_(aerial_view).jpg: the north–south depth above the base (Wikipedia's
//     "60 ft on all sides" would leave a 20 m slab, which the photo doesn't show), the widths of
//     the 21st/25th/30th/72nd/81st/85th tiers, and the mast tier / shaft / antenna widths.
// (F) the matched footprint is 149 m long (the lot is 129.2 m), so the lot is anchored to the
//     footprint's east end (the Fifth Avenue frontage) and runs 129.2 m west.
const ESB_STOREY = (1050 * FT) / 86
const esb: ModelSpec = {
  name: "Empire State Building",
  roofM: 1250 * FT,
  // Top ~30 floors (72nd and up) lit a little brighter and a touch warmer: the floodlit crown.
  windows: { density: 1.4, grid: [4, ESB_STOREY, 0], boost: [72 * ESB_STOREY, 1250 * FT, 1.3], warm: [72 * ESB_STOREY, 1050 * FT, 0.07] },
  place: "box",
  build(m, fp) {
    const s = ESB_STOREY
    const lotW = 424 * FT, lotD = 187 * FT
    const x0 = fp.w / 2 - lotW / 2 // lot centre: east edge on the footprint's east edge
    const tier = (w: number, d: number, y0: number, y1: number) => m.prism(rect(w, d, x0), y0, y1, PART.body)
    m.footprint.push(rect(lotW, lotD, x0))
    tier(lotW, lotD, 0, 5 * s)                         // base, floors 1–5 (W)
    tier(lotW - 2 * 60 * FT, 44, 5 * s, 21 * s)        // 6–21 (W width, P depth)
    tier(80, 44, 21 * s, 25 * s)                       // 22–25 (P)
    tier(68, 43, 25 * s, 30 * s)                       // 26–30 (P)
    tier(58, 40, 30 * s, 72 * s)                       // 31–72, the main shaft (P)
    tier(47, 33, 72 * s, 81 * s)                       // 73–81 (P)
    tier(37, 27, 81 * s, 85 * s)                       // 82–85 (P)
    tier(27, 21, 85 * s, 86 * s)                       // 86th floor, observation deck (P)
    // Mast: 158 ft steel shaft above the 86th floor (W): four rectangular tiers (P sizes),
    // then the cylindrical shaft and the conical pinnacle up to the 1,250 ft roof (W).
    const y86 = 86 * s, yShaft = y86 + 158 * FT * 0.72, yRoof = 1250 * FT
    const tiers = [[19, 15], [16, 12.5], [13, 10], [10.5, 8]] as const
    const th = (yShaft - y86) / tiers.length
    tiers.forEach(([w, d], i) => m.prism(rect(w, d, x0), y86 + i * th, y86 + (i + 1) * th, PART.mast))
    const cyl = ngon(8, 4.2, x0, 0, Math.PI / 8)
    m.prism(cyl, yShaft, yRoof - 6, PART.mast, { cap: false })
    m.loft(cyl, yRoof - 6, ngon(8, 1.6, x0, 0, Math.PI / 8), yRoof, PART.mast)
    // Antenna: 204 ft above the roof to the 1,454 ft tip (W); width (P).
    m.loft(rect(1.6, 1.6, x0), yRoof, rect(0.5, 0.5, x0), 1454 * FT, PART.mast)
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
//     fraction of the base side; a regular octagon then falls at ~55% of the taper, "near its
//     middle"), the spire's base ring and widths.
const owtc: ModelSpec = {
  name: "One World Trade Center",
  roofM: 1368 * FT,
  windows: { density: 1.2 },
  place: "box",
  build(m, fp) {
    const yBase = 185 * FT, yRoof = 1368 * FT, yPar = yRoof + (33 + 4 / 12) * FT, yTip = 1776 * FT
    const B = rect(fp.w, fp.d)
    m.footprint.push(B)
    m.prism(B, 0, yBase, PART.body, { cap: false })
    // Top square turned 45°: corners at radius r on the base's axes (r = 0.56 × side, P).
    const rx = 0.56 * fp.w, rz = 0.56 * fp.d
    // rect() order is (−,−) (+,−) (+,+) (−,+); T[k] must sit between B[k] and B[k+1].
    const T: P2[] = [[0, -rz], [rx, 0], [0, rz], [-rx, 0]]
    m.antiprism(B, yBase, T, yRoof, PART.body)
    m.prism(inset(T, 0.97), yRoof, yPar, PART.body)            // glass parapet (W height)
    // Spire: from the roof to 1,776 ft (W); base ring and taper widths (P).
    m.prism(ngon(8, 7, 0, 0, Math.PI / 8), yPar, yPar + 4, PART.mast)
    m.loft(rect(2.6, 2.6), yPar + 4, rect(0.7, 0.7), yTip, PART.mast)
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
// (P) Chrysler_Building_by_David_Shankbone_Retouched.jpg: tier widths above the base, the cross
//     and crown ring sizes, the crown's split between floors 61–66 and the arches.
const CHR_STOREY = (899 * FT) / 76
const chrysler: ModelSpec = {
  name: "Chrysler Building",
  roofM: 925 * FT,
  windows: { density: 1.0, grid: [4, CHR_STOREY, 0] },
  place: "box",
  build(m, fp) {
    const s = CHR_STOREY
    const hw = fp.w / 2, hd = fp.d / 2
    const south = (167 / 205) * fp.w // 42nd Street frontage, scaled to the footprint (W ratio)
    const site: P2[] = [[-hw, -hd], [hw, -hd], [-hw + south, hd], [-hw, hd]]
    m.footprint.push(site)
    m.prism(site, 0, 16 * s, PART.body)                     // floors 1–16 (W)
    const tier = (w: number, y0: number, y1: number) => m.prism(rect(w, w), y0, y1, PART.body)
    tier(52, 16 * s, 18 * s)                                // (P widths)
    tier(48, 18 * s, 23 * s)
    tier(44, 23 * s, 28 * s)
    tier(40, 28 * s, 31 * s)
    tier(34, 31 * s, 60 * s)                                // the shaft, 31st–60th (W floors)
    // Maltese-cross transition, floors 61–66 (P): two crossed boxes.
    const yC = 66 * s
    m.prism(rect(34, 20), 60 * s, yC, PART.body)
    m.prism(rect(20, 34), 60 * s, yC, PART.body)
    // Crown: seven concentric terraced rings (W count) shrinking like a dome (P sizes), each a
    // short wall and a sloped shoulder that steps in to the next ring; lighter tone (PART.crown).
    const yRoof = 925 * FT
    const rings = [14.5, 13.2, 11.6, 9.8, 7.8, 5.6, 3.4]
    const rh = (yRoof - yC) / rings.length
    rings.forEach((r, i) => {
      const y0 = yC + i * rh
      const next = rings[i + 1] ?? 1.4
      const sq = ngon(4, r * Math.SQRT2, 0, 0, Math.PI / 4)
      m.prism(sq, y0, y0 + rh * 0.55, PART.crown, { cap: false })
      m.loft(sq, y0 + rh * 0.55, ngon(4, next * Math.SQRT2, 0, 0, Math.PI / 4), y0 + rh, PART.crown)
    })
    // Needle: roof → 1,046 ft (W).
    m.pyramid(ngon(4, 1.4 * Math.SQRT2, 0, 0, Math.PI / 4), yRoof, 1046 * FT, PART.mast)
  },
}

// ── One Vanderbilt ──────────────────────────────────────────────────────────
// (W) "One Vanderbilt": lot 200 × 215 ft; roof 1,301 ft; spire 1,401 ft; observatory 1,020 ft;
//     main roof on the 60th floor, crown screens from there to just above the 66th floor; the
//     tower tapers in "four distinct shapes" with "pavilions" at different heights that taper to
//     the antenna; a wedge-shaped void at the base on Vanderbilt Avenue.
// (F) footprint 65.9 × 61.3 m matches the 215 × 200 ft lot.
// (P) One_Vanderbilt_from_Empire_State_Building.jpg: the four tapering volumes' plan sizes,
//     their top heights and slopes, and the crown's sloped faces.
const vanderbilt: ModelSpec = {
  name: "One Vanderbilt",
  roofM: 1301 * FT,
  windows: { density: 1.1 },
  place: "box",
  build(m, fp) {
    const W = fp.w, D = fp.d
    m.footprint.push(rect(W, D))
    const yRoof = 1301 * FT, yObs = 1020 * FT
    // Four nested, tapering volumes, each stepping in and ending in a sloped top (P).
    m.loft(rect(W, D), 0, rect(W * 0.9, D * 0.9, W * 0.03, D * 0.03), 105, PART.body)
    m.loft(rect(W * 0.86, D * 0.86, W * 0.04, D * 0.02), 105, rect(W * 0.78, D * 0.8, W * 0.06, D * 0.02), 215, PART.body)
    m.loft(rect(W * 0.72, D * 0.74, W * 0.05, 0), 215, rect(W * 0.64, D * 0.68, W * 0.05, 0), yObs, PART.body)
    m.loft(rect(W * 0.56, D * 0.6, W * 0.05, 0), yObs, rect(W * 0.4, D * 0.46, W * 0.05, 0), yRoof, PART.body)
    // Spire to 1,401 ft (W).
    m.loft(rect(2.2, 2.2, W * 0.05), yRoof, rect(0.6, 0.6, W * 0.05), 1401 * FT, PART.mast)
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
const p432: ModelSpec = {
  name: "432 Park Avenue",
  roofM: 1396 * FT,
  windows: { density: 1.1, grid: [(15 + 6 / 12) * FT, (15 + 6 / 12) * FT, 1] },
  place: "box",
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
    m.prism(tower, 0, 1396 * FT, PART.grid)
  },
}

// ── 270 Park Avenue (JPMorgan Chase) ────────────────────────────────────────
// (W) "270 Park Avenue (2025–present)": 1,388 ft; 60 floors; 24 massive columns carry the
//     building above an 80 ft lobby; above it, setbacks to the west and east taper to a
//     pinnacle, forming seven rectangular masses of varying sizes.
// (F) the matched footprint (113.1 × 51.9 m; its stored height, 213 m, is the demolished
//     Union Carbide building's) gives the plan.
// (P) 270_Park_Avenue_at_Night.jpg / 270_Park_Ave_in_2024.jpg: the lobby inset, the seven
//     masses' widths and heights, the vertical fins.
const jpmc: ModelSpec = {
  name: "270 Park Avenue",
  roofM: 1388 * FT,
  windows: { density: 1.0 },
  place: "box",
  build(m, fp) {
    const W = fp.w, D = fp.d
    m.footprint.push(rect(W, D))
    const yLobby = 80 * FT, yTop = 1388 * FT
    // Flared base: the lobby is set in, the fan columns spread out to the full plan (P inset).
    m.prism(rect(W * 0.8, D * 0.78), 0, yLobby * 0.35, PART.body, { cap: false })
    m.loft(rect(W * 0.8, D * 0.78), yLobby * 0.35, rect(W, D), yLobby, PART.body, { cap: false })
    // Seven masses (P): a tall centre flanked by three steps on each side (west and east).
    const steps: Array<[number, number, number]> = [
      // [x0 (fraction of W from the centre, west −), x1, top metres]
      [-0.5, 0.5, 150],
      [-0.42, 0.44, 235],
      [-0.33, 0.36, 300],
      [-0.22, 0.24, yTop - 25],
    ]
    let y = yLobby
    for (const [a, b, top] of steps) {
      const w = (b - a) * W, cx = ((a + b) / 2) * W
      m.prism(rect(w, D, cx), y, top, PART.fins)
      y = top
    }
    m.loft(rect(0.2 * W, D * 0.6, 0.01 * W), yTop - 25, rect(0.06 * W, D * 0.2, 0.01 * W), yTop, PART.fins)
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
  windows: { density: 1.3, grid: [4, (285 * FT) / 20, 0] },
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
