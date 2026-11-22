// Project line geometry and station layout (zones v2, Lane C). Pure functions, no three.js.
//
// Broadway, from real data: the BMT Broadway line (R/W local, N/Q express) runs under
// Broadway from 34 St–Herald Sq to Canal St. The path is that stretch of their GTFS shape
// polylines in /data/subway.json (shared projection, scene units = metres, north = −z),
// cut at the stations named BROADWAY.from and BROADWAY.to. Verified against subway.json
// (Nov 21, 2026): "34 St-Herald Sq" is GTFS stop R17 (the BMT platform; D17 is the
// IND 6 Av one, 7.6 m off the R shape) and "Canal St" is R23 (the R/W Broadway platform;
// Q01, the N/Q Manhattan Bridge platform, is 160 m off the main R shapes). Nothing here is
// a hand-typed coordinate: change the data and the line follows.
import type { ProjectStation, SubwayData } from "../types"

export const BROADWAY = {
  /** Routes that run under Broadway between the two stations, in order of preference. */
  routes: ["R", "W", "N", "Q"] as readonly string[],
  from: "34 St-Herald Sq",   // north end (oldest project)
  to: "Canal St",            // south end (newest, toward Experience)
  /** A shape serves a station when it passes within this many metres of it. */
  serveM: 30,
  /** Corner rounding: quadratic bends of up to this radius (m), like the subway ribbons. */
  filletM: 120,
  filletSegs: 10,
} as const

/** Most featured projects that get a full marker and a resting label. */
export const FEATURED_MAX = 4

export interface LinePath {
  x: Float64Array          // scene x per vertex, north → south
  z: Float64Array          // scene z per vertex
  s: Float64Array          // cumulative arc length (m)
  length: number           // total arc length (m)
  source: { route: string; shape: number; from: string; to: string } // GTFS route, shape index, stop ids
}

type P2 = [number, number]

interface Nearest { d: number; seg: number; t: number; p: P2 }

function nearestOnPolyline(pts: readonly P2[], x: number, z: number): Nearest {
  let best: Nearest = { d: Infinity, seg: 0, t: 0, p: pts[0] }
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1]
    const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz
    const t = L > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / L)) : 0
    const px = ax + t * dx, pz = az + t * dz
    const d = Math.hypot(px - x, pz - z)
    if (d < best.d) best = { d, seg: i, t, p: [px, pz] }
  }
  return best
}

function polyLength(pts: readonly P2[]): number {
  let L = 0
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  return L
}

/** The sub-polyline of `pts` between two points on it, in the order a → b. */
function cut(pts: readonly P2[], a: Nearest, b: Nearest): P2[] {
  const fa = a.seg + a.t, fb = b.seg + b.t
  const [lo, hi, flip] = fa <= fb ? [a, b, false] : [b, a, true]
  const out: P2[] = [lo.p]
  for (let k = lo.seg + 1; k <= hi.seg; k++) out.push(pts[k])
  out.push(hi.p)
  // Drop coincident points (a cut that lands on a vertex).
  const clean = out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 0.5)
  return flip ? clean.reverse() : clean
}

