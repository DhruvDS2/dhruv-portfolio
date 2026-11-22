// Ride geometry (lane T2): one continuous polyline for a TravelPath, on the subway ribbons. Pure,
// no three.js (types only from SubwayLines).
//
//   snap      every leg is resampled every SAMPLE_M and each sample snapped onto its own route's
//             ribbon centre line (buildRoutePaths: the bundled, corner-rounded line the ribbon is
//             drawn from), with that route's lane offset. So the lead light sits in its own
//             coloured lane, also through the ribbons' rounded corners, where the raw GTFS polyline
//             (travel.json) runs up to ~30 m outside the curve.
//   bridges   a transfer joins leg k's last sample to leg k+1's first with a straight walk (0 m
//             inside one station, 93–293 m between parent stations: t1-to-i contract note 1).
//   heading   the direction of travel, unwrapped and smoothed with a triangular kernel ±HEADING_HALF_M
//             of arc length, so the camera yaw turns through curves and the real U-turns (Experience →
//             Say hi turns at Chambers St) instead of snapping.
import type { TravelLeg, TravelPath } from "../types"
import type { RoutePath } from "../scene/SubwayLines"
import { PROJECT_LEG_ROUTE } from "./data"

export const SAMPLE_M = 10
export const SNAP_M = 60          // a sample farther than this from its route's ribbon keeps its raw GTFS point
const STICKY_M = 8                // keep the previous fragment unless another one is this much closer (no zig-zag)
export const HEADING_HALF_M = 250
/** The ribbon the project-line leg rides on: the line is cut from the R train's Broadway shape (projectLine/path.ts). */
export const PROJECT_TRACK_ROUTE = "R"

/** The subway ribbons' centre lines (SubwayLines buildRoutePaths) + route id → ribbon rank. */
export interface RideTrack {
  paths: readonly RoutePath[]
  rankOf(routeId: string): number   // −1 if the route has no ribbon
}

export interface RideGeometry {
  n: number
  x: Float64Array; z: Float64Array        // samples, scene metres (L1, y = 0)
  s: Float64Array                         // cumulative arc length (m)
  heading: Float64Array                   // smoothed direction of travel, radians (atan2(dz, dx)), unwrapped
  lane: Float32Array                      // ribbon lane offset at the sample, lane units …
  tx: Float32Array; tz: Float32Array      // … along the right-hand normal of this ribbon direction
  /** Per leg: its arc-length window on the polyline and its ribbon rank (−1: none). */
  legs: { s0: number; s1: number; rank: number }[]
  length: number
}

/** The ribbon a leg rides on: its own route, or the R under Broadway for the project line. */
export const trackRoute = (leg: TravelLeg) => (leg.routeId === PROJECT_LEG_ROUTE ? PROJECT_TRACK_ROUTE : leg.routeId)

type P2 = readonly [number, number]

function densify(pts: readonly P2[], step: number): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    if (i > 0) {
      const q = out[out.length - 1]
      const len = Math.hypot(p[0] - q[0], p[1] - q[1])
      if (len < 0.05) continue
      const n = Math.ceil(len / step)
      for (let k = 1; k < n; k++) out.push([q[0] + ((p[0] - q[0]) * k) / n, q[1] + ((p[1] - q[1]) * k) / n])
    }
    out.push([p[0], p[1]])
  }
  return out
}

// Spatial hash over one route's ribbon segments.
const CELL = 100
interface SegIndex { cells: Map<number, number[]>; segs: { p: RoutePath; i: number }[] }
const key = (ix: number, iz: number) => (ix + 4096) * 8192 + (iz + 4096)
const segCache = new WeakMap<readonly RoutePath[], Map<number, SegIndex>>()
function segIndex(track: RideTrack, rank: number): SegIndex {
  let byRank = segCache.get(track.paths)
  if (!byRank) { byRank = new Map(); segCache.set(track.paths, byRank) }
  let idx = byRank.get(rank)
  if (idx) return idx
  idx = { cells: new Map(), segs: [] }
  for (const p of track.paths) {
    if (p.rank !== rank) continue
    for (let i = 0; i < p.x.length - 1; i++) {
      const id = idx.segs.length
      idx.segs.push({ p, i })
      const x0 = Math.floor(Math.min(p.x[i], p.x[i + 1]) / CELL), x1 = Math.floor(Math.max(p.x[i], p.x[i + 1]) / CELL)
      const z0 = Math.floor(Math.min(p.z[i], p.z[i + 1]) / CELL), z1 = Math.floor(Math.max(p.z[i], p.z[i + 1]) / CELL)
      for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
        const k = key(ix, iz), c = idx.cells.get(k)
        if (c) c.push(id); else idx.cells.set(k, [id])
      }
    }
  }
  byRank.set(rank, idx)
  return idx
}

