import { useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import type { SubwayRoute } from "../types"
import { COLORS } from "../constants"
import { project } from "../projection"
import { SUBWAY_BRIGHTNESS, SUBWAY_FADE_GLSL, srgbOf } from "./subwayStyle"

// All routes become ONE ribbon mesh (one draw call), bundled like
// docs/reference/dark-subway-map.png: routes that share a corridor run side by
// side in a stable order, each with a 1px dark gap (COLORS.lineGap) between lanes.
//
// Pipeline (runtime, once per subway.json, pure JS below):
//   1. Express variants fold into their parent line (6X→6, 7X→7, FX→F).
//   2. Each GTFS shape gets rounded corners (quadratic bends) and is densified.
//   3. Per route, overlapping shapes are deduplicated into fragments, all running
//      the same way.
//   4. Routes that share track get a common direction (max spanning forest over
//      "runs alongside" counts), so "left" means the same thing for every route
//      in a corridor and lanes never swap sides.
//   5. At every vertex: which other routes run alongside (soft weight by lateral
//      distance and angle) → a lane slot from ROUTE_ORDER, plus a small lateral
//      snap onto the corridor's shared centre line. Both are smoothed along the
//      path so merges and splits are gentle S-curves, not jumps.
//   6. Ribbons are extruded in SCREEN space in the vertex shader (constant pixel
//      width in every direction, miter joins + round end caps), with lane offsets
//      in pixels; the fragment shader paints the outer 1px as the dark gap.
//   7. Tone (subwayStyle.ts): route colours × SUBWAY_BRIGHTNESS, faded with
//      distance from the core toward the L1 background (opaque, so bundles never
//      darken where lanes overlap). The dark gap colour is never dimmed or faded.
//
// Widths are pixels at the DEFAULT zoom and grow with √(zoom / default zoom).
//
// Shared with the train lights (Trains.tsx, v1 part 4): buildRoutePaths() returns
// the exact centre lines + lane offsets the ribbon is drawn from (cached with the
// bundling pass, so it runs once), and ribbonWidth() is the width rule above.
//
// Ride dimming (lane T2, RIDE.otherLines): `dim` holds one level per route rank (1 = full).
// The fade toward the L1 background is multiplied by it, the same opaque mix as the distance
// fade, so a dimmed bundle never darkens where lanes overlap. All 1 outside a ride.

// ── bundling (pure) ──────────────────────────────────────────────────────────
type P2 = [number, number]

// Stable lane order inside a corridor (CITY-BUILD C2). Shuttles (GS 42 St, FS
// Franklin Av, H Rockaway Park) take the "S" slot; the Staten Island Railway (SI)
// never shares track, so it goes last. Unknown future ids sort after these.
export const ROUTE_ORDER = [
  "1", "2", "3", "4", "5", "6", "7", "A", "C", "E", "B", "D", "F", "M",
  "G", "J", "Z", "L", "N", "Q", "R", "W", "GS", "FS", "H", "SI",
] as const
// Express variants share their parent's track and colour, so they draw AS the
// parent line (the MTA map shows <6> as the 6, not as a fourth green lane).
export const ROUTE_ALIAS: Readonly<Record<string, string>> = { "6X": "6", "7X": "7", FX: "F" }

const DEG = Math.PI / 180
const CORNER_CUT = 100       // m: max distance a bend is rounded from its corner
const MAX_SEG = 20           // m: densify so lane offsets can vary smoothly
const DEDUPE_STEP = 60       // m: coarse resampling used only to find overlaps
const DEDUPE_DIST = 25       // m: same-route shapes closer than this are one track
const DEDUPE_COS = Math.cos(25 * DEG)
const BUNDLE_IN = 10         // m lateral: full lane weight (GTFS shared track is ≤ 4 m apart)
const BUNDLE_OUT = 30        // m lateral: zero weight (separate streets are ≥ 100 m apart)
const ANGLE_IN = 10 * DEG    // full weight below this angle between routes
const ANGLE_OUT = 20 * DEG   // zero above (Broadway crossing 7th / 6th Av is steeper)
const ALONG_MAX = MAX_SEG * 0.75
const SMOOTH_HALF = 150      // m: radius of the triangular smoothing kernel
const JOIN_DIST = 6          // m: a fragment end this close to its own route is a join, not a terminus
const CAP_SEGS = 10          // triangles per round end cap

export interface RibbonBuffers {
  position: Float32Array     // vec3 snapped centre line (y = 0)
  prev: Float32Array         // vec2 (x, z) previous centre (extrapolated at ends)
  next: Float32Array         // vec2 next centre
  lane: Float32Array         // lane offset in lane units (× spacing px in the shader)
  edge: Float32Array         // vec3 (side −1/0/1, capX, capY)
  route: Float32Array        // route rank (index into colors and ROUTE_ORDER)
  index: Uint32Array
  colors: string[]           // hex per rank
  ids: string[]              // route id per rank
  stats: { fragments: number; caps: number; vertices: number; triangles: number; conflicts: number; maxLanes: number; ms: number }
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

function roundCorners(pts: P2[]): P2[] {
  if (pts.length < 3) return pts.slice()
  const out: P2[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1]
    const l1 = Math.hypot(ax - bx, az - bz), l2 = Math.hypot(cx - bx, cz - bz)
    if (l1 < 1e-6 || l2 < 1e-6) continue
    const u1x = (ax - bx) / l1, u1z = (az - bz) / l1, u2x = (cx - bx) / l2, u2z = (cz - bz) / l2
    const turn = Math.acos(clamp(-(u1x * u2x + u1z * u2z), -1, 1))
    if (turn < 3 * DEG) { out.push(pts[i]); continue }
    const r = Math.min(CORNER_CUT, l1 * 0.5, l2 * 0.5)
    const p0x = bx + u1x * r, p0z = bz + u1z * r, p2x = bx + u2x * r, p2z = bz + u2z * r
    const steps = clamp(Math.ceil(turn / (10 * DEG)), 2, 10)
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t
      out.push([a * p0x + b * bx + c * p2x, a * p0z + b * bz + c * p2z])
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

function densify(pts: P2[], step: number): P2[] {
  const out: P2[] = []
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    if (i > 0) {
      const q = out[out.length - 1]
      const len = Math.hypot(p[0] - q[0], p[1] - q[1])
      if (len < 0.5) continue
      const n = Math.ceil(len / step)
      for (let k = 1; k < n; k++) out.push([q[0] + ((p[0] - q[0]) * k) / n, q[1] + ((p[1] - q[1]) * k) / n])
    }
    out.push(p)
  }
  return out
}

function tangents(pts: P2[]): P2[] {
  const n = pts.length
  const out: P2[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1
    out[i] = [dx / l, dz / l]
  }
  return out
}

function polyLength(pts: P2[]): number {
  let s = 0
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  return s
}

// Uniform-grid spatial hash. Cells are 2× the query radius, so the 2×2 block of
// cells nearest a point covers every neighbour within the radius; `cellsNear`
// fills `out` with their id lists (no per-candidate callbacks: this runs ~10⁵
// times on load).
class Grid {
  private cells = new Map<number, number[]>()
  private size: number
  constructor(radius: number) { this.size = radius * 2 }
  // Small-integer keys (±4096 cells) keep Map lookups on the fast path.
  private key(ix: number, iz: number) { return (ix + 4096) * 8192 + (iz + 4096) }
  add(x: number, z: number, id: number) {
    const k = this.key(Math.floor(x / this.size), Math.floor(z / this.size))
    const c = this.cells.get(k)
    if (c) c.push(id); else this.cells.set(k, [id])
  }
  cellsNear(x: number, z: number, out: number[][]): number {
    const ix = Math.floor(x / this.size - 0.5), iz = Math.floor(z / this.size - 0.5)
    let n = 0
    for (let dx = 0; dx <= 1; dx++) for (let dz = 0; dz <= 1; dz++) {
      const c = this.cells.get(this.key(ix + dx, iz + dz))
      if (c) out[n++] = c
    }
    return n
  }
}

function routeRank(id: string): number {
  const i = (ROUTE_ORDER as readonly string[]).indexOf(id)
  return i >= 0 ? i : ROUTE_ORDER.length
}

// Splits one route's shapes into non-overlapping fragments that all run the same
// way. Works on a coarse resampling (DEDUPE_STEP); fragments are densified later.
function dedupeRoute(shapes: P2[][]): P2[][] {
  const seen = new Set<string>()
  const uniq: { pts: P2[]; len: number }[] = []
  for (const s of shapes) {
    if (s.length < 2) continue
    const k = JSON.stringify(s), kr = JSON.stringify(s.slice().reverse())
    if (seen.has(k) || seen.has(kr)) continue
    seen.add(k)
    const pts = densify(s, DEDUPE_STEP)
    uniq.push({ pts, len: polyLength(pts) })
  }
  uniq.sort((a, b) => b.len - a.len)
  const grid = new Grid(Math.hypot(DEDUPE_DIST, DEDUPE_STEP * 0.6))
  const kx: number[] = [], kz: number[] = [], ktx: number[] = [], ktz: number[] = []
  const cells: number[][] = new Array(9)
  const frags: P2[][] = []
  for (const u of uniq) {
    let shape = u.pts
    let tan = tangents(shape)
    let dist = new Float64Array(shape.length)
    let score = 0
    const dots = new Float64Array(shape.length)
    const probe = (i: number) => {
      const x = shape[i][0], z = shape[i][1], tx = tan[i][0], tz = tan[i][1]
      let best = Infinity, bestDot = 0
      const nc = grid.cellsNear(x, z, cells)
      for (let c = 0; c < nc; c++) {
        const cell = cells[c]
        for (let j = 0; j < cell.length; j++) {
          const id = cell[j]
          const dot = tx * ktx[id] + tz * ktz[id]
          if (dot < DEDUPE_COS && dot > -DEDUPE_COS) continue
          const dx = kx[id] - x, dz = kz[id] - z
          const along = dx * ktx[id] + dz * ktz[id]
          if (along > DEDUPE_STEP * 0.6 || along < -DEDUPE_STEP * 0.6) continue
          const lat = dx * ktz[id] - dz * ktx[id], d = lat < 0 ? -lat : lat
          if (d < best) { best = d; bestDot = dot }
        }
      }
      dist[i] = best
      dots[i] = bestDot
    }
    // Probe every 3rd sample; fill the ones between only where coverage changes.
    const last = shape.length - 1
    for (let i = 0; i <= last; i += 3) probe(i)
    if (last % 3 !== 0) probe(last)
    for (let i = 0; i <= last; i++) {
      if (i % 3 === 0 || i === last) continue
      const a = i - (i % 3), b = Math.min(a + 3, last)
      if (dist[a] < DEDUPE_DIST * 0.5 && dist[b] < DEDUPE_DIST * 0.5 && dots[a] * dots[b] > 0) { dist[i] = Math.max(dist[a], dist[b]); dots[i] = dots[a] }
      else probe(i)
    }
    for (let i = 0; i <= last; i++) if (dist[i] < DEDUPE_DIST) score += dots[i] > 0 ? 1 : -1
    if (score < 0) { shape = shape.slice().reverse(); tan = tangents(shape); dist = dist.slice().reverse() }
    // Runs of uncovered samples, extended into the covered part until they touch
    // the kept track (so branches connect without a gap).
    let i = 0
    while (i < shape.length) {
      if (dist[i] < DEDUPE_DIST) { i++; continue }
      let a = i, b = i
      while (b + 1 < shape.length && dist[b + 1] >= DEDUPE_DIST) b++
      i = b + 1
      for (let k = 0; k < 8 && a > 0 && dist[a] > 2; k++) a--
      for (let k = 0; k < 8 && b < shape.length - 1 && dist[b] > 2; k++) b++
      if (b - a < 1) continue
      const frag = shape.slice(a, b + 1)
      const ft = tangents(frag)
      for (let k = 0; k < frag.length; k++) {
        const id = kx.length
        kx.push(frag[k][0]); kz.push(frag[k][1]); ktx.push(ft[k][0]); ktz.push(ft[k][1])
        grid.add(frag[k][0], frag[k][1], id)
      }
      frags.push(frag)
    }
  }
  return frags
}

// Everything the ribbon geometry and the train lights (Trains.tsx) share: per-route
// fragments with their snapped centre lines and lane offsets. Computed once per
// routes array (~130 ms) and cached, so <SubwayLines> and <Trains> reuse one pass.
interface Bundle {
  ids: string[]              // canonical route id per rank (ROUTE_ORDER)
  colors: string[]           // hex per rank
  frags: { route: number; pts: P2[] }[]
  centre: P2[][]             // per fragment: snapped centre line (the ribbon's centre)
  lane: Float32Array[]       // per fragment: lane offset per vertex, in lane units
  capEnds: number[][]        // per fragment: vertex indices that get a round end cap
  conflicts: number
  maxLanes: number
  ms: number
}
const bundles = new WeakMap<readonly SubwayRoute[], Bundle>()
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now())

function bundleRoutes(routes: readonly SubwayRoute[]): Bundle {
  const cached = bundles.get(routes)
  if (cached) return cached
  const t0 = now()

  // 1. Group shapes by canonical route id, ranked by ROUTE_ORDER.
  const byId = new Map<string, { color: string; shapes: P2[][] }>()
  for (const r of routes) {
    const id = ROUTE_ALIAS[r.id] ?? r.id
    let g = byId.get(id)
    if (!g) { g = { color: r.color, shapes: [] }; byId.set(id, g) }
    if (id === r.id) g.color = r.color
    for (const s of r.shapes) g.shapes.push(roundCorners(s))
  }
  const ids = [...byId.keys()].sort((a, b) => routeRank(a) - routeRank(b) || a.localeCompare(b))
  const colors = ids.map(id => byId.get(id)!.color)
  const R = ids.length

  // 2. Per-route fragments, densified for smooth lane offsets.
  let frags: { route: number; pts: P2[] }[] = []
  ids.forEach((id, rank) => {
    for (const raw of dedupeRoute(byId.get(id)!.shapes)) {
      const pts = densify(raw, MAX_SEG)
      if (pts.length >= 2) frags.push({ route: rank, pts })
    }
  })

  // Flat sample arrays + grid over all fragments.
  const index = () => {
    let n = 0
    for (const f of frags) n += f.pts.length
    const X = new Float64Array(n), Z = new Float64Array(n), TX = new Float64Array(n), TZ = new Float64Array(n)
    const RT = new Int32Array(n)
    const grid = new Grid(Math.hypot(BUNDLE_OUT, ALONG_MAX))
    const start: number[] = []
    let o = 0
    for (const f of frags) {
      start.push(o)
      const tn = tangents(f.pts)
      for (let k = 0; k < f.pts.length; k++, o++) {
        grid.add(f.pts[k][0], f.pts[k][1], o)
        X[o] = f.pts[k][0]; Z[o] = f.pts[k][1]; TX[o] = tn[k][0]; TZ[o] = tn[k][1]; RT[o] = f.route
      }
    }
    return { X, Z, TX, TZ, RT, grid, start, n }
  }

  // Best sample of every other route alongside sample i (at most one per route),
  // written into hitW/hitLat/hitDot (indexed by route rank); returns touched ranks.
  const hitW = new Float64Array(R), hitLat = new Float64Array(R), hitDot = new Float64Array(R)
  const touched: number[] = []
  const cells: number[][] = new Array(9)
  const cosIn = Math.cos(ANGLE_IN), cosOut = Math.cos(ANGLE_OUT)
  const alongside = (S: ReturnType<typeof index>, i: number, strictIn: boolean): number => {
    for (const q of touched) hitW[q] = -1
    touched.length = 0
    const x = S.X[i], z = S.Z[i], tx = S.TX[i], tz = S.TZ[i], self = S.RT[i]
    const nx = tz, nz = -tx // left normal (scene XZ)
    const maxLat = strictIn ? BUNDLE_IN : BUNDLE_OUT, minCos = strictIn ? cosIn : cosOut
    const nc = S.grid.cellsNear(x, z, cells)
    for (let c = 0; c < nc; c++) {
      const cell = cells[c]
      for (let j = 0; j < cell.length; j++) {
        const id = cell[j]
        const q = S.RT[id]
        if (q === self) continue
        const dx = S.X[id] - x, dz = S.Z[id] - z
        const along = dx * tx + dz * tz
        if (along > ALONG_MAX || along < -ALONG_MAX) continue
        const lat = dx * nx + dz * nz, ad = lat < 0 ? -lat : lat
        if (ad >= maxLat) continue
        const dot = tx * S.TX[id] + tz * S.TZ[id], ac = dot < 0 ? -dot : dot
        if (ac < minCos) continue
        const ang = Math.acos(ac > 1 ? 1 : ac)
        const wd = ad <= BUNDLE_IN ? 1 : 1 - (ad - BUNDLE_IN) / (BUNDLE_OUT - BUNDLE_IN)
        const wa = ang <= ANGLE_IN ? 1 : 1 - (ang - ANGLE_IN) / (ANGLE_OUT - ANGLE_IN)
        const w = wd * wa
        if (!(hitW[q] >= 0)) { touched.push(q); hitW[q] = w; hitLat[q] = lat; hitDot[q] = dot }
        else if (w > hitW[q] || (w === hitW[q] && ad < Math.abs(hitLat[q]))) { hitW[q] = w; hitLat[q] = lat; hitDot[q] = dot }
      }
    }
    return touched.length
  }
  hitW.fill(-1)

  // 3. A common direction for routes that share track: count "same way" vs
  //    "opposite way" samples per route pair, then a max spanning forest.
  let S = index()
  const rel: number[][] = Array.from({ length: R }, () => new Array<number>(R).fill(0))
  for (let i = 0; i < S.n; i += 4) {
    alongside(S, i, true)
    for (const q of touched) rel[S.RT[i]][q] += hitDot[q] > 0 ? 1 : -1
  }
  const sign = new Array<number>(R).fill(0)
  for (let root = 0; root < R; root++) {
    if (sign[root] !== 0) continue
    sign[root] = 1
    const comp = [root]
    for (;;) { // Prim: strongest relation from the tree to a new route
      let best = 0, bq = -1, bs = 1
      for (const a of comp) for (let q = 0; q < R; q++) {
        if (sign[q] !== 0) continue
        const v = rel[a][q] + rel[q][a]
        if (Math.abs(v) > best) { best = Math.abs(v); bq = q; bs = sign[a] * Math.sign(v) }
      }
      if (bq < 0) break
      sign[bq] = bs
      comp.push(bq)
    }
    // Point the component's net direction north (−z), so lane 0 sits on the west.
    let net = 0
    for (const f of frags) if (comp.includes(f.route)) net += sign[f.route] * (f.pts[f.pts.length - 1][1] - f.pts[0][1])
    if (net > 0) for (const q of comp) sign[q] = -sign[q]
  }
  frags = frags.map(f => (sign[f.route] < 0 ? { route: f.route, pts: f.pts.slice().reverse() } : f))
  S = index()

  // 4. Lane slot + lateral snap per vertex.
  let conflicts = 0, maxLanes = 1
  const laneRaw = new Float32Array(S.n), shiftRaw = new Float32Array(S.n)
  for (let i = 0; i < S.n; i++) {
    const self = S.RT[i]
    alongside(S, i, false)
    let before = 0, total = 1, lat = 0, ref = self, refDot = 1
    for (const q of touched) {
      const w = hitW[q]
      if (w <= 0) continue
      total += w
      lat += w * hitLat[q]
      if (q < self) before += w
      if (q < ref && w >= 0.5) { ref = q; refDot = hitDot[q] }
    }
    const flip = refDot < 0 ? -1 : 1
    if (flip < 0) conflicts++
    if (Math.round(total) > maxLanes) maxLanes = Math.round(total)
    laneRaw[i] = (before + 0.5 - total / 2) * flip
    shiftRaw[i] = lat / total
  }

  // 5. Smooth lane + snap in SPACE, per route (triangular kernel, radius
  //    SMOOTH_HALF): every fragment of a route gets the same value at the same
  //    place, so fragment joins line up and merges/splits become gentle S-curves.
  //    Only same-direction samples count (a route crossing itself stays apart).
  const lane = new Float32Array(S.n), shift = new Float32Array(S.n)
  const routeGrids = Array.from({ length: R }, () => new Grid(SMOOTH_HALF))
  for (let i = 0; i < S.n; i++) routeGrids[S.RT[i]].add(S.X[i], S.Z[i], i)
  const sameRouteCos = Math.cos(45 * DEG)
  for (let i = 0; i < S.n; i++) {
    const x = S.X[i], z = S.Z[i], tx = S.TX[i], tz = S.TZ[i]
    let ws = 1, la = laneRaw[i], sh = shiftRaw[i]
    const nc = routeGrids[S.RT[i]].cellsNear(x, z, cells)
    for (let c = 0; c < nc; c++) {
      const cell = cells[c]
      for (let j = 0; j < cell.length; j++) {
        const id = cell[j]
        if (id === i || tx * S.TX[id] + tz * S.TZ[id] < sameRouteCos) continue
        const dx = S.X[id] - x, dz = S.Z[id] - z, d2 = dx * dx + dz * dz
        if (d2 >= SMOOTH_HALF * SMOOTH_HALF) continue
        const d = Math.sqrt(d2)
        const w = 1 - d / SMOOTH_HALF
        ws += w; la += w * laneRaw[id]; sh += w * shiftRaw[id]
      }
    }
    lane[i] = la / ws
    shift[i] = sh / ws
  }

  // Round caps only at real line ends: a fragment end that sits on another
  // fragment of the same route is a join and is already covered by it.
  const isJoin = (fi: number, k: number): boolean => {
    const i = S.start[fi] + k, x = S.X[i], z = S.Z[i]
    const s0 = S.start[fi], s1 = s0 + frags[fi].pts.length
    const nc = routeGrids[S.RT[i]].cellsNear(x, z, cells)
    for (let c = 0; c < nc; c++) for (const id of cells[c]) {
      if (id >= s0 && id < s1) continue
      if (Math.hypot(S.X[id] - x, S.Z[id] - z) <= JOIN_DIST) return true
    }
    return false
  }
  const capEnds = frags.map((f, fi) => [0, f.pts.length - 1].filter(k => !isJoin(fi, k)))

  // 6. Snapped centre lines (float64, exactly what the geometry is built from).
  const centre = frags.map((f, fi) => {
    const s0 = S.start[fi]
    return f.pts.map((p, k): P2 => {
      const tx = S.TX[s0 + k], tz = S.TZ[s0 + k], sh = shift[s0 + k]
      return [p[0] + tz * sh, p[1] - tx * sh]
    })
  })
  const laneOf = frags.map((f, fi) => lane.subarray(S.start[fi], S.start[fi] + f.pts.length))

  const b: Bundle = { ids, colors, frags, centre, lane: laneOf, capEnds, conflicts, maxLanes, ms: Math.round(now() - t0) }
  bundles.set(routes, b)
  return b
}

// ── path data (shared with Trains.tsx) ──────────────────────────────────────
/**
 * One ribbon fragment as a polyline: exactly the centre line and lane offsets the
 * ribbon is drawn from. A point at arc length s sits at the interpolated (x, z),
 * pushed sideways in SCREEN space by `lane × (core + gap) × scale` px along the
 * right-hand normal of the path direction (increasing s) — see ribbonWidth().
 */
export interface RoutePath {
  id: string                 // canonical route id (6X/7X/FX fold into 6/7/F)
  rank: number               // index into ROUTE_ORDER-sorted ids / colours
  color: string              // MTA hex
  primary: boolean           // the route's longest GTFS shape, whole (dedupe keeps the first, longest shape intact)
  x: Float64Array            // snapped centre line, scene units (L1, y = 0)
  z: Float64Array
  lane: Float32Array         // lane offset per vertex, in lane units
  s: Float64Array            // cumulative arc length from vertex 0 (m)
  length: number             // total arc length (m)
}
export interface RoutePaths { ids: string[]; colors: string[]; paths: RoutePath[] }

const pathCache = new WeakMap<readonly SubwayRoute[], RoutePaths>()
export function buildRoutePaths(routes: readonly SubwayRoute[]): RoutePaths {
  const cached = pathCache.get(routes)
  if (cached) return cached
  const b = bundleRoutes(routes)
  const seen = new Set<number>()
  const paths = b.frags.map((f, fi): RoutePath => {
    const c = b.centre[fi], n = c.length
    const x = new Float64Array(n), z = new Float64Array(n), s = new Float64Array(n)
    for (let k = 0; k < n; k++) {
      x[k] = c[k][0]; z[k] = c[k][1]
      if (k > 0) s[k] = s[k - 1] + Math.hypot(x[k] - x[k - 1], z[k] - z[k - 1])
    }
    const primary = !seen.has(f.route)
    seen.add(f.route)
    return { id: b.ids[f.route], rank: f.route, color: b.colors[f.route], primary, x, z, lane: b.lane[fi], s, length: s[n - 1] }
  })
  const out = { ids: b.ids, colors: b.colors, paths }
  pathCache.set(routes, out)
  return out
}

export function buildRibbons(routes: readonly SubwayRoute[]): RibbonBuffers {
  const t0 = now()
  const { ids, colors, frags, centre, lane: laneOf, capEnds, conflicts, maxLanes, ms } = bundleRoutes(routes)

  // 7. Geometry: 3 vertices per sample (left, centre, right) + round end caps.
  let nv = 0, ni = 0
  frags.forEach((f, fi) => {
    nv += f.pts.length * 3 + capEnds[fi].length * (CAP_SEGS + 1)
    ni += (f.pts.length - 1) * 12 + capEnds[fi].length * CAP_SEGS * 3
  })
  const position = new Float32Array(nv * 3), prev = new Float32Array(nv * 2), next = new Float32Array(nv * 2)
  const laneA = new Float32Array(nv), edge = new Float32Array(nv * 3), routeA = new Float32Array(nv)
  const idx = new Uint32Array(ni)
  let v = 0, e = 0
  const put = (x: number, z: number, px: number, pz: number, qx: number, qz: number, ln: number, ex: number, ey: number, ez: number, rt: number) => {
    position[v * 3] = x; position[v * 3 + 1] = 0; position[v * 3 + 2] = z
    prev[v * 2] = px; prev[v * 2 + 1] = pz; next[v * 2] = qx; next[v * 2 + 1] = qz
    laneA[v] = ln; edge[v * 3] = ex; edge[v * 3 + 1] = ey; edge[v * 3 + 2] = ez; routeA[v] = rt
    return v++
  }
  frags.forEach((f, fi) => {
    const n = f.pts.length, P = centre[fi], lane = laneOf[fi]
    const prevOf = (k: number): P2 => (k > 0 ? P[k - 1] : [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]])
    const nextOf = (k: number): P2 => (k < n - 1 ? P[k + 1] : [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]])
    const base = v
    for (let k = 0; k < n; k++) {
      const [px, pz] = prevOf(k), [qx, qz] = nextOf(k), ln = lane[k]
      put(P[k][0], P[k][1], px, pz, qx, qz, ln, -1, 0, 0, f.route)
      put(P[k][0], P[k][1], px, pz, qx, qz, ln, 0, 0, 0, f.route)
      put(P[k][0], P[k][1], px, pz, qx, qz, ln, 1, 0, 0, f.route)
    }
    for (let k = 0; k < n - 1; k++) {
      const L0 = base + k * 3, C0 = L0 + 1, R0 = L0 + 2, L1 = L0 + 3, C1 = L0 + 4, R1 = L0 + 5
      idx.set([L0, C0, C1, L0, C1, L1, C0, R0, R1, C0, R1, C1], e)
      e += 12
    }
    for (const k of capEnds[fi]) {
      const [px, pz] = prevOf(k), [qx, qz] = nextOf(k), ln = lane[k]
      const c = put(P[k][0], P[k][1], px, pz, qx, qz, ln, 0, 0, 0, f.route)
      for (let j = 0; j < CAP_SEGS; j++) {
        const a = (j / CAP_SEGS) * Math.PI * 2
        put(P[k][0], P[k][1], px, pz, qx, qz, ln, 0, Math.cos(a), Math.sin(a), f.route)
      }
      for (let j = 0; j < CAP_SEGS; j++) { idx.set([c, c + 1 + j, c + 1 + ((j + 1) % CAP_SEGS)], e); e += 3 }
    }
  })

  return {
    position, prev, next, lane: laneA, edge, route: routeA, index: idx, colors, ids,
    stats: { fragments: frags.length, caps: capEnds.reduce((a, c) => a + c.length, 0), vertices: nv, triangles: ni / 3, conflicts, maxLanes, ms: ms + Math.round(now() - t0) },
  }
}
// ── end bundling ─────────────────────────────────────────────────────────────

