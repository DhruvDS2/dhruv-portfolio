#!/usr/bin/env node
/**
 * stats.mjs — what's in city.bin: height distribution + landmark matches (D1, shared with B1)
 *
 *   node scripts/data/stats.mjs                 # print to stdout
 *   node scripts/data/stats.mjs | tee docs/screens/d1/stats.txt
 *
 * Reads:
 *   apps/web/public/data/city.bin    (required) CTY3 (or CTY2): count × [cx, cz, w, d, angle, hM, delay, borough]
 *                                    (CTY3 adds a META trailer, build-city.mjs; printed below)
 *                                    (stride from the header; 7-field files have no borough)
 *   apps/web/public/data/bounds.json (optional) the scope (lane C1): clip size and area
 *   apps/web/public/data/haze.bin    (optional) the haze field beyond the scope (HAZ1, haze.mjs)
 *   data-raw/buildings.geojson       (optional; gitignored) raw footprints for exact
 *                                    point-in-polygon matching + height_roof field checks.
 *                                    Without it, matching falls back to the oriented boxes.
 *
 * Landmark matching (CITY-BUILD.md §2.5 lat/lon, B1 rule):
 *   1. the building whose FOOTPRINT contains the point (raw geojson, outer ring). If more
 *      than one footprint contains it, all are listed and the tallest is used (the rule is
 *      printed with the table). The city.bin record is the one whose oriented box contains
 *      the point and whose height equals that footprint's height_roof in metres (±0.01 m).
 *   2. else the city.bin record with the nearest centre within 60 m.
 *   Without the raw file, step 1 uses city.bin's oriented boxes (smallest box containing it).
 *
 * Heights are printed as stored; nothing is adjusted toward expected values.
 * The §2.5 heights come from the brief (CITY-BUILD.md §2.5) and weren't re-checked here
 * (no network). height_roof is the ROOF height (no spires or antennas).
 */
import { readFile } from "fs/promises"
import { existsSync } from "fs"
import { gzipSync } from "zlib"
import path from "path"
import { project, LON0, LAT0, K, cosLat } from "./projection.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
const CITY = path.join(ROOT, "apps/web/public/data/city.bin")
const RAW = path.join(ROOT, "data-raw/buildings.geojson")
const FT_TO_M = 0.3048
const NEAREST_MAX_M = 60

// CITY-BUILD.md §2.5 (heights: from the brief, not verified in this script).
const LANDMARKS = [
  { id: "owtc", name: "One World Trade Center", lat: 40.7127, lon: -74.0134, heightM: 541 },
  { id: "esb", name: "Empire State Building", lat: 40.7484, lon: -73.9857, heightM: 443 },
  { id: "chrysler", name: "Chrysler Building", lat: 40.7516, lon: -73.9755, heightM: 319 },
  { id: "vanderbilt", name: "One Vanderbilt", lat: 40.7531, lon: -73.9787, heightM: 427 },
  { id: "432park", name: "432 Park Avenue", lat: 40.7616, lon: -73.9719, heightM: 426 },
  { id: "jpmc", name: "270 Park Avenue (JPMorgan Chase)", lat: 40.7557, lon: -73.9752, heightM: 423 },
  { id: "30hy", name: "30 Hudson Yards", lat: 40.7536, lon: -74.0019, heightM: 387 },
  { id: "30rock", name: "30 Rockefeller Plaza", lat: 40.7587, lon: -73.9787, heightM: 259 },
  { id: "flatiron", name: "Flatiron Building", lat: 40.7411, lon: -73.9897, heightM: 87 },
  { id: "woolworth", name: "Woolworth Building", lat: 40.7124, lon: -74.0083, heightM: 241 },
  { id: "tsq", name: "Times Square (marker only)", lat: 40.7580, lon: -73.9855, heightM: null },
]

const out = []
const say = (s = "") => out.push(s)
const f1 = (n) => n.toFixed(1)
const pad = (s, n) => String(s).padEnd(n)
const lpad = (s, n) => String(s).padStart(n)
const unproject = (x, z) => [x / (cosLat * K) + LON0, LAT0 - z / K] // → [lon, lat]

