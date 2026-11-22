#!/usr/bin/env node
/**
 * globe.mjs: the About globe's data (GLOBE-RUN.md lane G1). Writes apps/web/public/data/globe.bin.
 * Build-time only and offline: it reads two pinned devDependencies and the content file, never
 * the network. The output is committed; builds never run this.
 *
 *   node scripts/data/globe.mjs [--out PATH] [--quiet]
 *
 * SOURCES (verified 2026-11-22, on install; decision 23)
 *   world-atlas 2.0.2 (ISC, Mike Bostock): `world-atlas/land-110m.json`, a TopoJSON Topology
 *     with one object `objects.land` (GeometryCollection → one MultiPolygon, 125 polygons,
 *     126 rings, 5,123 points after topojson-client's feature()). Built from Natural Earth
 *     1:110m "land" (public domain). Quantised: transform.scale [0.00360, 0.00169],
 *     translate [−180, −85.609]. Spherical polygons (d3-geo convention): rings are NOT cut at
 *     the antimeridian. 4 rings cross it: Antarctica (polygon 7, one jump: it encircles the
 *     south pole and never reaches −90; lowest point −85.609), Fiji (16), Afro-Eurasia (90,
 *     with one hole, the Caspian Sea) and Wrangel Island (92), two jumps each.
 *   topojson-client 3.1.0 (ISC): feature() converts the Topology to GeoJSON [lon, lat] rings.
 *   apps/web/src/content/site.ts `places`: the 10 lived-in cities, in order, with lat/lon
 *     (confirmed by Dhruv, Nov 20 2026). Parsed as text (slug, lat, lon); the script fails if
 *     the list isn't exactly ORDER below.
 *
 * LAND SAMPLING
 *   A Fibonacci lattice (packages/globe/src/geo.mjs, "fibonacci-v1": equal-area, near-uniform)
 *   of N points; each point is tested against the land rings with our own point-in-polygon:
 *   - longitudes of every ring are unwrapped (each step taken the short way, |Δlon| ≤ 180), so
 *     rings that cross the antimeridian become continuous (Russia runs to ~190°E);
 *   - a ring whose unwrapped longitudes drift by ±360 encircles a pole (Antarctica): it is
 *     closed along that pole's latitude (−90), which makes it an ordinary polygon in (lon, lat);
 *   - crossing-number test on (lon + k·360, lat), k ∈ {−1, 0, 1}, using per-ring 1° latitude
 *     bands so each point checks a handful of edges; holes via even-odd inside each polygon.
 *   Two lattices, both written: desktop N = LATTICE.desktop, mobile N = LATTICE.mobile. N was
 *   chosen so the land counts land near 40k and 25k (the run prints the exact counts).
 *   Check: the result is compared with landmask.json (global-land-mask, 1.25° cells, a
 *   different and finer source) at its 9,627-cell grid and the agreement is printed (99.06% on 2026-11-22).
 *
 * STOPS AND ARCS
 *   Stops: site.ts lat/lon, in order. Legs i → i+1 are great circles lifted by
 *   h(t) = 0.08 · θ · sin(πt) (θ = the leg's angle in radians), sampled every 1.5°
 *   (12 to 128 segments): geo.mjs buildLeg(), the same code the browser uses as a fallback.
 *
 * FILE FORMAT: globe.bin, little-endian, every section 4-byte aligned (also in
 * packages/globe/README.md and packages/globe/src/globebin.ts)
 *   header (16 B)  u8[4] magic "DPGB" · u16 version (1) · u16 sectionCount · u32 totalBytes ·
 *                  u32 reserved (0)
 *   section        u8[4] tag · u32 payloadBytes · payload · zero padding to a multiple of 4
 *   "LAND"         desktop land: u32 n (lattice size) · u32 landCount · u8 bits[ceil(n/8)]
 *                  (lattice point i is land when bit (i & 7) of byte (i >> 3) is set, LSB first)
 *   "LMOB"         mobile land: same layout, its own lattice size
 *   "STOP"         u32 count · f32 lat[count] · f32 lon[count] · u32 byteLength ·
 *                  UTF-8 slugs joined by "\n"
 *   "ARCS"         u32 legCount · u32 pointCount[legCount] · f32 theta[legCount] (rad) ·
 *                  f32 peakLift[legCount] · f32 xyz[3 · Σ pointCount] (globe-local, sphere.ts
 *                  axes: +y north, (0,0) on +z, 90°E on +x; radius 1 = the surface)
 *   Unknown tags must be skipped by readers (forward compatible).
 */
