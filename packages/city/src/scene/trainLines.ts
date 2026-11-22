// Subway train lines (v1 part 4 logic, unchanged), pure: no three.js, no React. Moved out of
// Trains.tsx in part 6 (PERF-RUN item 2) so the subway loader worker can build them off the main
// thread (the station matching, `nearest()` over every path, was ~140 ms at 4× CPU in the commit
// that mounts the scene). Trains.tsx calls trainLines(subway): a cache hit when the worker built
// them (primeTrainLines, loaders.ts), else built here.
import type { Station, SubwayData } from "../types"
import { CORE_BOUNDS_LATLON, UNITS_PER_METRE } from "../constants"
import { project } from "../projection"
import { buildRoutePaths, type RoutePath } from "./subwayBundle"

export const TRAIN_M = 135              // train length at the default zoom (Dhruv: ~120–150 m)
const LOCAL_MPS = 120            // ≈ 15× a real local's average; a local crosses the core (59 St → South Ferry, 7.6 km) in ~70 s
const EXPRESS_FACTOR = 1.4
const EXPRESS = new Set(["2", "3", "4", "5", "A", "D", "Q"])
const SHUTTLES = new Set(["GS", "FS", "H"])   // one train each: their tracks are 0.7–4.5 km long
const LONG_ROUTE_M = 35000       // routes at least this long run 3 trains, the rest 2
const ACCEL_S = 1.5              // 0 → cruise (and back) in this many seconds
const DWELL_S = 0.5              // stop at a major station
const TERMINAL_S = 2             // turnaround at either end
const STOP_DIST_M = 40           // a station counts as on the path within this distance
const END_CLEAR_M = 150          // stops this close to a terminal merge into the turnaround
const COMPLEX_M = 400            // stations of one complex lie within this of each other

// Major interchanges (CITY-BUILD C3's list), where trains pause. Names exactly as in
// subway.json (GTFS stops.txt stop_name), checked 2026-11-21. A complex is every station
// with one of its names in the largest cluster (COMPLEX_M); that keeps the Manhattan
// Fulton St complex (229, 418, A38, M22) and drops G36 "Fulton St" on the G in Brooklyn.
// 74 St-Broadway (710, the 7) and Jackson Hts-Roosevelt Av (G14) are one complex, 24 m apart.
const MAJOR_STATIONS: readonly (readonly string[])[] = [
  ["Times Sq-42 St"],
  ["Grand Central-42 St"],
  ["14 St-Union Sq"],
  ["Fulton St"],
  ["Atlantic Av-Barclays Ctr"],
  ["59 St-Columbus Circle"],
  ["34 St-Herald Sq"],
  ["Jay St-MetroTech"],
  ["Court Sq", "Court Sq-23 St"],
  ["Jackson Hts-Roosevelt Av", "74 St-Broadway"],
]

export interface Leg { t0: number; dur: number; c0: number; c1: number; dir: number }
export interface Line {
  path: RoutePath
  v: number                      // cruise speed, m/s
  a: number                      // acceleration, m/s²
  legs: Leg[]                    // one round trip; c = train centre's arc length
  period: number                 // s
  stops: string[]                // matched major-station names (for the report/debug)
  passS: Float64Array            // arc lengths of entrance stations under the path (sorted)
  passIds: string[]
  trains: number                 // desktop count
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

// Distance from (x, z) to the path and the arc length of the closest point, if the
// path comes within maxD (else [Infinity, 0]).
function nearest(p: RoutePath, x: number, z: number, maxD: number): [number, number] {
  let best = maxD, bestS = 0, hit = false
  for (let i = 1; i < p.x.length; i++) {
    const ax = p.x[i - 1], az = p.z[i - 1]
    const reach = best + (p.s[i] - p.s[i - 1])   // no point of this segment can beat `best`
    if ((ax - x) * (ax - x) + (az - z) * (az - z) > reach * reach) continue
    const dx = p.x[i] - ax, dz = p.z[i] - az, l2 = dx * dx + dz * dz
    const t = l2 > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0
    const d = Math.hypot(ax + t * dx - x, az + t * dz - z)
    if (d <= best) { best = d; bestS = p.s[i - 1] + t * Math.sqrt(l2); hit = true }
  }
  return hit ? [best, bestS] : [Infinity, 0]
}

function bbox(p: RoutePath, pad: number) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < p.x.length; i++) {
    if (p.x[i] < x0) x0 = p.x[i]
    if (p.x[i] > x1) x1 = p.x[i]
    if (p.z[i] < z0) z0 = p.z[i]
    if (p.z[i] > z1) z1 = p.z[i]
  }
  return (x: number, z: number) => x >= x0 - pad && x <= x1 + pad && z >= z0 - pad && z <= z1 + pad
}

