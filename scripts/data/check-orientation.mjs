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
 *   6. Zones v2 (apps/web/public/data/zones.json, built by zones.mjs; added by zones Lane D):
 *      a. one entry per ZONES id (packages/city/src/constants.ts), each ring ≥ 3 finite points,
 *         file under 30 KB;
 *      b. every zone centroid sits inside Manhattan (the gthc-hcne main island, unsimplified), and
 *         ≥ 99 % of each zone's area is Manhattan land (the zones are clipped to a 4 m-simplified
 *         coast, so a sliver of water along the shore is expected);
 *      c. the zones follow ZONES.order north → south: `order` is the BAND (interests and life
 *         share band 0, docs/gates/decisions.md #2), so every zone's centroid is north of every
 *         zone in a later band, and inside a band the ZONES array order runs west → east;
 *      d. no two zones overlap. Neighbours share a street line exactly, but the written coordinates
 *         are rounded to 0.1 m, so a shared edge can leave a hairline sliver (a vertex where two edge
 *         lines cross moves ≤ 7 cm off the line: e.g. 4.9 m², 3 cm wide, along E 59th St at 5th
 *         Ave). An overlap fails if any piece is wider than 5 cm on average (2·area / perimeter)
 *         or all of them add up to more than 25 m²; a real overlap (a block in two zones) is metres
 *         wide;
 *      e. Central Park is in no zone: each zone ∩ the park's property line (NYC Parks Properties
 *         enfh-gkve, gispropnum M010, fetched by zones.mjs) ≤ 1 m². The zones are built from
 *         street centrelines only, so this tests them against an independent dataset;
 *      f. every ZONES anchor (≈ label point) lies inside its own zone.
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
import polygonClipping from "polygon-clipping"
import { loadManhattan, loadZoneDefs, ringArea, ringCentroid, pointInRing as inRing, multiArea, PARK_RAW } from "./zones.mjs"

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
const binFail = (msg) => { failures.push(msg); console.log(`  ✗ ${msg}`) }
const bin = await readFile(path.join(DATA, "city.bin"))
const binMagic = bin.toString("latin1", 0, 4)
if (binMagic !== "CTY2" && binMagic !== "CTY3") binFail(`city.bin: bad magic "${binMagic}"`)
const count = bin.readUInt32LE(4)
const stride = bin.readUInt8(8)
const city = new Float32Array(bin.buffer.slice(bin.byteOffset + 12, bin.byteOffset + 12 + count * stride * 4))
// CTY3's META trailer (part 6, PERF-RUN item 1): the client trusts it instead of recomputing, so
// it must equal a fresh computation from the records, to the bit.
if (binMagic === "CTY3") {
  const end = 12 + count * stride * 4
  if (bin.toString("latin1", end, end + 4) !== "META") binFail("city.bin: CTY3 without its META trailer")
  const meta = JSON.parse(bin.toString("utf8", end + 8, end + 8 + bin.readUInt32LE(end + 4)))
  const hs = []
  let cm = 0, sm = 0, ca = 0, sa = 0, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxH = 0
  for (let i = 0; i < count; i++) {
    const o = i * stride, area = city[o + 2] * city[o + 3], a = city[o + 4]
    ca += area * Math.cos(4 * a); sa += area * Math.sin(4 * a)
    if (city[o + 7] === 1) { cm += area * Math.cos(4 * a); sm += area * Math.sin(4 * a); hs.push(city[o + 5]) }
    minX = Math.min(minX, city[o] - city[o + 2] * 0.5); maxX = Math.max(maxX, city[o] + city[o + 2] * 0.5)
    minZ = Math.min(minZ, city[o + 1] - city[o + 3] * 0.5); maxZ = Math.max(maxZ, city[o + 1] + city[o + 3] * 0.5)
    maxH = Math.max(maxH, city[o + 5])
  }
  const sorted = Float32Array.from(hs).sort()
  const want = {
    p90M: sorted[Math.min(sorted.length - 1, Math.floor(0.9 * (sorted.length - 1)))],
    gridAngleManhattan: Math.atan2(sm, cm) / 4, gridAngleAll: Math.atan2(sa, ca) / 4,
    minX, maxX, minZ, maxZ, maxHM: maxH,
  }
  const got = { p90M: meta.p90M, gridAngleManhattan: meta.gridAngleManhattan, gridAngleAll: meta.gridAngleAll, ...meta.bounds }
  const off = Object.keys(want).filter(k => want[k] !== got[k])
  if (off.length) binFail(`city.bin META differs from the records: ${off.map(k => `${k} ${got[k]} ≠ ${want[k]}`).join(", ")}`)
  else console.log(`  ✓ city.bin META matches the records (p90 ${want.p90M.toFixed(2)} m, grid ${(want.gridAngleManhattan * 180 / Math.PI).toFixed(2)}°, bounds)`)
}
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

