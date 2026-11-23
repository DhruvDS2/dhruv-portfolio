import { project } from "../projection"

// Manhattan's outline as a convex hull, in scene XZ. The convex hull of the main island ring of borough 1
// in apps/web/public/data/boroughs.json (NYC Open Data gthc-hcne), simplified from 22 to 9 points
// (0.75% area loss); [lat, lon]. Used by the phone framing (CameraRig) and by the trip's side view
// (travel/camera.ts: which shore the camera looks in from).
const MANHATTAN_HULL: readonly (readonly [number, number])[] = [
  [40.7061, -74.0193], [40.7487, -74.0112], [40.7592, -74.007], [40.8505, -73.947], [40.8776, -73.9264],
  [40.8715, -73.9104], [40.7959, -73.9293], [40.7115, -73.9767], [40.7007, -74.0083],
]
export const HULL_XZ: readonly (readonly [number, number])[] = MANHATTAN_HULL.map(([lat, lon]) => project(lon, lat))

/** Point in the (convex) hull, in scene XZ. */
export function inHull(x: number, z: number): boolean {
  let sign = 0
  for (let i = 0; i < HULL_XZ.length; i++) {
    const [ax, az] = HULL_XZ[i], [bx, bz] = HULL_XZ[(i + 1) % HULL_XZ.length]
    const c = Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax))
    if (c === 0) continue
    if (sign === 0) sign = c
    else if (c !== sign) return false
  }
  return true
}

/** Distance from (x, z) to the hull's edge along the direction (dx, dz) (unit). 0 outside the hull. */
export function hullExit(x: number, z: number, dx: number, dz: number): number {
  if (!inHull(x, z)) return 0
  let best = Infinity
  for (let i = 0; i < HULL_XZ.length; i++) {
    const [ax, az] = HULL_XZ[i], [bx, bz] = HULL_XZ[(i + 1) % HULL_XZ.length]
    const ex = bx - ax, ez = bz - az
    const den = dx * ez - dz * ex
    if (Math.abs(den) < 1e-9) continue
    const t = ((ax - x) * ez - (az - z) * ex) / den   // along the ray
    const u = ((ax - x) * dz - (az - z) * dx) / den   // along the edge
    if (t >= 0 && u >= 0 && u <= 1 && t < best) best = t
  }
  return Number.isFinite(best) ? best : 0
}