const CORE_PX = 2.625        // ribbon colour width at the default zoom (desktop; v1 part 1: 3.5 → −25%)
const GAP_PX = 1             // dark gap between bundled lanes (and casing on a lone line)
// Narrow canvases frame the city much smaller, so the colour core thins with
// √(width / 1440), floored at 0.6 (390px phone → 1.6px core). The gap stays 1px.
const REF_WIDTH_PX = 1440
const MIN_VIEWPORT_FACTOR = 0.6
const MAX_ROUTES = 32
// Depth lift of the topmost ribbon band (route rank 31, centre), in NDC × w; anything
// drawn ON the ribbons (train lights) lifts above this.
export const RIBBON_MAX_LIFT = 1.0e-4 + (MAX_ROUTES - 1) * 1.0e-5 + 5.0e-6

/** Screen widths of the ribbon this frame (px). Lanes sit `spacing` px apart. */
export interface RibbonWidth { scale: number; core: number; gap: number; spacing: number }
/**
 * The ribbon width rule, shared with Trains.tsx. zoomFactor = ortho zoom / default
 * zoom; canvasWidth in CSS px. Colour core = CORE_PX × √(canvasWidth / 1440)
 * (floored at 0.6), all widths × scale = √zoomFactor (clamped 0.7…3).
 */