// ── city.bin ────────────────────────────────────────────────────────────────
const bin = await readFile(CITY)
const magic = bin.toString("latin1", 0, 4)
if (magic !== "CTY2" && magic !== "CTY3") { console.error(`city.bin: bad magic "${magic}"`); process.exit(1) }
const count = bin.readUInt32LE(4)
const F = bin.readUInt8(8)
const data = new Float32Array(bin.buffer.slice(bin.byteOffset + 12, bin.byteOffset + 12 + count * F * 4))
const H = 5 // field index of hM
const B = 7 // field index of the borough code (CTY2 field 8, v1 part 5)
const boroughOfRec = (i) => (F > B ? data[i * F + B] : 1)
const NAMES = { 1: "Manhattan", 2: "Bronx", 3: "Brooklyn", 4: "Queens", 5: "Staten Island" }
let manhattanCount = 0
for (let i = 0; i < count; i++) if (boroughOfRec(i) === 1) manhattanCount++

say(`stats.mjs: city.bin`)
say(`  file      apps/web/public/data/city.bin  ${magic}, ${F} fields/record`)
{
  const end = 12 + count * F * 4
  if (magic === "CTY3" && bin.toString("latin1", end, end + 4) === "META") {
    const m = JSON.parse(bin.toString("utf8", end + 8, end + 8 + bin.readUInt32LE(end + 4)))
    say(`  META      p90 ${m.p90M.toFixed(2)} m (Manhattan ${m.manhattanCount}), grid ${(m.gridAngleManhattan * 180 / Math.PI).toFixed(2)}° (all ${(m.gridAngleAll * 180 / Math.PI).toFixed(2)}°), tallest ${m.bounds.maxHM.toFixed(1)} m`)
  }
}
say(`  size      ${bin.length.toLocaleString()} B raw, ${gzipSync(bin).length.toLocaleString()} B gzip (Node zlib, default level)`)
say(`  count     ${count.toLocaleString()} buildings`)

// ── Scope + haze (lane C1; optional) ────────────────────────────────────────
{
  const BOUNDS = path.join(ROOT, "apps/web/public/data/bounds.json"), HAZE = path.join(ROOT, "apps/web/public/data/haze.bin")
  if (existsSync(BOUNDS)) {
    const b = JSON.parse(await readFile(BOUNDS, "utf8"))
    let a = 0
    for (let i = 0, j = b.clip.length - 1; i < b.clip.length; j = i++) a += (b.clip[j][0] - b.clip[i][0]) * (b.clip[j][1] + b.clip[i][1])
    const [w, e] = b.north.map(([x, z]) => unproject(x, z))
    say(`  scope     bounds.json: ${b.clip.length}-vertex clip, ${(Math.abs(a) / 2e6).toFixed(2)} km², 110th St edge ${w[1].toFixed(4)}, ${w[0].toFixed(4)} → ${e[1].toFixed(4)}, ${e[0].toFixed(4)}`)
  }
  if (existsSync(HAZE)) {
    const hz = await readFile(HAZE)
    const n = hz.readUInt32LE(4)
    const edge = new Uint16Array(hz.buffer.slice(hz.byteOffset + 12 + 6 * n, hz.byteOffset + 12 + 8 * n))
    const hDm = new Uint16Array(hz.buffer.slice(hz.byteOffset + 12 + 4 * n, hz.byteOffset + 12 + 6 * n))
    const bor = new Uint8Array(hz.buffer.slice(hz.byteOffset + 12 + 11 * n, hz.byteOffset + 12 + 12 * n))
    const by = {}
    for (const c of bor) by[c] = (by[c] ?? 0) + 1
    const hs = Float64Array.from(hDm, v => v / 10).sort()
    say(`  haze      haze.bin: ${n.toLocaleString()} points (${Object.entries(by).map(([c, k]) => `${NAMES[c]} ${k}`).join(", ")}), edge distance median ${edge[n >> 1]} m / max ${edge[n - 1]} m, height median ${f1(hs[n >> 1])} m; ${hz.length.toLocaleString()} B raw, ${gzipSync(hz).length.toLocaleString()} B gzip`)
  }
}

