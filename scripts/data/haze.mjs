/**
 * haze.mjs — the "more city" haze beyond the scope edge (city final run, decision 1; lane C1)
 *   → apps/web/public/data/haze.bin, drawn by packages/city/src/scene/Haze.tsx (dim point lights +
 *   faint low silhouettes, never interactive).
 *
 * Written by build-city.mjs (no separate `npm run data` step): it parses every footprint anyway, and
 * the haze is exactly what it drops. Real data only, nothing invented or jittered:
 *   - Manhattan (5zhs-2jue base_bbl '1', data-raw/buildings.geojson, every height) OUTSIDE the scope:
 *     north of 110th St (Harlem → Inwood) and the islands off the main island (Roosevelt,
 *     Randalls/Wards, Governors, Liberty, Ellis);
 *   - the outer-borough towers (data-raw/buildings-outer.geojson: Bronx / Brooklyn / Queens towers
 *     ≥ 30 m, and ≥ 20 m in the Downtown Brooklyn and LIC boxes; fetch.mjs `haze`). Staten Island's
 *     40 towers are in the 2026-11-22 file too (lane SI's query); only the St George ones are
 *     within MAX_EDGE_M (8 points on 2026-11-22).
 *   Same parsing and validation as city.bin (height_roof feet → metres; missing / zero / > 560 m
 *   dropped), same oriented box (centre, w, d, angle).
 *   Across the Hudson (New Jersey) there is no point: NJ isn't in NYC Open Data.
 *
 * Downsampling (deterministic): every candidate with its centre ≤ MAX_EDGE_M from the scope edge goes
 * into a grid whose cell grows with that distance (cell = g0 · 2^level, level = ⌊log2(1 + edge / LEVEL_M)⌋),
 * and the TALLEST footprint per cell is kept (ties: the earlier one in fetch order). g0 is the smallest
 * value on a 1 m step that keeps the count ≤ target (SCOPE.haze.points in constants.ts). So the field
 * is densest at the edge, where it shows, and thins out into the distance.
 *
 * ── Format HAZ1 (little-endian, planar) ──────────────────────────────────────────────────────────
 *   magic   4 bytes  "HAZ1"
 *   count   uint32   number of points (n)
 *   flags   uint32   0
 *   then n-length arrays, one after another (12 + 12·n bytes in all; every Int16/Uint16 array starts
 *   at an even offset):
 *     Int16  x        oriented-box centre, scene metres (shared projection; |x| < 32 km)
 *     Int16  z        ditto (north = −z)
 *     Uint16 hDm      roof height in DECIMETRES (height_roof × 0.3048 × 10, rounded)
 *     Uint16 edgeM    distance from the centre to the scope edge (bounds.json clip ring), metres
 *     Uint8  w        oriented width, metres (rounded, 1…255)
 *     Uint8  d        oriented depth, metres (rounded, 1…255)
 *     Uint8  angle    rotation.y mod π, as round(angle / π · 256) mod 256
 *     Uint8  borough  base_bbl borough (1 Manhattan, 2 Bronx, 3 Brooklyn, 4 Queens, 5 Staten Island)
 *   Points are sorted by edgeM (nearest first), so a reader may draw a prefix for a cheaper field.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import { gzipSync } from "zlib"
import path from "path"
import { pathToFileURL } from "url"

const ROOT = new URL("../../", import.meta.url).pathname
export const HAZE_OUT = path.join(ROOT, "apps/web/public/data/haze.bin")
export const MAX_EDGE_M = 9000  // beyond this the renderer's fade is ≈ 0; nothing is written
const LEVEL_M = 1200            // the cell doubles at 1.2, 3.6, 8.4 km from the edge

// SCOPE.haze.points from the frozen contract (constants.ts; Node ≥ 22.6 imports the .ts directly).
// Older Nodes fall back to reading the literal (as zones.mjs loadZoneDefs does).
async function targetPoints() {
  const file = path.join(ROOT, "packages/city/src/constants.ts")
  let n
  try { n = (await import(pathToFileURL(file).href)).SCOPE?.haze?.points } catch { /* fall through */ }
  if (n === undefined) n = Number((await readFile(file, "utf8")).match(/haze:\s*\{\s*points:\s*(\d+)/)?.[1])
  if (!Number.isInteger(n) || n <= 0) throw new Error("SCOPE.haze.points missing from constants.ts")
  return n
}