// 6. Zones v2.
{
  const file = path.join(DATA, "zones.json")
  const text = await readFile(file, "utf8").catch(() => null)
  const fail = (msg) => { failures.push(msg); console.log(`  ✗ ${msg}`) }
  const ok = (msg) => console.log(`  ✓ ${msg}`)
  if (text === null) fail("zones.json missing: run node scripts/data/zones.mjs")
  else {
    const zones = JSON.parse(text)
    const defs = await loadZoneDefs()
    const byId = new Map(zones.map(z => [z.id, z]))
    // a. shape + size
    const ids = defs.map(d => d.id)
    const extra = zones.filter(z => !ids.includes(z.id)).map(z => z.id)
    const missing = ids.filter(id => !byId.has(id))
    const badRing = zones.filter(z => !z.rings?.length || z.rings.some(r => r.length < 3 || r.some(p => p.length !== 2 || !p.every(Number.isFinite))))
    if (missing.length || extra.length || zones.length !== ids.length || badRing.length)
      fail(`zones.json ids/rings: missing [${missing}] extra [${extra}] bad rings [${badRing.map(z => z.id)}] (${zones.length} entries, ${ids.length} ZONES)`)
    else ok(`zones.json: ${zones.length} zones (${ids.join(", ")}), ${zones.reduce((a, z) => a + z.rings.length, 0)} rings`)
    const kb = Buffer.byteLength(text) / 1024
    if (kb >= 30) fail(`zones.json is ${kb.toFixed(1)} KB (budget < 30 KB)`)
    else ok(`zones.json size ${kb.toFixed(1)} KB (< 30 KB)`)

    const closeR = (r) => (r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r : [...r, r[0]])
    const mp = (z) => z.rings.map(r => [closeR(r)])
    const man = await loadManhattan()
    const manMp = [[closeR(man.ring)]]
    const info = new Map() // id → { c, area }
    // b. centroids in Manhattan, area on land
    for (const z of zones) {
      if (!z.rings?.length) continue
      const c = ringCentroid(z.rings)
      const area = z.rings.reduce((a, r) => a + Math.abs(ringArea(r)), 0)
      const land = multiArea(polygonClipping.intersection(mp(z), manMp))
      info.set(z.id, { c, area })
      const at = `${(LAT0 - c[1] / K).toFixed(4)}, ${(c[0] / (cosLat * K) + LON0).toFixed(4)}`
      const inMan = inRing(c[0], c[1], man.ring)
      if (!inMan) fail(`${z.id} centroid (${at}) is not in Manhattan`)
      else if (land / area < 0.99) fail(`${z.id}: only ${(100 * land / area).toFixed(1)}% of its ${(area / 1e6).toFixed(2)} km² is Manhattan land`)
      else ok(`${z.id.padEnd(10)} centroid ${at} in Manhattan; ${(area / 1e6).toFixed(2)} km², ${(100 * land / area).toFixed(2)}% on land`)
    }
    // c. north → south by band; west → east inside a band (ZONES array order)
    const present = defs.filter(d => info.has(d.id))
    const orderBad = []
    for (const a of present) for (const b of present) {
      const ca = info.get(a.id).c, cb = info.get(b.id).c
      if (a.order < b.order && !(ca[1] < cb[1])) orderBad.push(`${a.id} (band ${a.order}) is not north of ${b.id} (band ${b.order})`)
      if (a.order === b.order && defs.indexOf(a) < defs.indexOf(b) && !(ca[0] < cb[0])) orderBad.push(`${a.id} is not west of ${b.id} (both band ${a.order})`)
    }
    const bands = [...new Set(present.map(d => d.order))].sort((x, y) => x - y)
      .map(o => present.filter(d => d.order === o).map(d => d.id).join(" | ")).join("  →  ")
    if (orderBad.length) fail(`zones out of ZONES.order: ${orderBad.join("; ")}`)
    else ok(`zones follow ZONES.order north → south: ${bands}`)
    // d. no overlaps (hairline rounding slivers allowed, see the header)
    let total = 0, widest = 0, widestAt = ""
    for (let i = 0; i < zones.length; i++) for (let j = i + 1; j < zones.length; j++) {
      for (const piece of polygonClipping.intersection(mp(zones[i]), mp(zones[j]))) {
        const a = multiArea([piece])
        let per = 0
        for (const r of piece) for (let k = 1; k < r.length; k++) per += Math.hypot(r[k][0] - r[k - 1][0], r[k][1] - r[k - 1][1])
        const w = per ? (2 * a) / per : 0
        total += a
        if (w > widest) { widest = w; widestAt = `${zones[i].id} ∩ ${zones[j].id}, ${a.toFixed(1)} m²` }
      }
    }
    if (widest > 0.05 || total > 25) fail(`zones overlap: ${total.toFixed(1)} m² in all, widest piece ${(widest * 100).toFixed(1)} cm (${widestAt})`)
    else ok(`no zones overlap (only rounding hairlines: ${total.toFixed(1)} m² in all, widest ${(widest * 100).toFixed(1)} cm${widestAt ? `, ${widestAt}` : ""})`)
    // e. Central Park in no zone
    const parkText = await readFile(PARK_RAW, "utf8").catch(() => null)
    if (parkText === null) fail(`${path.relative(ROOT, PARK_RAW)} missing: run node scripts/data/zones.mjs --fetch`)
    else {
      const g = JSON.parse(parkText).features[0].geometry
      const parkMp = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map(poly => poly.map(r => r.map(([lon, lat]) => project(lon, lat))))
      const parkArea = multiArea(parkMp)
      const hits = zones.map(z => [z.id, multiArea(polygonClipping.intersection(mp(z), parkMp))]).filter(([, a]) => a > 1)
      if (hits.length) fail(`Central Park is inside a zone: ${hits.map(([id, a]) => `${id} ${a.toFixed(0)} m²`).join(", ")}`)
      else ok(`Central Park (enfh-gkve M010, ${(parkArea / 4046.86).toFixed(0)} acres) is in no zone`)
    }
    // f. anchors in their own zone
    const anchorBad = present.filter(d => {
      const [x, z] = project(d.anchorLatLon[1], d.anchorLatLon[0])
      return !byId.get(d.id).rings.some(r => inRing(x, z, r))
    }).map(d => `${d.id} (${d.anchorLatLon.join(", ")})`)
    if (anchorBad.length) fail(`ZONES anchors outside their zone: ${anchorBad.join("; ")}`)
    else ok(`every ZONES anchor sits inside its own zone`)
  }
}