import { readFile, writeFile, stat } from "node:fs/promises"
import { createRequire } from "node:module"
import { gzipSync } from "node:zlib"
import path from "node:path"
import { feature } from "topojson-client"
import { fibonacciUnit, unitToLatLon, buildLeg, LATTICE_ID } from "../../packages/globe/src/geo.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
const require = createRequire(import.meta.url)
const argv = process.argv.slice(2)
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def
}
const QUIET = argv.includes("--quiet")
const log = (...a) => { if (!QUIET) console.log("[globe]", ...a) }
const OUT = path.resolve(ROOT, opt("out", "apps/web/public/data/globe.bin"))

// Lattice sizes: total points on the sphere (land + ocean). Land is ~29% of NE 110m.
const LATTICE = { desktop: 138_000, mobile: 86_000 }

// The order Dhruv gave (GLOBE-RUN.md, PAGES-RUN.md C). site.ts must match it exactly.
const ORDER = ["ahmedabad", "toronto", "mumbai", "bangalore", "san-jose", "charlotte", "orlando", "st-louis", "austin", "dallas"]

// ── stops from content/site.ts ───────────────────────────────────────────────
async function readStops() {
  const src = await readFile(path.join(ROOT, "apps/web/src/content/site.ts"), "utf8")
  const start = src.indexOf("export const places")
  if (start < 0) throw new Error("site.ts: `export const places` not found")
  const end = src.indexOf("\n];", start)
  const block = src.slice(start, end)
  const stops = []
  for (const obj of block.split(/\n  \{/).slice(1)) {
    const slug = obj.match(/slug:\s*"([^"]+)"/)?.[1]
    const lat = obj.match(/\blat:\s*(-?\d+(?:\.\d+)?)/)?.[1]
    const lon = obj.match(/\blon:\s*(-?\d+(?:\.\d+)?)/)?.[1]
    if (!slug || lat === undefined || lon === undefined) throw new Error(`site.ts: a place is missing slug/lat/lon:\n${obj.slice(0, 200)}`)
    stops.push({ slug, lat: Number(lat), lon: Number(lon), now: /\bcurrent:\s*true/.test(obj) })
  }
  const got = stops.map(s => s.slug).join(",")
  if (got !== ORDER.join(",")) throw new Error(`site.ts places are not the expected 10 in order:\n  got      ${got}\n  expected ${ORDER.join(",")}`)
  if (!stops[stops.length - 1].now) throw new Error("site.ts: the last place (Dallas) should be `current: true`")
  return stops
}

// ── land rings → point-in-polygon ────────────────────────────────────────────
const BAND = 1 // degrees per latitude band

function prepareRing(ring) {
  // Unwrap longitudes so consecutive points never jump by more than 180°.
  const pts = ring.map(p => [p[0], p[1]])
  for (let i = 1; i < pts.length; i++) {
    let d = pts[i][0] - pts[i - 1][0]
    while (d > 180) d -= 360
    while (d < -180) d += 360
    pts[i][0] = pts[i - 1][0] + d
  }
  const drift = pts[pts.length - 1][0] - pts[0][0] // ring is closed: 0 normally, ±360 around a pole
  let polar = 0
  if (Math.abs(drift) > 180) {
    polar = pts.reduce((s, p) => s + p[1], 0) < 0 ? -1 : 1
    const poleLat = polar * 90
    const last = pts[pts.length - 1]
    pts.push([last[0], poleLat], [pts[0][0], poleLat], [pts[0][0], pts[0][1]])
  }
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity
  for (const [x, y] of pts) {
    if (y < minLat) minLat = y
    if (y > maxLat) maxLat = y
    if (x < minLon) minLon = x
    if (x > maxLon) maxLon = x
  }
  // Edges bucketed by the 1° latitude bands they span.
  const b0 = Math.floor((minLat + 90) / BAND)
  const bands = Array.from({ length: Math.floor((maxLat + 90) / BAND) - b0 + 1 }, () => [])
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1], [x2, y2] = pts[i]
    if (y1 === y2) continue
    const lo = Math.floor((Math.min(y1, y2) + 90) / BAND) - b0
    const hi = Math.floor((Math.max(y1, y2) + 90) / BAND) - b0
    for (let b = lo; b <= hi; b++) bands[b].push(x1, y1, x2, y2)
  }
  return { minLat, maxLat, minLon, maxLon, b0, bands, polar, points: pts.length }
}