/** Rounds each interior corner with a quadratic bend (radius ≤ filletM, ≤ 45% of either leg). */
function roundCorners(pts: readonly P2[], r: number, segs: number): P2[] {
  if (pts.length < 3) return pts.slice()
  const out: P2[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, pz] = pts[i - 1], [cx, cz] = pts[i], [nx, nz] = pts[i + 1]
    const l0 = Math.hypot(cx - px, cz - pz), l1 = Math.hypot(nx - cx, nz - cz)
    const rr = Math.min(r, 0.45 * l0, 0.45 * l1)
    if (rr < 1) { out.push(pts[i]); continue }
    const a: P2 = [cx + ((px - cx) / l0) * rr, cz + ((pz - cz) / l0) * rr]
    const b: P2 = [cx + ((nx - cx) / l1) * rr, cz + ((nz - cz) / l1) * rr]
    for (let k = 0; k <= segs; k++) {
      const t = k / segs, u = 1 - t
      out.push([u * u * a[0] + 2 * u * t * cx + t * t * b[0], u * u * a[1] + 2 * u * t * cz + t * t * b[1]])
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

/**
 * Broadway from Herald Sq to Canal St, from the first route in BROADWAY.routes that has a
 * shape serving both stations. Among that route's shapes the shortest cut wins (a shape
 * that detours through another platform, e.g. the late-night Canal St loop, is longer).
 * Returns null if the data has no such shape.
 */
export function broadwayPath(subway: SubwayData): LinePath | null {
  const fromSt = subway.stations.filter(s => s.name === BROADWAY.from)
  const toSt = subway.stations.filter(s => s.name === BROADWAY.to)
  if (!fromSt.length || !toSt.length) return null

  for (const routeId of BROADWAY.routes) {
    const route = subway.routes.find(r => r.id === routeId)
    if (!route) continue
    let best: { pts: P2[]; len: number; shape: number; from: string; to: string } | null = null
    route.shapes.forEach((shape, si) => {
      if (shape.length < 2) return
      const pick = (cands: typeof fromSt) => {
        let hit: { n: Nearest; id: string } | null = null
        for (const st of cands) {
          const n = nearestOnPolyline(shape, st.x, st.y)
          if (!hit || n.d < hit.n.d) hit = { n, id: st.id }
        }
        return hit
      }
      const a = pick(fromSt), b = pick(toSt)
      if (!a || !b || a.n.d > BROADWAY.serveM || b.n.d > BROADWAY.serveM) return
      const pts = cut(shape, a.n, b.n)
      const len = polyLength(pts)
      if (pts.length >= 2 && (!best || len < best.len)) best = { pts, len, shape: si, from: a.id, to: b.id }
    })
    if (!best) continue
    const found: { pts: P2[]; shape: number; from: string; to: string } = best
    const pts = roundCorners(found.pts, BROADWAY.filletM, BROADWAY.filletSegs)
    const n = pts.length
    const x = new Float64Array(n), z = new Float64Array(n), s = new Float64Array(n)
    for (let k = 0; k < n; k++) {
      x[k] = pts[k][0]; z[k] = pts[k][1]
      if (k > 0) s[k] = s[k - 1] + Math.hypot(x[k] - x[k - 1], z[k] - z[k - 1])
    }
    return { x, z, s, length: s[n - 1], source: { route: routeId, shape: found.shape, from: found.from, to: found.to } }
  }
  return null
}

/** Point and unit tangent at arc length `at` (clamped to the path). */
export function pointAt(path: LinePath, at: number): { x: number; z: number; tx: number; tz: number } {
  const { x, z, s } = path
  const n = s.length
  const d = Math.min(path.length, Math.max(0, at))
  let i = 0
  while (i < n - 2 && s[i + 1] < d) i++
  const seg = s[i + 1] - s[i]
  const t = seg > 0 ? (d - s[i]) / seg : 0
  const dx = x[i + 1] - x[i], dz = z[i + 1] - z[i], L = Math.hypot(dx, dz) || 1
  return { x: x[i] + t * dx, z: z[i] + t * dz, tx: dx / L, tz: dz / L }
}

// ── Stations ────────────────────────────────────────────────────────────────

const YEAR_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

/** A date is "dated" only when it is YYYY-MM; "[PLACEHOLDER]" and anything else count as undated. */
export function dateKey(date: string | undefined): string | null {
  return date && YEAR_MONTH.test(date) ? date : null
}

/**
 * Line order: dated projects oldest → newest (north → south), then undated ones; ties and
 * the undated keep the caller's order (content order). Featured: the first FEATURED_MAX
 * projects flagged `featured`, in the caller's order.
 */
export function orderStations(projects: readonly ProjectStation[]): { project: ProjectStation; featured: boolean }[] {
  let left = FEATURED_MAX
  const tagged = projects.map((p, i) => {
    const featured = !!p.featured && left > 0
    if (featured) left--
    return { project: p, featured, i, key: dateKey(p.date) }
  })
  tagged.sort((a, b) => {
    if (a.key && b.key) return a.key < b.key ? -1 : a.key > b.key ? 1 : a.i - b.i
    if (a.key) return -1
    if (b.key) return 1
    return a.i - b.i
  })
  return tagged.map(({ project, featured }) => ({ project, featured }))
}

export interface StationLayout {
  slug: string
  name: string
  featured: boolean
  s: number                // arc length from Herald Sq (m)
  x: number; z: number     // L2-local scene position (street level, y = 0)
  tx: number; tz: number   // unit tangent of the line here (north → south)
}

/**
 * Evenly spaced by arc length: station k of N sits at L × (k + ½) / N, so the line runs
 * half a spacing past the first and last stations. Adding a project re-spaces them all.
 */
export function layoutStations(projects: readonly ProjectStation[], path: LinePath): StationLayout[] {
  const ordered = orderStations(projects)
  const N = ordered.length
  return ordered.map(({ project, featured }, k) => {
    const s = (path.length * (k + 0.5)) / N
    const p = pointAt(path, s)
    return { slug: project.slug, name: project.name, featured, s, x: p.x, z: p.z, tx: p.tx, tz: p.tz }
  })
}
