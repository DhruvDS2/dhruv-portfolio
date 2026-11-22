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
 *   5. Every building centre in city.bin sits inside ITS OWN borough's polygon (CTY2 field 8,
 *      the base_bbl borough code), within BUILDING_TOL (v1 part 5). Catches a mislabelled
 *      borough, a mirrored or shifted outer-borough build, and buildings in the water.
 *      Tolerance: 150 m. Real footprints on piers sit past the shoreline polygons: with every
 *      Downtown Brooklyn footprint kept (2026-11-21) the worst was a Brooklyn Bridge Park pier
 *      building 99 m out (40.6996, −73.9988); in the shipped build Manhattan's worst is 28 m,
 *      the Bronx 41 m, Queens 5 m, Brooklyn 0 m. A mirrored, shifted or mislabelled build
 *      misses by kilometres.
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
import { project, LON0, LAT0, K, cosLat } from "./projection.mjs"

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
const ringsByBorough = new Map() // borocode → [{ ring, x0, x1, z0, z1 }]
for (const f of rawBoroughs.features) {
  const g = f.geometry
  const code = Number(f.properties?.borocode)
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates
  for (const poly of polys) {
    const ring = poly[0].map(([lon, lat]) => project(lon, lat))
    rings.push(ring)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const [x, z] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z }
    if (!ringsByBorough.has(code)) ringsByBorough.set(code, [])
    ringsByBorough.get(code).push({ ring, x0, x1, z0, z1 })
  }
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

// 5. Buildings inside their own borough (city.bin CTY2: stride from the header, field 8 =
// borough code). Older 7-field files have no borough code; the check is skipped for them.
const BUILDING_TOL = 150 // scene units ≈ metres (piers past the shoreline; see the header)
const bin = await readFile(path.join(DATA, "city.bin"))
const count = bin.readUInt32LE(4)
const stride = bin.readUInt8(8)
const city = new Float32Array(bin.buffer.slice(bin.byteOffset + 12, bin.byteOffset + 12 + count * stride * 4))
const NAMES = { 1: "Manhattan", 2: "Bronx", 3: "Brooklyn", 4: "Queens", 5: "Staten Island" }
function distToBorough(x, z, list) {
  for (const r of list) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1 && pointInRing(x, z, r.ring)) return 0
  let d = Infinity
  for (const r of list) {
    if (x < r.x0 - d || x > r.x1 + d || z < r.z0 - d || z > r.z1 + d) continue
    const ring = r.ring
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) d = Math.min(d, distToSeg(x, z, ring[j][0], ring[j][1], ring[i][0], ring[i][1]))
  }
  return d
}
if (stride < 8) {
  console.log(`  - buildings in their borough: skipped (city.bin has ${stride} fields, no borough code)`)
} else {
  const per = new Map() // code → { n, inside, near, out, worst }
  const bad = []
  for (let i = 0; i < count; i++) {
    const o = i * stride
    const x = city[o], z = city[o + 1], code = city[o + 7]
    if (!per.has(code)) per.set(code, { n: 0, inside: 0, near: 0, out: 0, worst: 0, at: "" })
    const p = per.get(code)
    p.n++
    const list = ringsByBorough.get(code)
    const d = list ? distToBorough(x, z, list) : Infinity
    if (d === 0) p.inside++
    else if (d <= BUILDING_TOL) p.near++
    else { p.out++; if (bad.length < 5) bad.push(`#${i} ${NAMES[code] ?? `code ${code}`} x=${x.toFixed(0)} z=${z.toFixed(0)} ${d.toFixed(0)} m out`) }
    if (d > p.worst) { p.worst = d; p.at = `${(LAT0 - z / K).toFixed(4)}, ${(x / (cosLat * K) + LON0).toFixed(4)}` }
  }
  let out = 0
  for (const [code, p] of [...per].sort((a, b) => a[0] - b[0])) {
    out += p.out
    console.log(`  ${p.out === 0 ? "✓" : "✗"} ${(NAMES[code] ?? `code ${code}`).padEnd(10)} buildings in their borough: ${p.inside + p.near}/${p.n}` +
      ` (${p.near} within ${BUILDING_TOL} m of the shoreline, worst ${p.worst === Infinity ? "no polygon" : p.worst.toFixed(0) + " m" + (p.at ? " at " + p.at : "")})`)
  }
  if (out > 0) failures.push(`${out}/${count} buildings outside their own borough (±${BUILDING_TOL}u): ${bad.join("; ")}`)
}

if (failures.length) {
  console.error("\norientation check FAILED:")
  for (const f of failures) console.error("  ✗ " + f)
  process.exit(1)
}
console.log("orientation check passed.")