interface Snap { d: number; x: number; z: number; lane: number; tx: number; tz: number; path: RoutePath | null }
function snapTo(idx: SegIndex, x: number, z: number, prefer: RoutePath | null, out: Snap): Snap {
  out.d = Infinity; out.path = null
  let pref = Infinity
  const prefSnap = { x: 0, z: 0, lane: 0, tx: 1, tz: 0 }
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL)
  for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
    const c = idx.cells.get(key(ix, iz))
    if (!c) continue
    for (const id of c) {
      const { p, i } = idx.segs[id]
      const ax = p.x[i], az = p.z[i], dx = p.x[i + 1] - ax, dz = p.z[i + 1] - az
      const L2 = dx * dx + dz * dz
      const t = L2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / L2)) : 0
      const px = ax + t * dx, pz = az + t * dz, d = Math.hypot(px - x, pz - z)
      const L = Math.sqrt(L2) || 1
      const lane = p.lane[i] + (p.lane[i + 1] - p.lane[i]) * t
      if (d < out.d) { out.d = d; out.x = px; out.z = pz; out.lane = lane; out.tx = dx / L; out.tz = dz / L; out.path = p }
      if (p === prefer && d < pref) { pref = d; prefSnap.x = px; prefSnap.z = pz; prefSnap.lane = lane; prefSnap.tx = dx / L; prefSnap.tz = dz / L }
    }
  }
  if (prefer && pref <= SNAP_M && pref <= out.d + STICKY_M) {
    out.d = pref; out.x = prefSnap.x; out.z = prefSnap.z; out.lane = prefSnap.lane; out.tx = prefSnap.tx; out.tz = prefSnap.tz; out.path = prefer
  }
  return out
}

const geomCache = new WeakMap<TravelPath, { track: RideTrack | null; geom: RideGeometry }>()

