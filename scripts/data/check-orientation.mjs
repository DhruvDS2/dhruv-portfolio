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
 *      (projection signs only: these places aren't rendered any more, but the haze field draws
 *      Brooklyn / Queens / the Bronx from the same projection)
 *   4. The scope (city final run, decision 1; lane C1): Manhattan from the Battery to 110th St.
 *      a. bounds.json is a valid ScopeBounds (clip ring ≥ 3 finite points, bbox = the clip's, both
 *         `north` ends on the clip) and EQUALS a fresh bounds.mjs build (no stale file);
 *         boroughs.json is that same ring and nothing else (one borough, id "1");
 *      b. every city.bin building centre (cx, cz) is INSIDE the clip: strict point-in-polygon, no
 *         tolerance (build-city keeps exactly these), and every record is Manhattan (field 8 = 1);
 *      c. every subway.json station is strictly inside the clip, and every route vertex is inside or
 *         ON it (≤ 1 cm: a line that leaves the scope ends at its exact crossing point);
 *      d. nothing is north of 110th St: no building centre, station or route vertex lies in the
 *         half-plane north of the 110th St line (beyond the 1 cm crossing tolerance);
 *      e. every ride station (RIDE_STATIONS) is in subway.json, and every travel.json leg point is
 *         inside the clip (travel.json reads GTFS directly; this proves the trips stay in scope);
 *      g. every zones.json zone is ≥ 99.9% inside the clip, and the zones' own 110th St edge
 *         (zones.mjs n110, Cathedral Pkwy) lies on the scope's line (≤ 1 cm);
 *      f. haze.bin (HAZ1, haze.mjs): count ≤ SCOPE.haze.points, gzip < 100 KB, finite values, every
 *         point OUTSIDE the clip (nothing interactive or rendered twice), sorted by edgeM, and its
 *         edgeM is the real distance to the clip ring (±1.5 m: x, z and edgeM are rounded to 1 m).
 *   5. city.bin's CTY3 META trailer equals a fresh computation from the records, to the bit.
 *      5b. (lane R2) the optional ROOF chunk after META: count × 4 bytes, facade class 0–3 on every record,
 *          and the roof colours EQUAL a fresh roofs.mjs sample of the committed z17 ortho tiles (the same
 *          decoder, so byte for byte); a chunk with no ortho tiles to check against fails.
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
 * Retired with the scope (lane C1): the 5-borough subway check (±300 m), buildings-in-their-own-borough
 * (150 m pier tolerance) and lane SI's Staten Island block. Everything rendered is now inside one
 * polygon, so the checks are strict.
 */
import { readFile } from "fs/promises"
import path from "path"
import { project, LON0, LAT0, K, cosLat } from "./projection.mjs"
import { gzipSync } from "zlib"
import { pathToFileURL } from "url"
import polygonClipping from "polygon-clipping"
import { loadManhattan, loadZoneDefs, ringArea, ringCentroid, pointInRing as inRing, multiArea, PARK_RAW, STREETS_RAW, BOUNDARIES, streetLine } from "./zones.mjs"
import { buildScope } from "./bounds.mjs"
import { sampleRoofs } from "./roofs.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
const DATA = path.join(ROOT, "apps/web/public/data")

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

function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az
  const l2 = dx * dx + dz * dz
  let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}
const fail = (msg) => { failures.push(msg); console.log(`  ✗ ${msg}`) }
const ok = (msg) => console.log(`  ✓ ${msg}`)
const at = (x, z) => `${(LAT0 - z / K).toFixed(4)}, ${(x / (cosLat * K) + LON0).toFixed(4)}`