// Distance from (x, z) to a closed ring (open-ring input).
export function edgeDistance(x, z, ring) {
  let d = Infinity
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0], az = ring[j][1], bx = ring[i][0], bz = ring[i][1]
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
    const e = Math.hypot(x - (ax + t * dx), z - (az + t * dz))
    if (e < d) d = e
  }
  return d
}

function thin(cands, g0) {
  const best = new Map()
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i]
    const level = Math.floor(Math.log2(1 + c.edgeM / LEVEL_M))
    const cell = g0 * 2 ** level
    const key = `${level}:${Math.floor(c.x / cell)}:${Math.floor(c.z / cell)}`
    const prev = best.get(key)
    if (prev === undefined || c.hM > cands[prev].hM) best.set(key, i)
  }
  return [...best.values()].sort((a, b) => a - b).map(i => cands[i])
}

/**
 * candidates: [{ x, z, w, d, angle, hM, borough }] in fetch order (build-city.mjs); scope: buildScope().
 * Writes haze.bin; returns a summary for the log.
 */
export async function writeHaze(candidates, scope) {
  const clip = scope.bounds.clip
  const target = await targetPoints()
  const near = []
  for (const c of candidates) {
    const edgeM = edgeDistance(c.x, c.z, clip)
    if (edgeM <= MAX_EDGE_M) near.push({ ...c, edgeM })
  }
  let g0 = 10, pts = thin(near, g0)
  while (pts.length > target) pts = thin(near, ++g0)
  pts.sort((a, b) => a.edgeM - b.edgeM) // stable: ties keep fetch order

  const n = pts.length
  const buf = Buffer.alloc(12 + 12 * n)
  buf.write("HAZ1", 0); buf.writeUInt32LE(n, 4); buf.writeUInt32LE(0, 8)
  const o = { x: 12, z: 12 + 2 * n, h: 12 + 4 * n, e: 12 + 6 * n, w: 12 + 8 * n, d: 12 + 9 * n, a: 12 + 10 * n, b: 12 + 11 * n }
  const clampI16 = (v) => { const r = Math.round(v); if (r < -32768 || r > 32767) throw new Error(`haze point ${v} m out of Int16 range`); return r }
  const u8 = (v) => Math.max(1, Math.min(255, Math.round(v)))
  pts.forEach((p, i) => {
    buf.writeInt16LE(clampI16(p.x), o.x + 2 * i)
    buf.writeInt16LE(clampI16(p.z), o.z + 2 * i)
    buf.writeUInt16LE(Math.min(65535, Math.round(p.hM * 10)), o.h + 2 * i)
    buf.writeUInt16LE(Math.min(65535, Math.round(p.edgeM)), o.e + 2 * i)
    buf.writeUInt8(u8(p.w), o.w + i)
    buf.writeUInt8(u8(p.d), o.d + i)
    const a = ((p.angle % Math.PI) + Math.PI) % Math.PI
    buf.writeUInt8(Math.round((a / Math.PI) * 256) % 256, o.a + i)
    buf.writeUInt8(p.borough, o.b + i)
  })
  await mkdir(path.dirname(HAZE_OUT), { recursive: true })
  await writeFile(HAZE_OUT, buf)

  const by = {}
  for (const p of pts) by[p.borough] = (by[p.borough] ?? 0) + 1
  return { candidates: candidates.length, near: near.length, points: n, target, g0, by, raw: buf.length, gzip: gzipSync(buf).length, maxEdge: n ? pts[n - 1].edgeM : 0 }
}
