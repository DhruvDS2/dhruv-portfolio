#!/usr/bin/env node
/**
 * build-city.mjs — Manhattan buildings → CTY2 (one record per building)
 * Input:  data-raw/buildings.geojson (pre-filtered to Manhattan by fetch.mjs, base_bbl like '1%')
 * Output: apps/web/public/data/city.bin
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
 * Format CTY2 — one oriented box per building:
 *   magic       4 bytes  "CTY2"
 *   count       uint32   number of buildings
 *   per_record  uint8    7 (Float32 fields)
 *   padding     3 bytes  0x00
 *   data        count × 7 × Float32 LE: [cx, cz, w, d, angle, hM, delay]
 *
 * Fields:
 *   cx, cz : projected centre of the oriented bounding box (scene units; 1 unit = 1 m)
 *   w, d   : oriented width (along longest footprint edge) and depth (perpendicular)
 *   angle  : rotation to assign directly to mesh.rotation.y (radians)
 *   hM     : roof height in METRES = height_roof (ft) × 0.3048. No scale is baked in; the
 *            shader applies verticalScale × UNITS_PER_METRE (constants.ts). Until D1 this
 *            field was metres × 0.5 (HEIGHT_SCALE, removed).
 *   delay  : 0–1 distance from Times Square (scene origin), normalized to max
 *
 * Height validation (per feature): missing / non-numeric / zero / negative heights are
 * dropped, and so is anything above MAX_PLAUSIBLE_M (count is printed; 0 in the 2026-11-21
 * data, where the tallest roof is 472.4 m). Values are never adjusted, only kept or dropped.
 *
 * Filter (metres): keep ALL buildings inside Midtown (≈40.748–40.768°N) and FiDi
 *   (south of ≈40.715°N); outside those areas keep only buildings ≥ 12 m.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import { gzipSync } from "zlib"
import path from "path"
import { project } from "./projection.mjs"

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

const raw = JSON.parse(await readFile(path.join(ROOT, "data-raw/buildings.geojson"), "utf8"))

// Height drop counters (D1): each feature lands in at most one bucket.
const drop = { missing: 0, nonNumeric: 0, zero: 0, negative: 0, implausible: 0 }
let skippedShort = 0, skippedGeom = 0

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

// First pass: build records and track max distance from Times Square for delay normalization.
const records = []
let maxDist = 0

for (const f of raw.features) {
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

  if (hM < MIN_HEIGHT_OUTSIDE_M && !inKeepArea(clat)) { skippedShort++; continue }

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

  const dist = Math.hypot(cx, cz)
  if (dist > maxDist) maxDist = dist

  records.push({ cx, cz, w, d, angle, hM, dist })
}

const dropped = drop.missing + drop.nonNumeric + drop.zero + drop.negative + drop.implausible
// A schema change (renamed field) would show up as "everything missing" — fail loudly.
if (drop.missing + drop.nonNumeric > raw.features.length * 0.05) {
  console.error(`height_roof missing/non-numeric on ${drop.missing + drop.nonNumeric}/${raw.features.length} features — dataset schema changed? Re-verify fields.`)
  process.exit(1)
}

// Second pass: normalize delay and pack.
const FIELDS = 7
const headerBytes = 12 // 4 magic + 4 count + 1 per_record + 3 pad
const buf = Buffer.allocUnsafe(headerBytes + records.length * FIELDS * 4)
let off = 0
buf.write("CTY2", off); off += 4
buf.writeUInt32LE(records.length, off); off += 4
buf.writeUInt8(FIELDS, off); off += 1
buf.writeUInt8(0, off); buf.writeUInt8(0, off + 1); buf.writeUInt8(0, off + 2); off += 3
for (const r of records) {
  const delay = maxDist > 0 ? r.dist / maxDist : 0
  buf.writeFloatLE(r.cx, off); off += 4
  buf.writeFloatLE(r.cz, off); off += 4
  buf.writeFloatLE(r.w, off); off += 4
  buf.writeFloatLE(r.d, off); off += 4
  buf.writeFloatLE(r.angle, off); off += 4
  buf.writeFloatLE(r.hM, off); off += 4
  buf.writeFloatLE(delay, off); off += 4
}

const outDir = path.join(ROOT, "apps/web/public/data")
await mkdir(outDir, { recursive: true })
await writeFile(path.join(outDir, "city.bin"), buf)

const gz = gzipSync(buf)
console.log(`city.bin (CTY2, heights in metres): ${records.length} buildings from ${raw.features.length} features`)
console.log(`  dropped for height: ${dropped} (missing ${drop.missing}, non-numeric ${drop.nonNumeric}, zero ${drop.zero}, negative ${drop.negative}, > ${MAX_PLAUSIBLE_M} m ${drop.implausible})`)
console.log(`  skipped: ${skippedShort} under ${MIN_HEIGHT_OUTSIDE_M} m outside Midtown/FiDi, ${skippedGeom} bad geometry`)
console.log(`  raw ${(buf.length / 1e6).toFixed(2)} MB, gzip ${(gz.length / 1e6).toFixed(2)} MB`)