// 4. The scope.
const scope = await buildScope()
const clip = scope.bounds.clip
function edgeDist(x, z) {
  let d = Infinity
  for (let i = 0, j = clip.length - 1; i < clip.length; j = i++) d = Math.min(d, distToSeg(x, z, clip[j][0], clip[j][1], clip[i][0], clip[i][1]))
  return d
}
const ON_EDGE = 0.01 // m: a clipped line's crossing vertex lies on the ring (float rounding)
// a. bounds.json + boroughs.json
{
  const text = await readFile(path.join(DATA, "bounds.json"), "utf8").catch(() => null)
  if (text === null) fail("bounds.json missing: run node scripts/data/build-boroughs.mjs (or bounds.mjs)")
  else {
    const b = JSON.parse(text)
    const keys = Object.keys(b).sort().join(",")
    const ringOk = Array.isArray(b.clip) && b.clip.length >= 3 && b.clip.every(p => p.length === 2 && p.every(Number.isFinite))
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    if (ringOk) for (const [x, z] of b.clip) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z) }
    const bboxOk = ringOk && b.bbox && b.bbox.minX === minX && b.bbox.maxX === maxX && b.bbox.minZ === minZ && b.bbox.maxZ === maxZ
    const northOk = Array.isArray(b.north) && b.north.length === 2 && b.north.every(([x, z]) => b.clip.some(p => p[0] === x && p[1] === z)) && b.north[0][0] < b.north[1][0]
    if (keys !== "bbox,clip,north" || !ringOk || !bboxOk || !northOk) fail(`bounds.json is not a valid ScopeBounds (keys ${keys}, ring ${ringOk}, bbox ${bboxOk}, north ${northOk})`)
    else if (text !== JSON.stringify(scope.bounds)) fail("bounds.json differs from a fresh build (stale): run node scripts/data/build-boroughs.mjs")
    else ok(`bounds.json: ${b.clip.length}-vertex clip, ${(Math.abs(ringArea(b.clip)) / 1e6).toFixed(2)} km², north edge ${at(...b.north[0])} → ${at(...b.north[1])}; equals a fresh build`)
  }
  const bj = JSON.parse(await readFile(path.join(DATA, "boroughs.json"), "utf8"))
  const one = bj.boroughs?.length === 1 && String(bj.boroughs[0].id) === "1" && bj.boroughs[0].rings.length === 1 && JSON.stringify(bj.boroughs[0].rings[0]) === JSON.stringify(clip)
  if (!one) fail(`boroughs.json is not just the scope ring (${bj.boroughs?.length} boroughs)`)
  else ok(`boroughs.json: Manhattan only, its one ring = the clip`)
}

// b. + d. buildings (city.bin: stride from the header, field 8 = borough code)
const bin = await readFile(path.join(DATA, "city.bin"))
const binMagic = bin.toString("latin1", 0, 4)
if (binMagic !== "CTY2" && binMagic !== "CTY3") fail(`city.bin: bad magic "${binMagic}"`)
const count = bin.readUInt32LE(4)
const stride = bin.readUInt8(8)
const city = new Float32Array(bin.buffer.slice(bin.byteOffset + 12, bin.byteOffset + 12 + count * stride * 4))
{
  let outside = 0, north = 0, notMan = 0
  const bad = []
  for (let i = 0; i < count; i++) {
    const o = i * stride, x = city[o], z = city[o + 1]
    if (stride >= 8 && city[o + 7] !== 1) notMan++
    if (!scope.inside(x, z)) { outside++; if (bad.length < 5) bad.push(`#${i} at ${at(x, z)} ${edgeDist(x, z).toFixed(1)} m out`) }
    if (scope.northOf(x, z)) north++
  }
  if (outside || notMan) fail(`city.bin: ${outside}/${count} building centres outside the clip, ${notMan} not Manhattan${bad.length ? ": " + bad.join("; ") : ""}`)
  else ok(`city.bin: ${count}/${count} building centres strictly inside the clip, all Manhattan`)
  if (north) fail(`city.bin: ${north} building centres north of 110th St`)
  else ok(`city.bin: no building north of 110th St`)
}