// ── Raw height_roof checks (optional) ───────────────────────────────────────
let raw = null
if (existsSync(RAW)) {
  raw = JSON.parse(await readFile(RAW, "utf8"))
  const t = { string: 0, number: 0, other: 0 }
  const c = { missing: 0, nonNumeric: 0, zero: 0, negative: 0, over560: 0 }
  let minPos = Infinity, maxFt = -Infinity
  for (const ft of raw.features) {
    const v = ft.properties?.height_roof
    if (v === undefined || v === null || v === "") { c.missing++; continue }
    if (typeof v === "string") t.string++; else if (typeof v === "number") t.number++; else t.other++
    if (!/^-?\d+(\.\d+)?$/.test(String(v).trim())) { c.nonNumeric++; continue }
    const n = Number(v)
    if (n === 0) c.zero++
    else if (n < 0) c.negative++
    else { if (n < minPos) minPos = n; if (n > maxFt) maxFt = n }
    if (n * FT_TO_M > 560) c.over560++
  }
  say()
  say(`raw data-raw/buildings.geojson: ${raw.features.length.toLocaleString()} features`)
  say(`  height_roof type    string ${t.string}, number ${t.number}, other ${t.other} (unit: feet)`)
  say(`  height_roof values  missing ${c.missing}, non-numeric ${c.nonNumeric}, zero ${c.zero}, negative ${c.negative}, > 560 m ${c.over560}`)
  say(`  positive range      ${minPos} ft (${f1(minPos * FT_TO_M)} m) … ${maxFt} ft (${f1(maxFt * FT_TO_M)} m)`)
  say(`  build-city drops missing / non-numeric / zero / negative / > 560 m, then the area filter`)
  say(`  removes ${(raw.features.length - c.missing - c.nonNumeric - c.zero - c.negative - c.over560 - manhattanCount).toLocaleString()} Manhattan footprints: outside the scope (north of 110th St, the other`)
  say(`  islands, 3 pier tips; to the haze) and under 12 m outside Midtown/FiDi.`)
}

// ── Per borough (CTY2 field 8) ──────────────────────────────────────────────
{
  const by = new Map()
  for (let i = 0; i < count; i++) {
    const b = boroughOfRec(i)
    if (!by.has(b)) by.set(b, [])
    by.get(b).push(data[i * F + H])
  }
  say()
  say(F > B ? `per borough (CTY2 field 8; since lane C1 only Manhattan inside the scope, Battery → 110th St)` : `per borough: no borough field (${F}-field file), all counted as Manhattan`)
  for (const [b, hs] of [...by].sort((a, b) => a[0] - b[0])) {
    hs.sort((a, b) => a - b)
    const q = (p) => hs[Math.max(0, Math.ceil(p * hs.length) - 1)]
    say(`  ${String(NAMES[b] ?? `code ${b}`).padEnd(13)} ${lpad(hs.length.toLocaleString(), 7)} buildings   median ${f1(q(0.5))} m   p90 ${f1(q(0.9))} m   max ${f1(hs[hs.length - 1])} m   ≥ 30 m: ${hs.filter((h) => h >= 30).length.toLocaleString()}`)
  }
}

// ── Distribution (metres) ───────────────────────────────────────────────────
const hs = new Float64Array(count)
for (let i = 0; i < count; i++) hs[i] = data[i * F + H]
const sorted = Float64Array.from(hs).sort()
const pct = (p) => sorted[Math.max(0, Math.ceil(p * count) - 1)] // nearest-rank
let sum = 0
for (const h of sorted) sum += h

say()
say(`height in metres (city.bin, nearest-rank percentiles)`)
say(`  min ${f1(sorted[0])}   median ${f1(pct(0.5))}   p90 ${f1(pct(0.9))}   p99 ${f1(pct(0.99))}   max ${f1(sorted[count - 1])}   mean ${f1(sum / count)}`)
const nUnder3 = sorted.filter((h) => h < 3).length
say(`  under 3 m: ${nUnder3}   ≥ 100 m: ${sorted.filter((h) => h >= 100).length}   ≥ 200 m: ${sorted.filter((h) => h >= 200).length}   ≥ 300 m: ${sorted.filter((h) => h >= 300).length}`)

const BINS = [0, 6, 12, 25, 50, 100, 150, 200, 300, 400, Infinity]
const counts = new Array(BINS.length - 1).fill(0)
for (const h of sorted) for (let b = 0; b < counts.length; b++) if (h >= BINS[b] && h < BINS[b + 1]) { counts[b]++; break }
const maxC = Math.max(...counts)
say()
say(`histogram (metres; # ≈ ${Math.ceil(maxC / 50)} buildings, a lone | means at least one)`)
for (let b = 0; b < counts.length; b++) {
  const label = BINS[b + 1] === Infinity ? `≥ ${BINS[b]}` : `${BINS[b]}–${BINS[b + 1]}`
  const bar = counts[b] === 0 ? "" : "#".repeat(Math.round((counts[b] / maxC) * 50)) || "|"
  say(`  ${lpad(label, 8)} m  ${lpad(counts[b].toLocaleString(), 6)}  ${bar}`)
}

