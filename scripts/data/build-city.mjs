#!/usr/bin/env node
/**
 * build-city.mjs — Manhattan buildings → CTY2 (one record per building)
 * Input:  data-raw/buildings.geojson (pre-filtered to Manhattan by fetch.mjs, base_bbl like '1%')
 * Output: apps/web/public/data/city.bin
 * Dataset: NYC Open Data Building Footprints ID: 5zhs-2jue (Socrata)
 *   Height field: height_roof (feet above ground). Geometry: MultiPolygon.
 *
 * Format CTY2 — one oriented box per building:
 *   magic       4 bytes  "CTY2"
 *   count       uint32   number of buildings
 *   per_record  uint8    7 (Float32 fields)
 *   padding     3 bytes  0x00
 *   data        count × 7 × Float32 LE: [cx, cz, w, d, angle, h, delay]
 *
 * Fields:
 *   cx, cz : projected centre of the oriented bounding box (scene units)
 *   w, d   : oriented width (along longest footprint edge) and depth (perpendicular)
 *   angle  : rotation to assign directly to mesh.rotation.y (radians)
 *   h      : height in scene units = hFt × 0.3048 × HEIGHT_SCALE
 *   delay  : 0–1 distance from Times Square (scene origin), normalized to max
 *
 * Filter (metres): keep ALL buildings inside Midtown (≈40.748–40.768°N) and FiDi
 *   (south of ≈40.715°N); outside those areas keep only buildings ≥ 12 m.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import { gzipSync } from "zlib"
import path from "path"

const ROOT = new URL("../../", import.meta.url).pathname
const LON0 = -73.9855, LAT0 = 40.758, K = 111320, HEIGHT_SCALE = 0.5
const cosLat = Math.cos(LAT0 * Math.PI / 180)
function project(lon, lat) { return [(lon - LON0) * cosLat * K, (lat - LAT0) * K] }

// Keep-everything areas (dense cores); elsewhere only tall buildings survive the filter.
const MIDTOWN_LAT = [40.748, 40.768]
const FIDI_LAT_MAX = 40.715
function inKeepArea(lat) {
  return (lat >= MIDTOWN_LAT[0] && lat <= MIDTOWN_LAT[1]) || lat < FIDI_LAT_MAX
}

const raw = JSON.parse(await readFile(path.join(ROOT, "data-raw/buildings.geojson"), "utf8"))

// First pass: build records and track max distance from Times Square for delay normalization.
const records = []
let maxDist = 0
let skippedShort = 0, skippedBad = 0

for (const f of raw.features) {
  const p = f.properties
  const hFt = parseFloat(p.height_roof ?? p.HEIGHTROOF ?? p.heightroof ?? "0")
  if (!(hFt > 0)) { skippedBad++; continue }
  const hM = hFt * 0.3048

  // Outer ring of the first polygon (Polygon or MultiPolygon).
  const g = f.geometry
  if (!g) { skippedBad++; continue }
  const ring = g.type === "Polygon" ? g.coordinates[0] : g.coordinates[0][0]
  if (!ring || ring.length < 4) { skippedBad++; continue }

  // Centroid in lon/lat for the area filter.
  let clon = 0, clat = 0
  for (const [lon, lat] of ring) { clon += lon; clat += lat }
  clon /= ring.length; clat /= ring.length

  if (hM < 12 && !inKeepArea(clat)) { skippedShort++; continue }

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
  if (!(w > 0) || !(d > 0)) { skippedBad++; continue }
  const uMid = (minU + maxU) / 2, vMid = (minV + maxV) / 2
  // OBB centre back in world XZ: uMid*u + vMid*v.
  const cx = uMid * ca - vMid * sa
  const cz = uMid * sa + vMid * ca
  // three.js rotation.y that aligns local +x with u and local +z with v is -a.
  const angle = -a

  const h = hM * HEIGHT_SCALE
  const dist = Math.hypot(cx, cz)
  if (dist > maxDist) maxDist = dist

  records.push({ cx, cz, w, d, angle, h, dist })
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
  buf.writeFloatLE(r.h, off); off += 4
  buf.writeFloatLE(delay, off); off += 4
}

const outDir = path.join(ROOT, "apps/web/public/data")
await mkdir(outDir, { recursive: true })
await writeFile(path.join(outDir, "city.bin"), buf)

const gz = gzipSync(buf)
console.log(`city.bin (CTY2): ${records.length} buildings`)
console.log(`  skipped: ${skippedShort} short/outside, ${skippedBad} invalid`)
console.log(`  raw ${(buf.length / 1e6).toFixed(2)} MB, gzip ${(gz.length / 1e6).toFixed(2)} MB`)
