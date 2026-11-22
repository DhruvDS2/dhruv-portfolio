// Geometry helpers for travel.mjs. Planar work happens in scene [x, z] metres from
// projection.mjs; real lengths are haversine on the unprojected lat/lon.
import { project } from "../projection.mjs"

const R_EARTH = 6371008.8 // mean Earth radius, metres (IUGG)
const RAD = Math.PI / 180

export function haversine(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * RAD, dLon = (lon2 - lon1) * RAD
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** A point carrying both its lat/lon and its scene position. */
export function geoPoint(lat, lon) {
  const [x, z] = project(lon, lat)
  return { lat, lon, x, z }
}

/** Haversine length of a geoPoint polyline. */
export function pathLength(pts) {
  let m = 0
  for (let i = 1; i < pts.length; i++) m += haversine(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon)
  return m
}

function closestOnSegment(px, pz, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz
  let t = L2 < 1e-12 ? 0 : ((px - a.x) * dx + (pz - a.z) * dz) / L2
  t = Math.max(0, Math.min(1, t))
  return { t, d: Math.hypot(a.x + t * dx - px, a.z + t * dz - pz) }
}

/**
 * Places every stop of a stopping pattern on its shape, in order: the nearest point on the
 * shape polyline (not just the nearest vertex: MTA shape vertices can be kilometres apart on
 * straight track), constrained to move forward along the shape. Dynamic programme over
 * (stop, segment) minimising the summed stop-to-shape distance, so a shape that passes near
 * a stop twice (loops, parallel tracks) still gets the in-order pass.
 * Returns per stop { j, t, d, lat, lon, x, z }: segment index, fraction along it, offset (m).
 */
export function locateStops(shape, stops) {
  const J = shape.length - 1
  if (J < 1) throw new Error("shape has fewer than 2 points")
  const rows = []
  let prev = null
  for (let i = 0; i < stops.length; i++) {
    const cost = new Float64Array(J), tt = new Float64Array(J), dd = new Float64Array(J), back = new Int32Array(J)
    let best = Infinity, bestJ = -1
    for (let j = 0; j < J; j++) {
      if (prev) { if (prev[j] < best) { best = prev[j]; bestJ = j } }
      const { t, d } = closestOnSegment(stops[i].x, stops[i].z, shape[j], shape[j + 1])
      tt[j] = t; dd[j] = d
      cost[j] = d + (prev ? best : 0); back[j] = bestJ
    }
    rows.push({ tt, dd, back })
    prev = cost
  }
  let j = 0
  for (let k = 1; k < J; k++) if (prev[k] < prev[j]) j = k
  const out = new Array(stops.length)
  for (let i = stops.length - 1; i >= 0; i--) {
    const { tt, dd, back } = rows[i], t = tt[j], a = shape[j], b = shape[j + 1]
    out[i] = {
      j, t, d: dd[j],
      lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon),
      x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z),
    }
    j = back[j]
  }
  return out
}

/** The shape between two located positions a → b (a not after b), endpoints included. */
export function sliceShape(shape, a, b) {
  const pts = [a]
  if (b.j > a.j || (b.j === a.j && b.t >= a.t)) for (let k = a.j + 1; k <= b.j; k++) pts.push(shape[k])
  pts.push(b)
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 1e-6)
}

/** Douglas–Peucker on scene [x, z] (same algorithm as build-subway.mjs); keeps both ends. */
export function dpSimplify(pts, tol) {
  if (pts.length < 3) return pts
  let maxD = 0, idx = 0
  const a = pts[0], b = pts[pts.length - 1]
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz)
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]
    const d = len < 1e-9 ? Math.hypot(p.x - a.x, p.z - a.z) : Math.abs(dx * (a.z - p.z) - (a.x - p.x) * dz) / len
    if (d > maxD) { maxD = d; idx = i }
  }
  if (maxD > tol) {
    const l = dpSimplify(pts.slice(0, idx + 1), tol)
    const r = dpSimplify(pts.slice(idx), tol)
    return [...l.slice(0, -1), ...r]
  }
  return [a, b]
}