// c. + d. subway
const subway = JSON.parse(await readFile(path.join(DATA, "subway.json"), "utf8"))
{
  const badSt = subway.stations.filter(s => !scope.inside(s.x, s.y))
  if (badSt.length) fail(`subway.json: ${badSt.length}/${subway.stations.length} stations outside the clip: ${badSt.slice(0, 5).map(s => `${s.name} (${s.id})`).join("; ")}`)
  else ok(`subway.json: ${subway.stations.length}/${subway.stations.length} stations strictly inside the clip`)
  let nv = 0, off = 0, onEdge = 0, north = 0, worst = 0
  for (const r of subway.routes) for (const sh of r.shapes) for (const [x, z] of sh) {
    nv++
    if (scope.inside(x, z)) continue
    const d = edgeDist(x, z)
    if (d <= ON_EDGE) onEdge++
    else { off++; worst = Math.max(worst, d) }
    if (d > ON_EDGE && scope.northOf(x, z)) north++
  }
  for (const s of subway.stations) if (scope.northOf(s.x, s.y)) north++
  if (off) fail(`subway.json: ${off}/${nv} route vertices outside the clip (worst ${worst.toFixed(2)} m)`)
  else ok(`subway.json: ${subway.routes.length} routes, ${nv} vertices inside the clip (${onEdge} on its edge, where a line leaves the scope)`)
  if (north) fail(`subway.json: ${north} stations / vertices north of 110th St`)
  else ok(`subway.json: nothing north of 110th St`)
}

// e. ride stations + travel.json
{
  const { RIDE_STATIONS } = await import(pathToFileURL(path.join(ROOT, "packages/city/src/constants.ts")).href)
  const ids = new Set(subway.stations.map(s => s.id))
  const missing = Object.entries(RIDE_STATIONS).flatMap(([k, v]) => v.stopIds.filter(id => !ids.has(id)).map(id => `${k}:${id}`))
  if (missing.length) fail(`ride stations missing from subway.json: ${missing.join(", ")}`)
  else ok(`every RIDE_STATIONS stop (${Object.values(RIDE_STATIONS).reduce((a, v) => a + v.stopIds.length, 0)}) is in subway.json`)
  const travel = JSON.parse(await readFile(path.join(DATA, "travel.json"), "utf8"))
  let n = 0, out = 0
  for (const p of travel.paths) for (const l of p.legs) for (const [x, z] of l.points) { n++; if (!scope.inside(x, z)) out++ }
  if (out) fail(`travel.json: ${out}/${n} leg points outside the clip`)
  else ok(`travel.json: ${travel.paths.length} trips, ${n}/${n} leg points inside the clip`)
}

// f. haze.bin
{
  const buf = await readFile(path.join(DATA, "haze.bin")).catch(() => null)
  if (!buf) fail("haze.bin missing: run node scripts/data/build-city.mjs")
  else {
    const { SCOPE } = await import(pathToFileURL(path.join(ROOT, "packages/city/src/constants.ts")).href)
    const n = buf.readUInt32LE(4), gz = gzipSync(buf).length
    const shapeOk = buf.toString("latin1", 0, 4) === "HAZ1" && buf.length === 12 + 12 * n
    if (!shapeOk) fail(`haze.bin: bad header or size (${buf.length} B for ${n} points)`)
    else {
      const x = new Int16Array(buf.buffer.slice(buf.byteOffset + 12, buf.byteOffset + 12 + 2 * n))
      const z = new Int16Array(buf.buffer.slice(buf.byteOffset + 12 + 2 * n, buf.byteOffset + 12 + 4 * n))
      const e = new Uint16Array(buf.buffer.slice(buf.byteOffset + 12 + 6 * n, buf.byteOffset + 12 + 8 * n))
      let inside = 0, sorted = true, edgeBad = 0
      for (let i = 0; i < n; i++) {
        if (scope.inside(x[i], z[i])) inside++
        if (i && e[i] < e[i - 1]) sorted = false
        if (Math.abs(edgeDist(x[i], z[i]) - e[i]) > 1.5) edgeBad++ // x, z and edgeM are each rounded to 1 m (≤ 0.71 + 0.5 m)
      }
      const problems = []
      if (n > SCOPE.haze.points) problems.push(`${n} points > SCOPE.haze.points ${SCOPE.haze.points}`)
      if (gz >= 100 * 1024) problems.push(`gzip ${(gz / 1024).toFixed(1)} KB ≥ 100 KB`)
      if (inside) problems.push(`${inside} points inside the clip`)
      if (!sorted) problems.push("not sorted by edgeM")
      if (edgeBad) problems.push(`${edgeBad} points whose edgeM is off by > 1.5 m`)
      if (problems.length) fail(`haze.bin: ${problems.join(", ")}`)
      else ok(`haze.bin: ${n} points (≤ ${SCOPE.haze.points}), all outside the clip, edgeM 0…${e[n - 1]} m sorted and exact (±1.5 m), ${(buf.length / 1024).toFixed(1)} KB raw / ${(gz / 1024).toFixed(1)} KB gzip`)
    }
  }
}

