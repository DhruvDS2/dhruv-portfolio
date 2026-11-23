#!/usr/bin/env node
/**
 * build-city.mjs — NYC buildings → CTY3 (one record per building + a precomputed META trailer)
 * Input:  data-raw/buildings.geojson        Manhattan (fetch.mjs, base_bbl like '1%')
 *         data-raw/buildings-outer.geojson  Bronx / Brooklyn / Queens towers (fetch.mjs `haze`; haze only)
 *         the scope (bounds.mjs buildScope(): Manhattan's main island south of 110th St)
 * Output: apps/web/public/data/city.bin     Manhattan inside the scope (city final run, decision 1)
 *         apps/web/public/data/haze.bin     everything dropped, downsampled (haze.mjs; never interactive)
 * Dataset: NYC Open Data Building Footprints ID: 5zhs-2jue (Socrata)
 *
 * Verified field facts (Lane D, D1, 2026-11-21, against data-raw/buildings.geojson
 * as downloaded 2026-11-21 15:11 by fetch.mjs):
 *   - 45,172 features, below the request's $limit of 50,000, so the download isn't truncated.
 *     Every base_bbl starts with '1' (Manhattan).
 *   - Geometry: every feature is a MultiPolygon holding exactly ONE polygon (0 with more),
 *     so coordinates[0][0] is the whole outer ring.
 *   - height_roof: present on all 45,172 features and ALWAYS a JSON *string* holding a
 *     plain decimal ("41.01", "1238.79032716"); 0 missing, 0 non-numeric.
 *     Unit: FEET above ground, per the dataset docs recorded in fetch.mjs (2026-11-20).
 *     Not re-checked online in this session (no network), but the data is consistent with
 *     feet: the maximum is 1550, which is 472.4 m as feet and impossible as metres.
 *     It is the ROOF height: spires and antennas aren't included.
 *   - Value counts: 74 are exactly "0" (dropped here), 0 negative, 0 above 560 m;
 *     smallest positive value is 1 ft. Raw range in feet: median 58.26, p99 412.06, max 1550.
 *   - Other fields we don't use: ground_elevation (string, feet, −16..273), feature_code
 *     (2100 is the most common at 44,603; 5100, 5110, 2110 and 1000–1006 also occur).
 *     No filtering on feature_code is done here.
 *   - Re-run `node scripts/data/stats.mjs` to see the distribution and landmark matches.
 *
 * Format CTY3 — one oriented box per building (PERF-RUN item 1, part 6; CTY2 + a trailer):
 *   magic       4 bytes  "CTY3" ("CTY2" files have no trailer; readers accept both)
 *   count       uint32   number of buildings
 *   per_record  uint8    8 (Float32 fields; was 7 before v1 part 5 — readers use this stride)
 *   padding     3 bytes  0x00
 *   data        count × 8 × Float32 LE: [cx, cz, w, d, angle, hM, delay, borough]
 *               The records ARE the GPU instance buffer: Buildings.tsx binds them as two
 *               interleaved vec4 attributes (cx,cz,w,d | angle,hM,delay,borough) and places each
 *               box in the vertex shader, so loading is an upload with no per-building JS.
 *   trailer     "META" + uint32 byteLength + UTF-8 JSON (CityMeta in packages/city/src/loaders.ts):
 *               the whole-city numbers the client used to compute at load, computed here from
 *               the packed Float32 records with the client's exact formulas (bit-identical):
 *                 p90M                Manhattan's 90th-percentile roof (nearest rank, Buildings.tsx)
 *                 gridAngleManhattan  area-weighted axial mean of the angles mod 90°, Manhattan
 *                                     only (Buildings.tsx sideLight)
 *                 gridAngleAll        the same over every record (landmarks/sites.ts gridAngle)
 *                 bounds              min/max of cx ± w/2, cz ± d/2 and the tallest hM (City.tsx
 *                                     computeBounds)
 *   ROOF chunk (lane R2, REALISM RUN, Nov 23; after META, optional): "ROOF" + uint32 byteLength (= count × 4)
 *               + count × [r, g, b, facade] uint8, in record order. r, g, b = the roof colour (sRGB) sampled
 *               from the committed orthoimagery (apps/web/public/ortho/17, ortho.mjs) over the inner 60% of
 *               the footprint box (median of a 5 × 5 grid; roofs.mjs); facade = the day wall class
 *               (0 brick, 1 stone, 2 panel, 3 glass) from construction_year + height (roofs.mjs
 *               facadeKind). Written only when the ortho tiles exist; readers that don't know the chunk
 *               ignore it (parse.ts reads META at the end of the records, then an optional ROOF).
 *   Record order: fetch order (base_bbl, :id). Since lane C1 (city final run, Nov 22) every record is
 *   Manhattan inside the scope, so the file is the old Manhattan records with the out-of-scope ones
 *   removed (same order, same fields 0–5 and 7; `delay` re-normalised to the new farthest record),
 *   and gridAngleAll = gridAngleManhattan.
 *
 * Fields:
 *   cx, cz : projected centre of the oriented bounding box (scene units; 1 unit = 1 m)
 *   w, d   : oriented width (along longest footprint edge) and depth (perpendicular)
 *   angle  : rotation to assign directly to mesh.rotation.y (radians)
 *   hM     : roof height in METRES = height_roof (ft) × 0.3048. No scale is baked in; the
 *            shader applies verticalScale × UNITS_PER_METRE (constants.ts). Until D1 this
 *            field was metres × 0.5 (HEIGHT_SCALE, removed).
 *   delay  : 0–1 distance from Times Square (scene origin), normalized to the farthest
 *            MANHATTAN record and clamped to 1
 *   borough: borough code from base_bbl's first digit (1 MN, 2 BX, 3 BK, 4 QN, 5 SI). Stored as
 *            a float (exact for small integers). Always 1 since lane C1; kept so the format and
 *            every reader stay unchanged.
 *
 * Height validation (per feature): missing / non-numeric / zero / negative heights are
 * dropped, and so is anything above MAX_PLAUSIBLE_M (count is printed; 0 in the 2026-11-21
 * data, where the tallest roof is 472.4 m). Values are never adjusted, only kept or dropped.
 *
 * Filter (metres):
 *   Scope (lane C1, decision 1): a Manhattan record is kept only if its oriented-box centre (cx, cz)
 *     is inside the scope clip (bounds.json; strict point-in-polygon, no tolerance: check-orientation
 *     asserts the same). Out-of-scope Manhattan records (north of 110th St, the other islands) and
 *     every outer-borough record go to the haze instead (haze.mjs), before the height filter below;
 *     a pier tip (centre < PIER_M off the coast south of 110th; 3 on 2026-11-22) goes to neither.
 *   Manhattan: keep ALL buildings inside Midtown (≈40.748–40.768°N) and FiDi
 *     (south of ≈40.715°N); outside those areas keep only buildings ≥ 12 m.
 *   The outer boroughs and Staten Island (v1 part 5, lane SI) are no longer in city.bin; their
 *     rules (scripts/data/outer.mjs, deleted by lane C1) live on only as fetch.mjs's `haze` query.
 *   A record whose base_bbl borough doesn't match its file (or is malformed) is dropped and
 *   counted (0 on 2026-11-21).
 *
 * Outer-borough fields (data-raw/buildings-outer.geojson, fetched 2026-11-21; re-fetched
 * 2026-11-22 with Staten Island, the 3,269 Bronx/Brooklyn/Queens rows byte-identical): same schema
 * and parsing as Manhattan (height_roof a numeric string in feet, one polygon per
 * MultiPolygon); fetch.mjs selects only the_geom, base_bbl, bin, name, height_roof,
 * feature_code.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import { gzipSync } from "zlib"
import path from "path"
import { existsSync } from "fs"
import { project } from "./projection.mjs"
import { buildScope } from "./bounds.mjs"
import { writeHaze, edgeDistance } from "./haze.mjs"
import { sampleRoofs, facadeKind, roofChunk, FACADE } from "./roofs.mjs"

// Borough codes: the first digit of a footprint's base_bbl (NYC Dept. of Finance BBL), the same
// numbering as gthc-hcne's borocode (was scripts/data/outer.mjs).
const BOROUGH = { manhattan: 1, bronx: 2, brooklyn: 3, queens: 4, statenIsland: 5 }
const BOROUGH_NAME = { 1: "Manhattan", 2: "Bronx", 3: "Brooklyn", 4: "Queens", 5: "Staten Island" }
const OUTER_BOROUGHS = [BOROUGH.bronx, BOROUGH.brooklyn, BOROUGH.queens, BOROUGH.statenIsland]
function boroughOf(baseBbl) { // "3012340056" → 3; 0 when missing or malformed
  const c = typeof baseBbl === "string" ? baseBbl.charCodeAt(0) - 48 : NaN
  return c >= 1 && c <= 5 ? c : 0
}

const ROOT = new URL("../../", import.meta.url).pathname
const FT_TO_M = 0.3048
const MAX_PLAUSIBLE_M = 560 // sanity cap only; nothing in Manhattan's roof data comes close
const NUMERIC = /^-?\d+(\.\d+)?$/

// Keep-everything areas (dense cores); elsewhere only tall buildings survive the filter.
const MIDTOWN_LAT = [40.748, 40.768]
const FIDI_LAT_MAX = 40.715
const MIN_HEIGHT_OUTSIDE_M = 12
function inKeepArea(lat) {
  return (lat >= MIDTOWN_LAT[0] && lat <= MIDTOWN_LAT[1]) || lat < FIDI_LAT_MAX
}

const OUTER_RAW = path.join(ROOT, "data-raw/buildings-outer.geojson")
if (!existsSync(OUTER_RAW)) { console.error(`${path.relative(ROOT, OUTER_RAW)} missing (the haze source): run node scripts/data/fetch.mjs --only haze`); process.exit(1) }
const scope = await buildScope()
const raw = JSON.parse(await readFile(path.join(ROOT, "data-raw/buildings.geojson"), "utf8"))
const outer = JSON.parse(await readFile(OUTER_RAW, "utf8"))
// [features, boroughs that file may hold]
const SOURCES = [[raw.features, [BOROUGH.manhattan]], [outer.features, OUTER_BOROUGHS]]
const totalFeatures = raw.features.length + outer.features.length

// Height drop counters (D1): each feature lands in at most one bucket.
const drop = { missing: 0, nonNumeric: 0, zero: 0, negative: 0, implausible: 0 }
let skippedShort = 0, skippedGeom = 0, skippedBorough = 0
// Out of scope (→ haze): Manhattan north of 110th, Manhattan off the main island south of it
// (other islands, pier tips), and the outer boroughs.
// A Manhattan footprint south of 110th whose centre is off the 4 m coast but this close to it is a
// pier tip (3 on 2026-11-22, all ≤ 26 m out, Midtown Hudson River piers; the next one out is Roosevelt
// Island at 237 m): neither city nor haze, so no ghost box stands at the city's own edge.
const PIER_M = 100
const out = { north110: 0, offIsland: 0, outer: 0, pier: 0 }
const offIsland = [] // the tallest off-island Manhattan records south of 110th, for the log
const haze = []      // haze candidates, fetch order

// Parse height_roof (string, feet) → metres, or null with the reason counted.
function heightMetres(props) {
  const v = props?.height_roof
  if (v === undefined || v === null || v === "") { drop.missing++; return null }
  const s = typeof v === "number" ? String(v) : v
  if (typeof s !== "string" || !NUMERIC.test(s.trim())) { drop.nonNumeric++; return null }
  const ft = Number(s)
  if (ft === 0) { drop.zero++; return null }
  if (ft < 0) { drop.negative++; return null }
  const m = ft * FT_TO_M
  if (m > MAX_PLAUSIBLE_M) { drop.implausible++; return null }
  return m
}

// First pass: build records and track Manhattan's max distance from Times Square for delay normalization.
const records = []
let maxDist = 0

for (const [features, allowed] of SOURCES) for (const f of features) {
  const borough = boroughOf(f.properties?.base_bbl)
  if (!allowed.includes(borough)) { skippedBorough++; continue }
  const hM = heightMetres(f.properties)
  if (hM === null) continue

  // Outer ring of the first polygon (Polygon or MultiPolygon).
  const g = f.geometry
  if (!g) { skippedGeom++; continue }
  const ring = g.type === "Polygon" ? g.coordinates[0] : g.coordinates[0][0]
  if (!ring || ring.length < 4) { skippedGeom++; continue }

  // Centroid in lon/lat for the area filter.
  let clon = 0, clat = 0
  for (const [lon, lat] of ring) { clon += lon; clat += lat }
  clon /= ring.length; clat /= ring.length

  // Project ring to scene coords.
  const pts = ring.map(([lon, lat]) => project(lon, lat))

  // Longest edge → orientation angle a.
  let bestLen = -1, a = 0
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1]
    const dx = x1 - x0, dz = z1 - z0
    const len = dx * dx + dz * dz
    if (len > bestLen) { bestLen = len; a = Math.atan2(dz, dx) }
  }
  const ca = Math.cos(a), sa = Math.sin(a)
  // u = (ca, sa) along longest edge; v = (-sa, ca) perpendicular.
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
  for (const [x, z] of pts) {
    const pu = x * ca + z * sa
    const pv = -x * sa + z * ca
    if (pu < minU) minU = pu; if (pu > maxU) maxU = pu
    if (pv < minV) minV = pv; if (pv > maxV) maxV = pv
  }
  const w = maxU - minU
  const d = maxV - minV
  if (!(w > 0) || !(d > 0)) { skippedGeom++; continue }
  const uMid = (minU + maxU) / 2, vMid = (minV + maxV) / 2
  // OBB centre back in world XZ: uMid*u + vMid*v.
  const cx = uMid * ca - vMid * sa
  const cz = uMid * sa + vMid * ca
  // three.js rotation.y that aligns local +x with u and local +z with v is -a.
  const angle = -a

  // Scope first: everything outside it is haze, whatever its height.
  if (borough !== BOROUGH.manhattan || !scope.inside(cx, cz)) {
    haze.push({ x: cx, z: cz, w, d, angle, hM, borough })
    if (borough !== BOROUGH.manhattan) out.outer++
    else if (scope.northOf(cx, cz)) out.north110++
    else if (edgeDistance(cx, cz, scope.bounds.clip) < PIER_M) { haze.pop(); out.pier++ }
    else { out.offIsland++; offIsland.push({ hM, lat: clat, lon: clon, bin: f.properties?.bin, name: f.properties?.name }) }
    continue
  }
  if (hM < MIN_HEIGHT_OUTSIDE_M && !inKeepArea(clat)) { skippedShort++; continue }

  const dist = Math.hypot(cx, cz)
  if (dist > maxDist) maxDist = dist

  records.push({ cx, cz, w, d, angle, hM, dist, borough, year: f.properties?.construction_year })
}

const dropped = drop.missing + drop.nonNumeric + drop.zero + drop.negative + drop.implausible
// A schema change (renamed field) would show up as "everything missing" — fail loudly.
if (drop.missing + drop.nonNumeric > totalFeatures * 0.05) {
  console.error(`height_roof missing/non-numeric on ${drop.missing + drop.nonNumeric}/${totalFeatures} features — dataset schema changed? Re-verify fields.`)
  process.exit(1)
}

// Second pass: normalize delay and pack.
const FIELDS = 8
const headerBytes = 12 // 4 magic + 4 count + 1 per_record + 3 pad
const body = Buffer.allocUnsafe(headerBytes + records.length * FIELDS * 4)
const buf = body
let off = 0
buf.write("CTY3", off); off += 4
buf.writeUInt32LE(records.length, off); off += 4
buf.writeUInt8(FIELDS, off); off += 1
buf.writeUInt8(0, off); buf.writeUInt8(0, off + 1); buf.writeUInt8(0, off + 2); off += 3
for (const r of records) {
  const delay = maxDist > 0 ? Math.min(1, r.dist / maxDist) : 0
  buf.writeFloatLE(r.cx, off); off += 4
  buf.writeFloatLE(r.cz, off); off += 4
  buf.writeFloatLE(r.w, off); off += 4
  buf.writeFloatLE(r.d, off); off += 4
  buf.writeFloatLE(r.angle, off); off += 4
  buf.writeFloatLE(r.hM, off); off += 4
  buf.writeFloatLE(delay, off); off += 4
  buf.writeFloatLE(r.borough, off); off += 4
}

// META trailer: computed from the packed Float32 records (not the doubles above), with the same
// formulas and summation order as the client, so a reader gets bit-identical numbers.
const recs = new Float32Array(body.buffer.slice(body.byteOffset + headerBytes, body.byteOffset + body.length))
const meta = cityMeta(recs, records.length, FIELDS)
const metaJson = Buffer.from(JSON.stringify(meta), "utf8")
const trailer = Buffer.alloc(8)
trailer.write("META", 0)
trailer.writeUInt32LE(metaJson.length, 4)
// ROOF chunk (lane R2): roof colours from the committed orthoimagery + the facade class. Sampled at the
// packed Float32 box (the same numbers the client places), so the samples land where the roofs are drawn.
const ORTHO_DIR = path.join(ROOT, "apps/web/public/ortho")
const packed = records.map((_, i) => ({ cx: recs[i * FIELDS], cz: recs[i * FIELDS + 1], w: recs[i * FIELDS + 2], d: recs[i * FIELDS + 3], angle: recs[i * FIELDS + 4] }))
const roofs = await sampleRoofs(packed, ORTHO_DIR)
const kinds = records.map(r => facadeKind(r.year, r.hM))
let roofTail = Buffer.alloc(0)
if (roofs) {
  const chunk = roofChunk(roofs.rgb, kinds)
  const head = Buffer.alloc(8)
  head.write("ROOF", 0)
  head.writeUInt32LE(chunk.length, 4)
  roofTail = Buffer.concat([head, chunk])
}
const file = Buffer.concat([body, trailer, metaJson, roofTail])

const outDir = path.join(ROOT, "apps/web/public/data")
await mkdir(outDir, { recursive: true })
await writeFile(path.join(outDir, "city.bin"), file)

function cityMeta(data, count, stride) {
  const F = { cx: 0, cz: 1, w: 2, d: 3, angle: 4, h: 5, borough: 7 }
  const manhattanH = []
  let cm = 0, sm = 0, ca = 0, sa = 0
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxH = 0
  for (let i = 0; i < count; i++) {
    const o = i * stride
    const outerRec = data[o + F.borough] !== BOROUGH.manhattan
    const area = data[o + F.w] * data[o + F.d], a = data[o + F.angle]
    ca += area * Math.cos(4 * a); sa += area * Math.sin(4 * a)
    if (!outerRec) { cm += area * Math.cos(4 * a); sm += area * Math.sin(4 * a); manhattanH.push(data[o + F.h]) }
    const cx = data[o + F.cx], cz = data[o + F.cz], hw = data[o + F.w] * 0.5, hd = data[o + F.d] * 0.5, h = data[o + F.h]
    if (cx - hw < minX) minX = cx - hw
    if (cx + hw > maxX) maxX = cx + hw
    if (cz - hd < minZ) minZ = cz - hd
    if (cz + hd > maxZ) maxZ = cz + hd
    if (h > maxH) maxH = h
  }
  const sorted = Float32Array.from(manhattanH).sort()
  const p90 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(0.9 * (sorted.length - 1)))] : 1
  return {
    version: 3,
    manhattanCount: manhattanH.length,
    p90M: p90,
    gridAngleManhattan: Math.atan2(sm, cm) / 4,
    gridAngleAll: Math.atan2(sa, ca) / 4,
    bounds: { minX, maxX, minZ, maxZ, maxHM: maxH },
  }
}

const gz = gzipSync(file)
console.log(`city.bin (CTY3, ${FIELDS} fields, heights in metres, META ${metaJson.length} B): ${records.length} buildings (Manhattan inside the scope) from ${totalFeatures} features`)
console.log(`  meta: p90 ${meta.p90M.toFixed(2)} m (Manhattan ${meta.manhattanCount}), grid ${(meta.gridAngleManhattan * 180 / Math.PI).toFixed(2)}° / all ${(meta.gridAngleAll * 180 / Math.PI).toFixed(2)}°, tallest ${meta.bounds.maxHM.toFixed(1)} m`)
console.log(`  dropped for height: ${dropped} (missing ${drop.missing}, non-numeric ${drop.nonNumeric}, zero ${drop.zero}, negative ${drop.negative}, > ${MAX_PLAUSIBLE_M} m ${drop.implausible})`)
console.log(`  out of scope (→ haze candidates): ${haze.length} = Manhattan north of 110th St ${out.north110}, Manhattan's other islands south of it ${out.offIsland}, outer boroughs ${out.outer}; ${out.pier} pier tips < ${PIER_M} m off the coast dropped`)
offIsland.sort((a, b) => b.hM - a.hM)
console.log(`    tallest on the other islands south of 110th: ${offIsland.slice(0, 4).map(o => `${o.name ?? "BIN " + o.bin} ${o.hM.toFixed(0)} m (${o.lat.toFixed(4)}, ${o.lon.toFixed(4)})`).join("; ")}`)
console.log(`  skipped: ${skippedShort} short (Manhattan < ${MIN_HEIGHT_OUTSIDE_M} m outside Midtown/FiDi), ${skippedGeom} bad geometry, ${skippedBorough} wrong/malformed borough`)
if (roofs) {
  const byKind = Object.fromEntries(Object.entries(FACADE).map(([k, v]) => [k, kinds.filter(x => x === v).length]))
  console.log(`  ROOF chunk: ${records.length} roof colours from ${roofs.tiles} z17 ortho tiles (${roofs.noData} without imagery), facades ${Object.entries(byKind).map(([k, n]) => `${k} ${n}`).join(", ")}`)
} else console.log("  ROOF chunk: skipped (apps/web/public/ortho/index.json missing: run node scripts/data/ortho.mjs)")
console.log(`  raw ${(file.length / 1e6).toFixed(2)} MB, gzip ${(gz.length / 1e6).toFixed(2)} MB`)

const hz = await writeHaze(haze, scope)
console.log(`haze.bin (HAZ1): ${hz.points} points (target ${hz.target}) from ${hz.near} candidates ≤ 9 km from the scope edge (${hz.candidates} in all), cell ${hz.g0} m at the edge; ` +
  Object.entries(hz.by).map(([c, n]) => `${BOROUGH_NAME[c]} ${n}`).join(", ") + `; farthest ${hz.maxEdge.toFixed(0)} m; raw ${(hz.raw / 1024).toFixed(1)} KB, gzip ${(hz.gzip / 1024).toFixed(1)} KB`)