export function ribbonWidth(zoomFactor: number, canvasWidth: number, out: RibbonWidth = { scale: 1, core: CORE_PX, gap: GAP_PX, spacing: CORE_PX + GAP_PX }): RibbonWidth {
  out.scale = clamp(Math.sqrt(zoomFactor), 0.7, 3)
  out.core = CORE_PX * clamp(Math.sqrt(canvasWidth / REF_WIDTH_PX), MIN_VIEWPORT_FACTOR, 1)
  out.gap = GAP_PX
  out.spacing = (out.core + out.gap) * out.scale
  return out
}

const vertexShader = /* glsl */ `
  attribute vec2 aPrev;
  attribute vec2 aNext;
  attribute float aLane;
  attribute vec3 aEdge;      // (side −1/0/1, capX, capY)
  attribute float aRoute;
  uniform vec2 uViewport;    // CSS px
  uniform float uScale;      // √(zoom / default zoom)
  uniform float uCore;       // px (already × viewport factor)
  uniform float uGap;        // px
  uniform float uLift;       // dev x-ray: extra NDC depth lift (0 in normal use)
  uniform vec3 uColors[${MAX_ROUTES}];   // sRGB, already × SUBWAY_BRIGHTNESS
  uniform float uDim[${MAX_ROUTES}];     // ride dimming per rank (1 = full strength)
  varying vec3 vColor;
  varying float vDist;
  varying float vFade;
  ${SUBWAY_FADE_GLSL}

  vec2 toPx(vec4 c) { return c.xy / c.w * 0.5 * uViewport; }

  void main() {
    mat4 mvp = projectionMatrix * modelViewMatrix;
    vec4 c = mvp * vec4(position, 1.0);
    vec2 sc = toPx(c);
    vec2 d0 = sc - toPx(mvp * vec4(aPrev.x, 0.0, aPrev.y, 1.0));
    vec2 d1 = toPx(mvp * vec4(aNext.x, 0.0, aNext.y, 1.0)) - sc;
    float l0 = length(d0), l1 = length(d1);
    d0 = l0 > 1e-5 ? d0 / l0 : (l1 > 1e-5 ? d1 / l1 : vec2(1.0, 0.0));
    d1 = l1 > 1e-5 ? d1 / l1 : d0;
    vec2 n0 = vec2(d0.y, -d0.x), n1 = vec2(d1.y, -d1.x);   // right-hand normals
    vec2 m = n0 + n1;
    float ml = length(m);
    m = ml > 1e-5 ? m / ml : n0;
    float miter = 1.0 / max(dot(m, n0), 0.5);               // miter limit 2×

    float halfCore = 0.5 * uCore * uScale;
    float halfAll = halfCore + uGap * uScale;
    float spacing = (uCore + uGap) * uScale;
    vec2 off = m * miter * (aLane * spacing + aEdge.x * halfAll) + aEdge.yz * halfAll;
    c.xy += off / (0.5 * uViewport) * c.w;

    // Depth: the subway sits just above the L1 plane; each route gets its own
    // depth band (crossings draw cleanly, never z-fight), and inside a band the
    // ribbon is a ridge (centre nearest) so a route's colour always wins over its
    // own dark edge where fragments overlap.
    float rho = abs(aEdge.x) + length(aEdge.yz);
    c.z -= (uLift + 1.0e-4 + aRoute * 1.0e-5 + (1.0 - rho) * 5.0e-6) * c.w;
    gl_Position = c;

    vColor = uColors[int(aRoute + 0.5)];
    vDist = aEdge.x + length(aEdge.yz);
    vFade = subwayFade((modelMatrix * vec4(position, 1.0)).xz) * uDim[int(aRoute + 0.5)];
  }
`
// sRGB in, sRGB out (no <colorspace_fragment>): the fade imitates the framebuffer's
// sRGB alpha blend, so it has to be computed in the same space.
const fragmentShader = /* glsl */ `
  uniform vec3 uGapColor;    // sRGB
  uniform float uCoreFrac;   // core half-width / total half-width
  varying vec3 vColor;
  varying float vDist;
  varying float vFade;
  ${SUBWAY_FADE_GLSL}
  void main() {
    float d = abs(vDist);
    float aa = fwidth(d);
    float t = smoothstep(uCoreFrac - aa * 0.5, uCoreFrac + aa * 0.5, d);
    gl_FragColor = vec4(mix(subwayFadeMix(vColor, vFade), uGapColor, t), 1.0);
  }
`