// g. the zones sit inside the scope, and the Interests zone's north edge is the scope's 110th St line
{
  const zones = JSON.parse(await readFile(path.join(DATA, "zones.json"), "utf8"))
  const closeR = (r) => (r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r : [...r, r[0]])
  const clipMp = [[closeR(clip)]]
  const low = []
  for (const z of zones) {
    const mp = z.rings.map(r => [closeR(r)])
    const area = multiArea(mp), inside = multiArea(polygonClipping.intersection(mp, clipMp))
    if (inside / area < 0.999) low.push(`${z.id} ${(100 * inside / area).toFixed(2)}%`)
  }
  if (low.length) fail(`zones not inside the scope: ${low.join(", ")}`)
  else ok(`every zone is ≥ 99.9% inside the scope clip`)
  const zStreets = JSON.parse(await readFile(STREETS_RAW, "utf8")).features
  const n110 = streetLine(zStreets, BOUNDARIES.n110, "n110").line
  let worst = 0
  for (const [x, z] of n110) {
    let d = Infinity
    for (let i = 1; i < scope.line.length; i++) d = Math.min(d, distToSeg(x, z, scope.line[i - 1][0], scope.line[i - 1][1], scope.line[i][0], scope.line[i][1]))
    worst = Math.max(worst, d)
  }
  if (worst > 0.01) fail(`the zones' 110th St edge (zones.mjs n110) is ${worst.toFixed(2)} m off the scope's 110th St line`)
  else ok(`the zones' 110th St edge (Cathedral Pkwy, ${n110.length} pts) lies on the scope's 110th St line (worst ${(worst * 100).toFixed(1)} cm)`)
}

// 5. CTY3's META trailer (part 6, PERF-RUN item 1): the client trusts it instead of recomputing, so
// it must equal a fresh computation from the records, to the bit.
if (binMagic === "CTY3") {
  const binFail = fail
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

  // 5b. The ROOF chunk (lane R2).
  const at = end + 8 + bin.readUInt32LE(end + 4)
  if (bin.length > at) {
    const len = bin.readUInt32LE(at + 4)
    if (bin.toString("latin1", at, at + 4) !== "ROOF" || len !== count * 4 || bin.length !== at + 8 + len) binFail(`city.bin: bad chunk after META (want "ROOF" + ${count * 4} bytes, the end of the file)`)
    else {
      const roof = bin.subarray(at + 8, at + 8 + len)
      const kinds = [0, 0, 0, 0]
      let badKind = 0
      for (let i = 0; i < count; i++) { const k = roof[i * 4 + 3]; if (k > 3) badKind++; else kinds[k]++ }
      const packed = []
      for (let i = 0; i < count; i++) { const o = i * stride; packed.push({ cx: city[o], cz: city[o + 1], w: city[o + 2], d: city[o + 3], angle: city[o + 4] }) }
      const fresh = await sampleRoofs(packed, path.join(ROOT, "apps/web/public/ortho"))
      let diff = 0
      if (fresh) for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) if (fresh.rgb[i * 3 + c] !== roof[i * 4 + c]) { diff++; break }
      if (badKind) binFail(`city.bin ROOF: ${badKind} records with a facade class outside 0–3`)
      else if (!fresh) binFail("city.bin has a ROOF chunk but apps/web/public/ortho/index.json is missing")
      else if (diff) binFail(`city.bin ROOF: ${diff} roof colours differ from a fresh sample of the ortho tiles (stale: re-run build-city.mjs)`)
      else console.log(`  ✓ city.bin ROOF: ${count} roof colours = a fresh sample of the z17 ortho tiles (${fresh.noData} without imagery); facades brick ${kinds[0]}, stone ${kinds[1]}, panel ${kinds[2]}, glass ${kinds[3]}`)
    }
  }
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