// ── Geometry helpers ────────────────────────────────────────────────────────
function pointInRing(x, z, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}
// Oriented box test. Buildings.tsx sets rotation.y = angle, so world→local rotates by −angle
// about +y: lx = dx·cos(a) − dz·sin(a), lz = dx·sin(a) + dz·cos(a).
function inBox(i, x, z) {
  const o = i * F
  const dx = x - data[o], dz = z - data[o + 1], a = data[o + 4]
  const ca = Math.cos(a), sa = Math.sin(a)
  const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca
  return Math.abs(lx) <= data[o + 2] / 2 + 1e-3 && Math.abs(lz) <= data[o + 3] / 2 + 1e-3
}
function nearestCentre(x, z) {
  let best = -1, bd = Infinity
  for (let i = 0; i < count; i++) {
    const d = Math.hypot(data[i * F] - x, data[i * F + 1] - z)
    if (d < bd) { bd = d; best = i }
  }
  return { i: best, dist: bd }
}

// Raw footprints, projected once (bbox for a cheap pre-test).
const feet = []
if (raw) {
  for (const ft of raw.features) {
    const g = ft.geometry
    if (!g) continue
    const ring = (g.type === "Polygon" ? g.coordinates[0] : g.coordinates[0][0]).map(([lon, lat]) => project(lon, lat))
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const [x, z] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z }
    const p = ft.properties
    feet.push({ ring, x0, x1, z0, z1, ft: Number(p.height_roof), bin: p.bin, name: p.name, code: p.feature_code, status: p.last_status_type, built: p.construction_year })
  }
}

// ── Landmarks ───────────────────────────────────────────────────────────────
function matchLandmark(lm) {
  const [x, z] = project(lm.lon, lm.lat)
  if (raw) {
    const hits = feet.filter((f) => x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && pointInRing(x, z, f.ring))
    if (hits.length) {
      hits.sort((a, b) => b.ft - a.ft)
      const top = hits[0]
      const hM = top.ft * FT_TO_M
      let rec = -1
      for (let i = 0; i < count; i++) if (Math.abs(data[i * F + H] - hM) < 0.01 && inBox(i, x, z)) { rec = i; break }
      return { method: "footprint", hits, rec, hM: rec >= 0 ? data[rec * F + H] : null, rawM: hM }
    }
  } else {
    let rec = -1, area = Infinity
    for (let i = 0; i < count; i++) if (inBox(i, x, z)) { const a = data[i * F + 2] * data[i * F + 3]; if (a < area) { area = a; rec = i } }
    if (rec >= 0) return { method: "box", hits: [], rec, hM: data[rec * F + H] }
  }
  const n = nearestCentre(x, z)
  if (n.dist <= NEAREST_MAX_M) return { method: `nearest ${f1(n.dist)} m`, hits: [], rec: n.i, hM: data[n.i * F + H] }
  return { method: `none ≤ ${NEAREST_MAX_M} m (nearest ${f1(n.dist)} m)`, hits: [], rec: -1, hM: null }
}

// Distance from a point to a footprint's outline (0 if inside).
function edgeDist(x, z, ring) {
  if (pointInRing(x, z, ring)) return 0
  let d = Infinity
  for (let i = 0; i < ring.length - 1; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[i + 1]
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
    d = Math.min(d, Math.hypot(x - (ax + t * dx), z - (az + t * dz)))
  }
  return d
}
const NEARBY_EDGE_M = 25
const FLAG_FRAC = 0.2 // flag |data − brief| > 20 % of the brief height for a human to look at