// Default zoom for the √zoom width rule. Prefers camera.userData.fitZoom if the
// camera rig publishes it (handoff c-to-a.md); otherwise re-captures the camera
// zoom on the first frame and whenever the rig reports the default view
// ("city:viewstate" with atDefault, fired on fit, resize and reset).
export function useDefaultZoom() {
  const base = useRef<number | null>(null)
  const recapture = useRef(true)
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ atDefault?: boolean }>).detail
      if (d?.atDefault) recapture.current = true
    }
    window.addEventListener("city:viewstate", on)
    return () => window.removeEventListener("city:viewstate", on)
  }, [])
  return (camera: THREE.Camera): number => {
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1
    const fit = (camera.userData as { fitZoom?: unknown }).fitZoom
    if (typeof fit === "number" && fit > 0) return fit
    if (recapture.current || base.current === null) { base.current = zoom; recapture.current = false }
    return base.current
  }
}

// Dev-only x-ray for the screenshot harness: `/?subwayXray=1` lifts the subway in
// front of the buildings so bundling can be checked where L2 towers cover L1.
export function devXray(): boolean {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return false
  return new URLSearchParams(window.location.search).get("subwayXray") === "1"
}

// Dev-only evidence probe for the screenshot harness: `/?subwayZoom=6` zooms the
// camera 6× toward Lexington Av / 51 St (or `&subwayAt=lon,lat`) by sending the
// same ctrl+wheel event a user would, through the camera rig's own handler.
function useDevZoomProbe() {
  const { camera, gl } = useThree()
  const probe = useRef<{ factor: number; at: P2; armedAt: number; done: boolean } | null>(null)
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return
    const q = new URLSearchParams(window.location.search)
    const factor = Number(q.get("subwayZoom"))
    if (!(factor > 1)) return
    const ll = (q.get("subwayAt") ?? "-73.9722,40.7575").split(",").map(Number)
    probe.current = { factor, at: [ll[0], ll[1]], armedAt: performance.now(), done: false }
    const rearm = (e: Event) => {
      const p = probe.current
      if (p && (e as CustomEvent<{ atDefault?: boolean }>).detail?.atDefault) { p.done = false; p.armedAt = performance.now() }
    }
    window.addEventListener("city:viewstate", rearm)
    return () => window.removeEventListener("city:viewstate", rearm)
  }, [])
  useFrame(() => {
    const p = probe.current
    if (!p || p.done || performance.now() - p.armedAt < 1200) return
    p.done = true
    const [x, z] = project(p.at[0], p.at[1])
    const ndc = new THREE.Vector3(x, 0, z).project(camera)
    const r = gl.domElement.getBoundingClientRect()
    gl.domElement.dispatchEvent(new WheelEvent("wheel", {
      deltaY: -Math.log(p.factor) / Math.log(1.0015), ctrlKey: true, bubbles: true, cancelable: true,
      clientX: r.left + ((ndc.x + 1) / 2) * r.width, clientY: r.top + ((1 - ndc.y) / 2) * r.height,
    }))
  })
}

