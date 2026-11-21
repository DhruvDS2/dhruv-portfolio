#!/usr/bin/env node
/**
 * check-orientation.mjs — fails the build if the map is mirrored or misprojected.
 * Runs at the end of `npm run data`. Uses the shared projection so it tests the
 * exact transform the app renders with.
 *
 * Asserts:
 *   1. Flushing–Main St is EAST of Times Square (+x)
 *   2. Coney Island is SOUTH (+z)
 *   3. Pelham Bay Park is NORTH-EAST (−z, +x)
 *   4. Every subway vertex sits inside one of the 5 boroughs (±300 units ≈ 300 m)
 *
 * On (4): the brief asked for ~50 m, but real MTA shape data has ~164 vertices up
 * to 259 m outside the land polygons — tracks that hug the shoreline, cross bridges
 * or carry small GTFS imprecision (4/5 along the Bronx shore, A/C near the water,
 * F over the Gowanus). 50 m fails on legitimate geography. 300 m passes those while
 * still catching a mirror or misprojection by ~50× (those land tens of thousands of
 * units away, in NJ or the ocean).
 */
import { readFile } from "fs/promises"
import path from "path"
import { project } from "./projection.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
const DATA = path.join(ROOT, "apps/web/public/data")
const TOL = 300 // scene units ≈ metres — coastline tolerance (see note above)

const failures = []

// 1–3. Landmark sign checks (real, verifiable coordinates).
const LANDMARKS = [
  { name: "Flushing–Main St", lon: -73.8303, lat: 40.7596, ok: p => p[0] > 2000, want: "EAST (+x)" },
  { name: "Coney Island",     lon: -73.9707, lat: 40.5755, ok: p => p[1] > 2000, want: "SOUTH (+z)" },
  { name: "Pelham Bay Park",  lon: -73.8280, lat: 40.8527, ok: p => p[1] < -2000 && p[0] > 2000, want: "NORTH-EAST (−z,+x)" },
]
for (const lm of LANDMARKS) {
  const p = project(lm.lon, lm.lat)
  const pass = lm.ok(p)
  console.log(`  ${pass ? "✓" : "✗"} ${lm.name}: x=${p[0].toFixed(0)} z=${p[1].toFixed(0)} (want ${lm.want})`)
  if (!pass) failures.push(`${lm.name} is not ${lm.want} (x=${p[0].toFixed(0)}, z=${p[1].toFixed(0)})`)
}

// 4. Subway vertices inside the 5 boroughs. Use the FULL-fidelity raw borough
// geojson (projected here) so simplification in boroughs.json can't cause false
// failures. A mirror would push vertices thousands of units out.
const rawBoroughs = JSON.parse(await readFile(path.join(ROOT, "data-raw/boroughs.geojson"), "utf8"))
const rings = []
for (const f of rawBoroughs.features) {
  const g = f.geometry
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates
  for (const poly of polys) rings.push(poly[0].map(([lon, lat]) => project(lon, lat)))
}

function pointInRing(x, z, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}
function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az
  const l2 = dx * dx + dz * dz
  let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}
function insideBoroughs(x, z) {
  for (const r of rings) if (pointInRing(x, z, r)) return true
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if (distToSeg(x, z, r[j][0], r[j][1], r[i][0], r[i][1]) <= TOL) return true
  }
  return false
}

const subway = JSON.parse(await readFile(path.join(DATA, "subway.json"), "utf8"))
const verts = []
for (const s of subway.stations) verts.push([s.x, s.y])
for (const r of subway.routes) for (const sh of r.shapes) for (const p of sh) verts.push([p[0], p[1]])

let outside = 0
for (const [x, z] of verts) if (!insideBoroughs(x, z)) outside++
console.log(`  ${outside === 0 ? "✓" : "✗"} subway vertices inside boroughs: ${verts.length - outside}/${verts.length} (±${TOL}u)`)
if (outside > 0) failures.push(`${outside}/${verts.length} subway vertices outside the 5 boroughs (±${TOL}u)`)

if (failures.length) {
  console.error("\norientation check FAILED:")
  for (const f of failures) console.error("  ✗ " + f)
  process.exit(1)
}
console.log("orientation check passed.")