if (failures.length) {
  console.error("\norientation check FAILED:")
  for (const f of failures) console.error("  ✗ " + f)
  process.exit(1)
}
console.log("orientation check passed.")

// ── Lane SI: Staten Island (decision 21, Nov 22) ────────────────────────────────
// A separate block so other lanes can append theirs; it runs after the checks above pass
// and reuses their helpers (ringsByBorough, pointInRing, distToBorough, city, subway).
//   SI-1. Staten Island exists as land: borough 5 is in the raw rings AND in boroughs.json
//         (what the L1/L2 land tint draws).
//   SI-2. Every Staten Island building (city.bin field 8 = 5) has its centre INSIDE the
//         Staten Island polygon: strict, no shoreline tolerance (the sparse ≥ 30 m towers
//         stand inland; 0 m on 2026-11-22). A mislabelled base_bbl or a shifted build fails.
//   SI-3. The SIR: route "SI" is in subway.json with its GTFS colour (routes.txt
//         route_color) and shapes, every shape vertex is on Staten Island (±TOL, like check
//         4), and every SIR station (the parent stations of the stops its GTFS trips serve:
//         trips.txt → stop_times.txt → stops.txt) is in subway.json and INSIDE the Staten
//         Island polygon (strict; 21 stations, St George to Tottenville, on 2026-11-22).
{
  const SI = 5
  const siFail = []
  const siRings = ringsByBorough.get(SI) ?? []
  const siJson = JSON.parse(await readFile(path.join(DATA, "boroughs.json"), "utf8")).boroughs.find(b => String(b.id) === String(SI))
  const landOk = siRings.length > 0 && !!siJson && siJson.rings.length > 0
  console.log(`  ${landOk ? "✓" : "✗"} Staten Island land: ${siRings.length} raw polygons, ${siJson?.rings.length ?? 0} rings in boroughs.json`)
  if (!landOk) siFail.push("Staten Island (borocode 5) is missing from the borough rings or boroughs.json")

  if (stride >= 8) {
    let n = 0, inside = 0, worst = 0, at = ""
    for (let i = 0; i < count; i++) {
      const o = i * stride
      if (city[o + 7] !== SI) continue
      n++
      const d = distToBorough(city[o], city[o + 1], siRings)
      if (d === 0) inside++
      else if (d > worst) { worst = d; at = `#${i} ${(LAT0 - city[o + 1] / K).toFixed(4)}, ${(city[o] / (cosLat * K) + LON0).toFixed(4)}` }
    }
    const ok = n > 0 && inside === n
    console.log(`  ${ok ? "✓" : "✗"} Staten Island buildings inside the Staten Island polygon: ${inside}/${n} (strict${worst ? `; worst ${worst.toFixed(0)} m out at ${at}` : ""})`)
    if (!ok) siFail.push(n === 0 ? "no Staten Island buildings in city.bin" : `${n - inside}/${n} Staten Island building centres outside the Staten Island polygon`)
  }

  // Plain comma split: trips/stop_times/stops.txt have no quoted fields (2026-11-22); a row
  // with a different field count than its header fails instead of shifting columns.
  // routes.txt has quoted descriptions with commas, so only its trailing columns are read.
  const csv = async (f, plain = true) => {
    const [head, ...rows] = (await readFile(path.join(ROOT, "data-raw/gtfs", f), "utf8")).trim().split(/\r?\n/)
    const h = head.split(",")
    if (plain) for (const r of rows) if (r.split(",").length !== h.length) { console.error(`  ✗ ${f}: unexpected quoting/field count in "${r.slice(0, 80)}"`); process.exit(1) }
    return { col: (name) => h.indexOf(name), rows }
  }
  const routesTxt = await csv("routes.txt", false)
  const siRouteRow = routesTxt.rows.find(r => r.startsWith("SI,"))
  const gtfsColor = siRouteRow ? "#" + siRouteRow.split(",").at(-3) : null // route_color is 3rd from the end (route_text_color, route_sort_order follow)
  const sir = subway.routes.find(r => r.id === "SI")
  const colorOk = !!sir && !!gtfsColor && sir.color.toUpperCase() === gtfsColor.toUpperCase() && routesTxt.col("route_color") === routesTxt.col("route_sort_order") - 2
  console.log(`  ${colorOk ? "✓" : "✗"} SIR in subway.json: ${sir ? `${sir.shapes.length} shapes, colour ${sir.color}` : "missing"} (GTFS route_color ${gtfsColor ?? "missing"})`)
  if (!colorOk) siFail.push(`SIR route missing from subway.json or its colour isn't GTFS's (${sir?.color} vs ${gtfsColor})`)
  if (sir) {
    let nv = 0, off = 0
    for (const sh of sir.shapes) for (const [x, z] of sh) { nv++; if (distToBorough(x, z, siRings) > TOL) off++ }
    console.log(`  ${off === 0 ? "✓" : "✗"} SIR shape vertices on Staten Island: ${nv - off}/${nv} (±${TOL}u)`)
    if (off > 0) siFail.push(`${off}/${nv} SIR shape vertices off Staten Island`)
  }

  const trips = await csv("trips.txt")
  const [tRoute, tTrip] = [trips.col("route_id"), trips.col("trip_id")]
  const siTrips = new Set(trips.rows.map(r => r.split(",")).filter(c => c[tRoute] === "SI").map(c => c[tTrip]))
  const stopTimes = await csv("stop_times.txt")
  const [stTrip, stStop] = [stopTimes.col("trip_id"), stopTimes.col("stop_id")]
  const siStops = new Set()
  for (const r of stopTimes.rows) { const c = r.split(","); if (siTrips.has(c[stTrip])) siStops.add(c[stStop]) }
  const stopsTxt = await csv("stops.txt")
  const [sId, sParent] = [stopsTxt.col("stop_id"), stopsTxt.col("parent_station")]
  const parentOf = new Map(stopsTxt.rows.map(r => r.split(",")).map(c => [c[sId], c[sParent] || c[sId]]))
  const siStations = [...new Set([...siStops].map(s => parentOf.get(s) ?? s))].sort()
  const byId = new Map(subway.stations.map(s => [s.id, s]))
  const bad = []
  for (const id of siStations) {
    const s = byId.get(id)
    if (!s) { bad.push(`${id} not in subway.json`); continue }
    const d = distToBorough(s.x, s.y, siRings)
    if (d !== 0) bad.push(`${s.name} (${id}) ${d.toFixed(0)} m off Staten Island`)
  }
  const stOk = siStations.length > 0 && bad.length === 0
  console.log(`  ${stOk ? "✓" : "✗"} SIR stations on Staten Island: ${siStations.length - bad.length}/${siStations.length} (${siTrips.size} SI trips; strict)`)
  if (!stOk) siFail.push(siStations.length === 0 ? "no SIR stations found in GTFS" : `SIR stations: ${bad.slice(0, 5).join("; ")}`)

  if (siFail.length) {
    console.error("\nStaten Island check FAILED:")
    for (const f of siFail) console.error("  ✗ " + f)
    process.exit(1)
  }
  console.log("Staten Island checks passed.")
}