export function SubwayLines({ routes, dim }: { routes: SubwayRoute[]; dim?: Float32Array }) {
  const ribbons = useMemo(() => buildRibbons(routes), [routes])
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.BufferAttribute(ribbons.position, 3))
    g.setAttribute("aPrev", new THREE.BufferAttribute(ribbons.prev, 2))
    g.setAttribute("aNext", new THREE.BufferAttribute(ribbons.next, 2))
    g.setAttribute("aLane", new THREE.BufferAttribute(ribbons.lane, 1))
    g.setAttribute("aEdge", new THREE.BufferAttribute(ribbons.edge, 3))
    g.setAttribute("aRoute", new THREE.BufferAttribute(ribbons.route, 1))
    g.setIndex(new THREE.BufferAttribute(ribbons.index, 1))
    return g
  }, [ribbons])
  const material = useMemo(() => {
    const colors = Array.from({ length: MAX_ROUTES }, (_, i) =>
      new THREE.Vector3(...srgbOf(ribbons.colors[i] ?? "#7C858C", SUBWAY_BRIGHTNESS))) // GTFS L/S grey (decision 29)
    return new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      side: THREE.DoubleSide,
      uniforms: {
        uViewport: { value: new THREE.Vector2(1, 1) },
        uScale: { value: 1 },
        uCore: { value: CORE_PX },
        uGap: { value: GAP_PX },
        uLift: { value: devXray() ? 0.5 : 0 },
        uCoreFrac: { value: (CORE_PX / 2) / (CORE_PX / 2 + GAP_PX) },
        uColors: { value: colors },
        uDim: { value: dim ?? new Float32Array(MAX_ROUTES).fill(1) },
        uGapColor: { value: new THREE.Vector3(...srgbOf(COLORS.lineGap)) },
      },
    })
  }, [ribbons, dim])
  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  const defaultZoom = useDefaultZoom()
  useDevZoomProbe()
  const width = useMemo(() => ribbonWidth(1, REF_WIDTH_PX), [])
  useFrame(({ camera, size }) => {
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1
    const u = material.uniforms
    const w = ribbonWidth(zoom / defaultZoom(camera), size.width, width)
    u.uViewport.value.set(size.width, size.height)
    u.uScale.value = w.scale
    u.uCore.value = w.core
    u.uCoreFrac.value = (w.core / 2) / (w.core / 2 + w.gap)
  })

  return <mesh geometry={geometry} material={material} frustumCulled={false} />
}