// The stations of each major complex (largest same-name cluster).
function majorComplexes(stations: readonly Station[]): { name: string; members: Station[] }[] {
  return MAJOR_STATIONS.map(names => {
    const named = stations.filter(s => names.includes(s.name))
    let members: Station[] = []
    for (const seed of named) {
      const near = named.filter(s => Math.hypot(s.x - seed.x, s.y - seed.y) <= COMPLEX_M)
      if (near.length > members.length) members = near
    }
    return { name: names[0], members }
  })
}

// Trapezoid speed profile over distance d: total time, and position + speed at time τ.
function moveTime(d: number, v: number, a: number): number {
  return d >= (v * v) / a ? d / v + v / a : 2 * Math.sqrt(d / a)
}

// The stations that get an entrance (Entrances.tsx entranceStations: the core box + 500 m).
// Repeated here so the worker doesn't import Entrances.tsx (three.js + React); loaders.ts checks
// the worker's count against Entrances' own list and rebuilds on the main thread if they differ.
const ENTRANCE_MARGIN_M = 500
export function entranceStationsLike(stations: readonly Station[]): Station[] {
  const [xW, zN] = project(CORE_BOUNDS_LATLON.west, CORE_BOUNDS_LATLON.north)
  const [xE, zS] = project(CORE_BOUNDS_LATLON.east, CORE_BOUNDS_LATLON.south)
  const m = ENTRANCE_MARGIN_M * UNITS_PER_METRE
  const box = { minX: Math.min(xW, xE) - m, maxX: Math.max(xW, xE) + m, minZ: Math.min(zN, zS) - m, maxZ: Math.max(zN, zS) + m }
  return stations.filter(s => s.x >= box.minX && s.x <= box.maxX && s.y >= box.minZ && s.y <= box.maxZ)
}

function buildLines(subway: SubwayData): Line[] {
  const { paths } = buildRoutePaths(subway.routes)
  const complexes = majorComplexes(subway.stations)
  const entrances = entranceStationsLike(subway.stations)
  const lines: Line[] = []
  for (const path of paths) {
    if (!path.primary) continue
    const lo = TRAIN_M / 2, hi = path.length - TRAIN_M / 2
    if (hi - lo < TRAIN_M) continue
    const inBox = bbox(path, STOP_DIST_M)

    // Major stops on this path: the closest member of each complex, if on the path.
    const stops: { s: number; name: string }[] = []
    for (const cx of complexes) {
      let best: [number, number] = [Infinity, 0]
      for (const st of cx.members) if (inBox(st.x, st.y)) {
        const n = nearest(path, st.x, st.y, STOP_DIST_M)
        if (n[0] < best[0]) best = n
      }
      if (best[0] <= STOP_DIST_M && best[1] - lo > END_CLEAR_M && hi - best[1] > END_CLEAR_M) stops.push({ s: best[1], name: cx.name })
    }
    stops.sort((p, q) => p.s - q.s)

    // One round trip: turnaround, out with stops, turnaround, back with stops.
    const v = LOCAL_MPS * (EXPRESS.has(path.id) ? EXPRESS_FACTOR : 1), a = v / ACCEL_S
    const cs = [lo, ...stops.map(s => s.s), hi]
    const legs: Leg[] = []
    let t = 0
    const dwell = (c: number, d: number, dir: number) => { legs.push({ t0: t, dur: d, c0: c, c1: c, dir }); t += d }
    const move = (c0: number, c1: number) => {
      const d = moveTime(Math.abs(c1 - c0), v, a)
      legs.push({ t0: t, dur: d, c0, c1, dir: Math.sign(c1 - c0) }); t += d
    }
    dwell(lo, TERMINAL_S, -1)
    for (let i = 1; i < cs.length; i++) { move(cs[i - 1], cs[i]); dwell(cs[i], i < cs.length - 1 ? DWELL_S : TERMINAL_S, 1) }
    for (let i = cs.length - 2; i >= 0; i--) { move(cs[i + 1], cs[i]); if (i > 0) dwell(cs[i], DWELL_S, -1) }

    // Entrance stations the path runs under (the entrance link).
    const pass: { s: number; id: string }[] = []
    for (const st of entrances) if (inBox(st.x, st.y)) {
      const [d, s] = nearest(path, st.x, st.y, STOP_DIST_M)
      if (d <= STOP_DIST_M) pass.push({ s, id: st.id })
    }
    pass.sort((p, q) => p.s - q.s)

    lines.push({
      path, v, a, legs, period: t, stops: stops.map(s => s.name),
      passS: Float64Array.from(pass.map(p => p.s)), passIds: pass.map(p => p.id),
      trains: SHUTTLES.has(path.id) ? 1 : path.length >= LONG_ROUTE_M ? 3 : 2,
    })
  }
  return lines
}

const lineCache = new WeakMap<SubwayData, Line[]>()
/** The train lines for this subway.json (cached; primed by the loader worker). */
export function trainLines(subway: SubwayData): Line[] {
  let l = lineCache.get(subway)
  if (!l) { l = buildLines(subway); lineCache.set(subway, l) }
  return l
}
export function primeTrainLines(subway: SubwayData, lines: Line[]) { lineCache.set(subway, lines) }
export { buildLines }