function inRing(R, lon, lat) {
  if (lat < R.minLat || lat > R.maxLat) return false
  const b = Math.floor((lat + 90) / BAND) - R.b0
  const e = R.bands[b]
  if (!e) return false
  for (let k = -1; k <= 1; k++) {
    const x = lon + k * 360
    if (x < R.minLon || x > R.maxLon) continue
    let inside = false
    for (let j = 0; j < e.length; j += 4) {
      const x1 = e[j], y1 = e[j + 1], x2 = e[j + 2], y2 = e[j + 3]
      if ((y1 > lat) !== (y2 > lat)) {
        const xi = x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1)
        if (x < xi) inside = !inside
      }
    }
    if (inside) return true
  }
  return false
}

function makeLandTest(polygons) {
  const prepared = polygons.map(poly => poly.map(prepareRing))
  const isLand = (lat, lon) => {
    for (const rings of prepared) {
      const ext = rings[0]
      if (lat < ext.minLat || lat > ext.maxLat) continue
      if (!inRing(ext, lon, lat)) continue
      let hole = false
      for (let h = 1; h < rings.length; h++) if (inRing(rings[h], lon, lat)) { hole = true; break }
      if (!hole) return true
    }
    return false
  }
  return { isLand, prepared }
}

function sampleLattice(n, isLand) {
  const bits = new Uint8Array(Math.ceil(n / 8))
  const v = [0, 0, 0]
  let count = 0
  for (let i = 0; i < n; i++) {
    fibonacciUnit(i, n, v)
    const [lat, lon] = unitToLatLon(v[0], v[1], v[2])
    if (isLand(lat, lon)) { bits[i >> 3] |= 1 << (i & 7); count++ }
  }
  return { n, count, bits }
}

// ── check against landmask.json (a different, finer source) ───────────────────
async function compareWithLandmask(isLand) {
  try {
    const m = JSON.parse(await readFile(path.join(ROOT, "apps/web/public/data/landmask.json"), "utf8"))
    let same = 0, total = 0, both = 0, onlyMask = 0, onlyOurs = 0
    for (let r = 0; r < m.rows; r++) {
      const lat = m.latTop - (r + 0.5) * m.cellDeg
      for (let c = 0; c < m.cols; c++) {
        const lon = m.lonLeft + (c + 0.5) * m.cellDeg
        const a = (parseInt(m.hex[r][c >> 2], 16) >> (3 - (c & 3))) & 1
        const b = isLand(lat, lon) ? 1 : 0
        total++
        if (a === b) same++
        if (a && b) both++
        else if (a) onlyMask++
        else if (b) onlyOurs++
      }
    }
    return { cells: total, agree: same / total, landmaskLand: both + onlyMask, oursLand: both + onlyOurs, onlyLandmask: onlyMask, onlyOurs }
  } catch (e) {
    return { error: String(e.message || e) }
  }
}

// ── binary writer ─────────────────────────────────────────────────────────────
const pad4 = n => (n + 3) & ~3

function section(tag, payload) {
  const len = payload.byteLength
  const buf = Buffer.alloc(8 + pad4(len))
  buf.write(tag, 0, 4, "ascii")
  buf.writeUInt32LE(len, 4)
  Buffer.from(payload.buffer, payload.byteOffset, len).copy(buf, 8)
  return buf
}

function landPayload({ n, count, bits }) {
  const b = Buffer.alloc(8 + bits.length)
  b.writeUInt32LE(n, 0)
  b.writeUInt32LE(count, 4)
  Buffer.from(bits).copy(b, 8)
  return b
}

function stopPayload(stops) {
  const slugs = Buffer.from(stops.map(s => s.slug).join("\n"), "utf8")
  const n = stops.length
  const b = Buffer.alloc(4 + n * 8 + 4 + slugs.length)
  let o = b.writeUInt32LE(n, 0)
  for (const s of stops) o = b.writeFloatLE(s.lat, o)
  for (const s of stops) o = b.writeFloatLE(s.lon, o)
  o = b.writeUInt32LE(slugs.length, o)
  slugs.copy(b, o)
  return b
}