/** The ride polyline of `path` (cached per path object and track). `track` null → raw GTFS points, lane 0. */
export function rideGeometry(path: TravelPath, track: RideTrack | null): RideGeometry {
  const hit = geomCache.get(path)
  if (hit && hit.track === track) return hit.geom
  const X: number[] = [], Z: number[] = [], LANE: number[] = [], TX: number[] = [], TZ: number[] = []
  const legStart: number[] = [], legEnd: number[] = [], ranks: number[] = []
  const snap: Snap = { d: 0, x: 0, z: 0, lane: 0, tx: 1, tz: 0, path: null }
  const push = (x: number, z: number, lane: number, tx: number, tz: number) => { X.push(x); Z.push(z); LANE.push(lane); TX.push(tx); TZ.push(tz) }

  path.legs.forEach((leg, k) => {
    const rank = track ? track.rankOf(trackRoute(leg)) : -1
    const idx = track && rank >= 0 ? segIndex(track, rank) : null
    const pts = densify(leg.points, SAMPLE_M)
    const legX: number[] = [], legZ: number[] = [], legLane: number[] = [], legTX: number[] = [], legTZ: number[] = []
    let prefer: RoutePath | null = null
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i]
      const j = Math.min(pts.length - 1, i + 1), h = Math.max(0, i - 1)
      const rdx = pts[j][0] - pts[h][0], rdz = pts[j][1] - pts[h][1], rl = Math.hypot(rdx, rdz) || 1
      if (idx && snapTo(idx, x, z, prefer, snap).d <= SNAP_M) {
        prefer = snap.path
        legX.push(snap.x); legZ.push(snap.z); legLane.push(snap.lane); legTX.push(snap.tx); legTZ.push(snap.tz)
      } else {
        legX.push(x); legZ.push(z); legLane.push(legLane.length ? legLane[legLane.length - 1] : 0); legTX.push(rdx / rl); legTZ.push(rdz / rl)
      }
    }
    // Bridge (transfer walk) from the previous leg's end to this leg's start.
    if (k > 0 && X.length) {
      const bx = X[X.length - 1], bz = Z[Z.length - 1], ex = legX[0], ez = legZ[0]
      const len = Math.hypot(ex - bx, ez - bz), n = Math.floor(len / SAMPLE_M)
      const ux = len > 0 ? (ex - bx) / len : 1, uz = len > 0 ? (ez - bz) / len : 0
      for (let i = 1; i <= n; i++) {
        const t = i / (n + 1)
        push(bx + (ex - bx) * t, bz + (ez - bz) * t, 0, ux, uz)
      }
    }
    legStart.push(X.length)
    for (let i = 0; i < legX.length; i++) push(legX[i], legZ[i], legLane[i], legTX[i], legTZ[i])
    legEnd.push(X.length - 1)
    ranks.push(rank)
  })

  const n = X.length
  const x = Float64Array.from(X), z = Float64Array.from(Z), s = new Float64Array(n)
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1])

  // Raw heading per sample (forward difference; zero-length steps inherit), unwrapped.
  const raw = new Float64Array(n)
  let last = 0, have = false
  for (let i = 0; i < n; i++) {
    const a = i < n - 1 ? i : i - 1, b = a + 1
    const dx = b < n ? x[b] - x[a] : 0, dz = b < n ? z[b] - z[a] : 0
    let h = Math.hypot(dx, dz) > 1e-3 ? Math.atan2(dz, dx) : NaN
    if (Number.isNaN(h)) h = have ? last : 0
    else if (have) { while (h - last > Math.PI) h -= 2 * Math.PI; while (h - last < -Math.PI) h += 2 * Math.PI }
    raw[i] = h; last = h; have = true
  }
  // Back-fill a leading run that inherited the placeholder 0 before the first real direction.
  for (let i = 0; i < n; i++) {
    const a = i < n - 1 ? i : i - 1
    if (a + 1 < n && Math.hypot(x[a + 1] - x[a], z[a + 1] - z[a]) > 1e-3) { for (let j = 0; j < i; j++) raw[j] = raw[i]; break }
  }
  // Triangular kernel by arc length, each sample weighted by the length it stands for.
  const heading = new Float64Array(n)
  const W = HEADING_HALF_M
  let lo = 0, hi = 0
  for (let i = 0; i < n; i++) {
    while (lo < i && s[i] - s[lo] > W) lo++
    while (hi < n - 1 && s[hi + 1] - s[i] <= W) hi++
    let sw = 0, sh = 0
    for (let j = lo; j <= hi; j++) {
      const ds = 0.5 * ((j < n - 1 ? s[j + 1] : s[j]) - (j > 0 ? s[j - 1] : s[j])) + 1e-6
      const w = (1 - Math.abs(s[j] - s[i]) / W) * ds
      sw += w; sh += w * raw[j]
    }
    heading[i] = sw > 0 ? sh / sw : raw[i]
  }

  const geom: RideGeometry = {
    n, x, z, s, heading,
    lane: Float32Array.from(LANE), tx: Float32Array.from(TX), tz: Float32Array.from(TZ),
    legs: legStart.map((a, k) => ({ s0: s[a], s1: s[legEnd[k]], rank: ranks[k] })),
    length: n ? s[n - 1] : 0,
  }
  geomCache.set(path, { track, geom })
  return geom
}

export interface RideSample { x: number; z: number; heading: number; lane: number; tx: number; tz: number }

/** Interpolated sample at arc length `at` (clamped to the polyline). */
export function sampleRide(g: RideGeometry, at: number, out: RideSample): RideSample {
  const { s, n } = g
  if (n === 0) { out.x = out.z = out.heading = out.lane = 0; out.tx = 1; out.tz = 0; return out }
  if (n === 1 || at <= 0) return fill(g, 0, 0, out)
  if (at >= g.length) return fill(g, n - 2, 1, out)
  let lo = 0, hi = n - 2
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m] <= at) lo = m; else hi = m - 1 }
  const seg = s[lo + 1] - s[lo]
  return fill(g, lo, seg > 0 ? (at - s[lo]) / seg : 0, out)
}
function fill(g: RideGeometry, i: number, t: number, out: RideSample): RideSample {
  const j = Math.min(g.n - 1, i + 1)
  out.x = g.x[i] + (g.x[j] - g.x[i]) * t
  out.z = g.z[i] + (g.z[j] - g.z[i]) * t
  out.heading = g.heading[i] + (g.heading[j] - g.heading[i]) * t
  out.lane = g.lane[i] + (g.lane[j] - g.lane[i]) * t
  const tx = g.tx[i] + (g.tx[j] - g.tx[i]) * t, tz = g.tz[i] + (g.tz[j] - g.tz[i]) * t, l = Math.hypot(tx, tz) || 1
  out.tx = tx / l; out.tz = tz / l
  return out
}