say()
say(`landmarks (CITY-BUILD.md §2.5 lat/lon; "brief m" is the brief's height, not verified here)`)
say(`  rule: footprint containing the point, else nearest city.bin centre ≤ ${NEAREST_MAX_M} m. "!" = |diff| > ${FLAG_FRAC * 100}% of brief (see notes).`)
say(`  ${pad("id", 11)}${pad("name", 34)}${lpad("data m", 8)}${lpad("brief m", 9)}${lpad("diff m", 9)}   ${pad("match", 18)}matched building`)
const notes = []
for (const lm of LANDMARKS) {
  const m = matchLandmark(lm)
  const dataM = m.hM === null ? "—" : f1(m.hM)
  const brief = lm.heightM === null ? "—" : String(lm.heightM)
  const diff = m.hM === null || lm.heightM === null ? "—" : (m.hM - lm.heightM >= 0 ? "+" : "") + f1(m.hM - lm.heightM)
  const flag = lm.heightM !== null && (m.hM === null || Math.abs(m.hM - lm.heightM) > FLAG_FRAC * lm.heightM) ? "!" : " "
  let fp = ""
  if (m.hits.length) {
    const t = m.hits[0]
    fp = `BIN ${t.bin}, ${t.name ?? "(unnamed in data)"}, ${t.ft} ft`
    if (m.hits.length > 1) {
      fp += `  [${m.hits.length} footprints contain the point; tallest used]`
      notes.push(`${lm.id}: footprints containing the point: ` + m.hits.map((h) => `BIN ${h.bin} ${h.ft} ft (code ${h.code})`).join("; "))
    }
    if (m.rec < 0) notes.push(`${lm.id}: footprint BIN ${t.bin} (${f1(m.rawM)} m) isn't in city.bin (filtered out)`)
    // Other footprints with the exact same height_roof right next to it: likely more pieces of
    // the same tower, each drawn as its own box (Lane B: hide them all when swapping in a model).
    const twins = feet.filter((f) => f !== t && f.ft === t.ft && Math.abs(f.x0 - t.x0) < 200 && Math.abs(f.z0 - t.z0) < 200 &&
      Math.min(...t.ring.map(([px, pz]) => edgeDist(px, pz, f.ring))) <= NEARBY_EDGE_M)
    if (twins.length) notes.push(`${lm.id}: ${twins.length} more footprint(s) with the same height_roof (${t.ft} ft) within ${NEARBY_EDGE_M} m: ` +
      twins.map((f) => `BIN ${f.bin}, ${f.name ?? "(unnamed in data)"}, code ${f.code}`).join("; ") + ` (city.bin draws each as its own box)`)
  } else if (m.rec >= 0) {
    const [lon, lat] = unproject(data[m.rec * F], data[m.rec * F + 1])
    fp = `record centre ${lat.toFixed(5)}, ${lon.toFixed(5)}`
    if (raw) {
      const x = data[m.rec * F], z = data[m.rec * F + 1], hFt = data[m.rec * F + H] / FT_TO_M
      const f = feet.find((f) => Math.abs(f.ft - hFt) < 0.05 && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1)
      if (f) fp = `BIN ${f.bin}, ${f.name ?? "(unnamed in data)"}, ${f.ft} ft`
    }
  }
  // No footprint contains the point → list what's next to it, nearest outline first, without picking.
  if (raw && !m.hits.length) {
    const [x, z] = project(lm.lon, lm.lat)
    const near = feet
      .filter((f) => x >= f.x0 - NEARBY_EDGE_M && x <= f.x1 + NEARBY_EDGE_M && z >= f.z0 - NEARBY_EDGE_M && z <= f.z1 + NEARBY_EDGE_M)
      .map((f) => ({ f, d: edgeDist(x, z, f.ring) }))
      .filter((o) => o.d <= NEARBY_EDGE_M)
      .sort((a, b) => a.d - b.d)
    notes.push(`${lm.id}: the brief's point is in no footprint (street or plaza). Footprints with an outline ≤ ${NEARBY_EDGE_M} m away:\n` +
      (near.length ? near.map((o) => `           ${lpad(f1(o.d), 5)} m away  ${lpad(f1(o.f.ft * FT_TO_M), 6)} m  BIN ${o.f.bin}, ${o.f.name ?? "(unnamed in data)"}, code ${o.f.code}, status ${o.f.status ?? "null"}, built ${o.f.built ?? "null"}`).join("\n") : "           (none)"))
  }
  say(`  ${pad(lm.id, 11)}${pad(lm.name, 34)}${lpad(dataM, 8)}${lpad(brief, 9)}${lpad(diff, 9)} ${flag} ${pad(m.method, 18)}${fp}`)
}
if (notes.length) { say(); for (const n of notes) say(`  note: ${n}`) }

// ── Tallest records (to spot anything the landmark list misses) ─────────────
const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => data[b * F + H] - data[a * F + H])
say()
say(`tallest 10 in city.bin`)
for (const i of order.slice(0, 10)) {
  const [lon, lat] = unproject(data[i * F], data[i * F + 1])
  let label = ""
  if (raw) {
    const x = data[i * F], z = data[i * F + 1], hFt = data[i * F + H] / FT_TO_M
    const f = feet.find((f) => Math.abs(f.ft - hFt) < 0.05 && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1)
    if (f) label = `BIN ${f.bin}${f.name ? ", " + f.name : ""}, code ${f.code}`
  }
  say(`  ${lpad(f1(data[i * F + H]), 6)} m  ${lat.toFixed(5)}, ${lon.toFixed(5)}  ${label}`)
}

say()
say(`notes`)
say(`  - height_roof is the ROOF height: spires, masts and antennas aren't in the data, so towers`)
say(`    whose brief height includes them read lower here. The data is reported as is.`)
say(`  - The "brief m" column is copied from CITY-BUILD.md §2.5 and was not checked against`)
say(`    Wikipedia or any other source in this run (no network).`)
console.log(out.join("\n"))