function arcPayload(legs) {
  const L = legs.length
  const total = legs.reduce((s, l) => s + l.points.length / 3, 0)
  const b = Buffer.alloc(4 + L * 12 + total * 12)
  let o = b.writeUInt32LE(L, 0)
  for (const l of legs) o = b.writeUInt32LE(l.points.length / 3, o)
  for (const l of legs) o = b.writeFloatLE(l.theta, o)
  for (const l of legs) o = b.writeFloatLE(l.lift, o)
  for (const l of legs) for (const v of l.points) o = b.writeFloatLE(v, o)
  return b
}

// ── main ──────────────────────────────────────────────────────────────────────
const t0 = performance.now()
const stops = await readStops()
const topoPath = require.resolve("world-atlas/land-110m.json")
const topo = JSON.parse(await readFile(topoPath, "utf8"))
if (!topo.objects?.land) throw new Error("land-110m.json: objects.land missing (world-atlas layout changed?)")
const geo = feature(topo, topo.objects.land)
const geoms = geo.type === "FeatureCollection" ? geo.features.map(f => f.geometry) : [geo.geometry]
const polygons = geoms.flatMap(g => (g.type === "MultiPolygon" ? g.coordinates : g.type === "Polygon" ? [g.coordinates] : []))
const { isLand, prepared } = makeLandTest(polygons)
const polar = prepared.flat().filter(r => r.polar !== 0)
log(`land-110m: ${polygons.length} polygons, ${prepared.flat().length} rings, ${polar.length} pole-enclosing (closed at ${polar.map(r => r.polar * 90).join(", ")}°)`)

const desktop = sampleLattice(LATTICE.desktop, isLand)
const mobile = sampleLattice(LATTICE.mobile, isLand)
log(`lattice ${LATTICE_ID}: desktop ${desktop.count.toLocaleString()} land of ${desktop.n.toLocaleString()} (${((desktop.count / desktop.n) * 100).toFixed(1)}%), mobile ${mobile.count.toLocaleString()} of ${mobile.n.toLocaleString()}`)

const cmp = await compareWithLandmask(isLand)
if (cmp.error) log(`landmask.json check skipped: ${cmp.error}`)
else log(`check vs landmask.json (global-land-mask, 1.25° cell centres, 78°N–58°S): ${(cmp.agree * 100).toFixed(2)}% of ${cmp.cells} cells agree (land: theirs ${cmp.landmaskLand}, ours ${cmp.oursLand}; only theirs ${cmp.onlyLandmask}, only ours ${cmp.onlyOurs})`)

for (const s of stops) if (!isLand(s.lat, s.lon)) log(`note: ${s.slug} (${s.lat}, ${s.lon}) falls in the sea at 1:110m (coastal city); fine, the dot sits on the coast`)

const legs = []
for (let i = 0; i + 1 < stops.length; i++) {
  const a = stops[i], b = stops[i + 1]
  legs.push(buildLeg(a.lat, a.lon, b.lat, b.lon))
}
log("legs:", legs.map((l, i) => `${stops[i].slug}→${stops[i + 1].slug} ${(l.theta * 180 / Math.PI).toFixed(1)}° lift ${l.lift.toFixed(3)} (${l.points.length / 3} pts)`).join("; "))

const sections = [
  section("LAND", landPayload(desktop)),
  section("LMOB", landPayload(mobile)),
  section("STOP", stopPayload(stops)),
  section("ARCS", arcPayload(legs)),
]
const header = Buffer.alloc(16)
header.write("DPGB", 0, 4, "ascii")
header.writeUInt16LE(1, 4)
header.writeUInt16LE(sections.length, 6)
const file = Buffer.concat([header, ...sections])
file.writeUInt32LE(file.length, 8)
await writeFile(OUT, file)
const gz = gzipSync(file, { level: 9 }).length
log(`wrote ${path.relative(ROOT, OUT)}: ${file.length.toLocaleString()} B raw, ${gz.toLocaleString()} B gzip (${(await stat(OUT)).size === file.length ? "ok" : "size mismatch"}) in ${Math.round(performance.now() - t0)} ms`)
