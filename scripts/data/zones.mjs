#!/usr/bin/env node
/**
 * zones.mjs — zones v2 polygons (CITY-BUILD.md §2.6, HERO-NYC.md "Sections: six Manhattan zones")
 *   → apps/web/public/data/zones.json = ZoneRings[] ([{ id, rings: [[x, z], …][] }], scene units).
 *
 *   node scripts/data/zones.mjs           # build from data-raw/ (fetches the two raw files if missing)
 *   node scripts/data/zones.mjs --fetch   # re-download them first (what `npm run data` runs)
 *
 * Dhruv's spec names this scripts/zones.mjs; every data script lives in scripts/data/, so it's here.
 *
 * ── Datasets (ids and fields verified LIVE 2026-11-21 from /api/views/<id>.json; --fetch re-checks
 *    the fields and stops if one is missing or changed type) ──────────────────────────────────────
 *   NYC Street Centerline (CSCL)   ID: inkn-q76z   name "Centerline", attribution Office of Technology
 *     and Innovation (OTI), rows updated 2026-11-21. "A road-bed representation of New York City
 *     streets." Columns used (fieldName · Socrata type):
 *       the_geom · multiline         road-bed centreline, lon/lat (WGS84)
 *       stname_label · text          single-spaced street label, e.g. "E 59 ST" (full_street_name is
 *                                    the same text double-spaced, "E  59 ST", so it isn't used)
 *       boroughcode · text           "1" = Manhattan (same numbering as gthc-hcne borocode)
 *       rw_type · number             roadway type; only kept for the log (1 street, 3 bridge, 9 ramp)
 *       physicalid · number          stable segment id; sort key for a stable download
 *     Download: boroughcode = '1' AND stname_label IN (the labels in BOUNDARIES below), one request
 *     (492 segments on 2026-11-21) → data-raw/zones-streets.geojson.
 *   NYC Parks Properties           ID: enfh-gkve   attribution Department of Parks and Recreation,
 *     rows updated 2026-10-16. Columns used: multipolygon · multipolygon, signname · text,
 *     gispropnum · text. Row: gispropnum = 'M010' (signname "Central Park", 840.01 acres)
 *     → data-raw/central-park.geojson. Not used to build: check-orientation.mjs uses it to prove
 *     that no zone covers the park (the zones are built from the streets only).
 *   Borough Boundaries             ID: gthc-hcne   data-raw/boroughs.geojson (fetch.mjs). Manhattan
 *     = borocode "1"; we clip to its main island only (the largest polygon, 4,786 vertices), so
 *     Roosevelt, Governors, Randalls/Wards, Liberty and Ellis islands never join a zone. Its one
 *     hole (13 vertices, the basin at Little Island / Pier 55, ≈ 100 × 120 m inside Projects) is
 *     dropped so every output ring is an outer ring.
 *
 * ── Method ─────────────────────────────────────────────────────────────────────────────────────
 *   1. Each zone edge is a real street (BOUNDARIES): its CSCL segments become a graph and the
 *      shortest path between two hint points (≈ coordinates, they only pick WHICH stretch of the
 *      street; optional `via` hints force nodes on the way) is the edge line. A loose street end
 *      joins the nearest node of another piece within GAP_M, straight (Columbus Circle, Frederick
 *      Douglass Circle, the Brooklyn Bridge ramps), at 3× the cost of driving along a street.
 *   2. The line is extended 25 km straight on from both ends (the overshoot into the water), and
 *      closed through far-away corners into a half-plane polygon: everything north of a cross
 *      street, or everything west of an avenue.
 *   3. Zones = boolean ops of those half-planes ∩ the Manhattan main island (polygon-clipping):
 *        interests  = N(59th) − N(110th) ∩ W(Central Park West)
 *        life       = N(59th) − N(96th)  − W(5th Ave)
 *        about      = N(34th) − N(59th)
 *        projects   = N(Canal St + Manhattan Bridge) − N(34th)
 *        (buffer    = N(Chambers St + Brooklyn Bridge) − N(Canal + MB): scenery, not written)
 *        experience = N(Battery Pl + State St) − N(Chambers + BB)
 *        say-hi     = Manhattan − N(Battery Pl + State St)
 *      Neighbouring zones share the SAME street line, so they meet exactly and can't overlap
 *      (apart from 0.1 m rounding hairlines, see check-orientation.mjs). The park lies between CPW
 *      and 5th Ave, so no zone holds it; its Columbus Circle island (also property M010) is kept
 *      out by routing 59th St and CPW round the circle's rim.
 *   4. The coastline is Douglas–Peucker simplified (COAST_TOL) before clipping (one shared coast,
 *      so neighbours still match); street lines at STREET_TOL. A detached piece < DETACHED_M2 (a pier
 *      tip the overshoot cut off) joins the zone it touches; slivers < MIN_PIECE_M2 are dropped.
 *      Coordinates are rounded to 0.1 m; rings are written OPEN (no repeated last point), outer
 *      rings only, in the shared projection (scripts/data/projection.mjs).
 *
 * Output order: north → south by ZONES.order (band), west → east inside a band.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import { existsSync } from "fs"
import path from "path"
import { pathToFileURL } from "url"
import polygonClipping from "polygon-clipping"
import { project } from "./projection.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
const RAW = path.join(ROOT, "data-raw")
const OUT = path.join(ROOT, "apps/web/public/data/zones.json")
export const STREETS_RAW = path.join(RAW, "zones-streets.geojson")
export const PARK_RAW = path.join(RAW, "central-park.geojson")

export const CENTERLINE_ID = "inkn-q76z"
const PARKS_ID = "enfh-gkve"
export const CENTERLINE_FIELDS = { the_geom: "multiline", stname_label: "text", boroughcode: "text", rw_type: "number", physicalid: "number" }
const PARKS_FIELDS = { multipolygon: "multipolygon", signname: "text", gispropnum: "text" }

const EXTEND_M = 25_000     // overshoot past each street end, straight on (≫ Manhattan's 21 km length)
const FAR = 80_000          // half-plane closing corners
const GAP_M = 300           // join street pieces whose ends are this close (circles, bridge ramps)
const END_DIR_M = 60        // the end direction is taken over the last ≥ 60 m of the line
const STREET_TOL = 1        // m, Douglas–Peucker on street lines (they're straight; drops collinear points)
export const COAST_TOL = 4         // m, Douglas–Peucker on the Manhattan coastline before clipping
const MIN_PIECE_M2 = 200    // drop clip slivers smaller than this (pier corners)
const DETACHED_M2 = 5_000   // a detached zone piece smaller than this joins the zone it touches

// Zone edges. `from` / `to` are ≈ (lat, lon) hints: the path runs between the street nodes nearest
// to them. `side` = which half-plane the polygon covers. Lines are oriented west→east (north) or
// south→north (west) after the build, whatever the hint order.
export const BOUNDARIES = {
  n110:      { side: "north", labels: ["CATHEDRAL PKWY"],                        from: [40.8047, -73.9681], to: [40.8007, -73.9585], note: "W 110th St is signed Cathedral Pkwy: Frederick Douglass Circle → Riverside Dr, where its straight part ends (the CSCL line then curls ≈ 120 m north along Riverside Dr; following that would hand Riverside Park north of 110th to Interests)" },
  n96:       { side: "north", labels: ["E 96 ST"],                               from: [40.7853, -73.9558], to: [40.7829, -73.9438], note: "E 96th St, 5th Ave → its east end at the FDR Dr" },
  n59:       { side: "north", labels: ["W 59 ST", "COLUMBUS AVE", "W 60 ST", "COLUMBUS CIR", "CENTRAL PARK S", "E 59 ST"], from: [40.7730, -73.9936], via: [[40.76823, -73.98234], [40.76772, -73.98195]], to: [40.7584, -73.9590], note: "W 59th St (12th Ave → 9th/Columbus Ave, where CSCL's W 59 St ends: the Time Warner Center block, BIN 1026318, has no 59th St), one block north on Columbus Ave, W 60th St to Broadway, round the west and south rim of Columbus Circle, Central Park S, E 59th St to its east end (−73.9590). The Time Warner Center stays whole in About (56 % of it is south of the 59th St line); the circle's island is NYC Parks property M010 (Central Park), so it stays out of every zone" },
  n34:       { side: "north", labels: ["W 34 ST", "E 34 ST"],                    from: [40.7571, -74.0050], to: [40.7432, -73.9721], note: "W/E 34th St, 12th Ave → FDR Dr" },
  nCanal:    { side: "north", labels: ["CANAL ST", "MANHATTAN BRG"],             from: [40.7258, -74.0113], to: [40.7052, -73.9893], note: "Canal St from West St to the Bowery, then the Manhattan Bridge to the end of its Manhattan (boroughcode 1) segments over the East River" },
  nChambers: { side: "north", labels: ["CHAMBERS ST", "BROOKLYN BRG"],           from: [40.7181, -74.0150], to: [40.70438, -73.99457], note: "Chambers St from its west end in Battery Park City (−74.0150) to Centre St, then the Brooklyn Bridge to the end of its Manhattan segments over the East River" },
  nBattery:  { side: "north", labels: ["BATTERY PL", "STATE ST"],                from: [40.7049, -74.0173], to: [40.7024, -74.0128], note: "Battery Pl from State St west to where it turns north into Battery Park City (−74.0173), then straight on west into the Hudson; State St from Battery Pl south to its CSCL end (≈ Whitehall St, −74.0128), then straight on (east) into the East River" },
  wCPW:      { side: "west",  labels: ["CENTRAL PARK W", "COLUMBUS CIR"],        from: [40.76775, -73.98211], via: [[40.76823, -73.98234]], to: [40.8004, -73.9583], note: "Central Park West, Frederick Douglass Circle → Columbus Circle, then round the circle's north and west rim (its island is Central Park property, M010)" },
  w5th:      { side: "west",  labels: ["5 AVE"],                                 from: [40.7630, -73.9745], to: [40.7905, -73.9520], note: "5th Ave, ≈ 57th → ≈ 99th St (only 59th–96th is used)" },
}

// ── Small geometry helpers (exported for check-orientation.mjs) ────────────────────────────────
export function ringArea(ring) {          // signed shoelace, open or closed ring
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1])
  return a / 2
}
export function multiArea(mp) {           // polygon-clipping MultiPolygon: outer − holes
  let a = 0
  for (const poly of mp) poly.forEach((r, k) => { a += (k === 0 ? 1 : -1) * Math.abs(ringArea(r)) })
  return a
}
export function ringCentroid(rings) {     // area-weighted centroid of several outer rings
  let A = 0, cx = 0, cz = 0
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1]
    A += f; cx += (r[j][0] + r[i][0]) * f; cz += (r[j][1] + r[i][1]) * f
  }
  return [cx / (3 * A), cz / (3 * A)]
}
export function pointInRing(x, z, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}
export const close = (r) => (r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r : [...r, r[0]])
export const open = (r) => (r.length > 1 && r[0][0] === r.at(-1)[0] && r[0][1] === r.at(-1)[1] ? r.slice(0, -1) : r)

function simplify(pts, tol) {             // Douglas–Peucker, open polyline
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1
  const stack = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, az] = pts[a], [bx, bz] = pts[b]
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz)
    let maxD = -1, idx = -1
    for (let i = a + 1; i < b; i++) {
      const d = len < 1e-9 ? Math.hypot(pts[i][0] - ax, pts[i][1] - az) : Math.abs(dx * (az - pts[i][1]) - (ax - pts[i][0]) * dz) / len
      if (d > maxD) { maxD = d; idx = i }
    }
    if (maxD > tol) { keep[idx] = 1; stack.push([a, idx], [idx, b]) }
  }
  return pts.filter((_, i) => keep[i])
}
export function simplifyRing(ring, tol) {        // split at the vertex farthest from vertex 0
  const r = open(ring)
  let far = 0, fd = -1
  for (let i = 1; i < r.length; i++) { const d = Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (d > fd) { fd = d; far = i } }
  const a = simplify(r.slice(0, far + 1), tol), b = simplify([...r.slice(far), r[0]], tol)
  return [...a.slice(0, -1), ...b.slice(0, -1)]
}
const r1 = (v) => Math.round(v * 10) / 10

// ── Raw data ────────────────────────────────────────────────────────────────────────────────────
export async function verifyFields(id, want) {
  const res = await fetch(`https://data.cityofnewyork.us/api/views/${id}.json`)
  if (!res.ok) throw new Error(`${id} metadata: ${res.status} ${res.statusText}`)
  const meta = await res.json()
  const cols = new Map(meta.columns.map(c => [c.fieldName, c.dataTypeName]))
  for (const [f, t] of Object.entries(want)) {
    if (cols.get(f) !== t) throw new Error(`${id} ("${meta.name}"): field ${f} is ${cols.get(f) ?? "missing"}, expected ${t}. Re-verify the dataset before building.`)
  }
  console.log(`  ✓ ${id} "${meta.name}" (${meta.attribution}): ${Object.keys(want).join(", ")} present; rows updated ${new Date(meta.rowsUpdatedAt * 1000).toISOString().slice(0, 10)}`)
}
export async function getJson(url) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
      return await res.json()
    } catch (e) {
      if (i >= 3) throw new Error(`${e.message} for ${url}`)
      console.log(`  retry ${i}/2 after: ${e.message}`)
      await new Promise(r => setTimeout(r, 2000 * i))
    }
  }
}
export async function fetchRaw() {
  await mkdir(RAW, { recursive: true })
  await verifyFields(CENTERLINE_ID, CENTERLINE_FIELDS)
  await verifyFields(PARKS_ID, PARKS_FIELDS)
  const labels = [...new Set(Object.values(BOUNDARIES).flatMap(b => b.labels))]
  const q = new URLSearchParams({
    $select: "the_geom, stname_label, boroughcode, rw_type, physicalid",
    $where: `boroughcode = '1' AND stname_label IN (${labels.map(l => `'${l}'`).join(", ")})`,
    $order: "stname_label, physicalid",
    $limit: "50000",
  })
  const streets = await getJson(`https://data.cityofnewyork.us/resource/${CENTERLINE_ID}.geojson?${q}`)
  if (!Array.isArray(streets.features) || !streets.features.length) throw new Error("no centerline features")
  await writeFile(STREETS_RAW, JSON.stringify(streets))
  console.log(`  saved ${streets.features.length} centerline segments → ${path.relative(ROOT, STREETS_RAW)}`)
  const pq = new URLSearchParams({ $select: "multipolygon, signname, gispropnum", $where: "gispropnum = 'M010'" })
  const park = await getJson(`https://data.cityofnewyork.us/resource/${PARKS_ID}.geojson?${pq}`)
  if (park.features?.length !== 1 || park.features[0].properties.signname !== "Central Park") throw new Error("M010 is not Central Park")
  await writeFile(PARK_RAW, JSON.stringify(park))
  console.log(`  saved Central Park (M010) → ${path.relative(ROOT, PARK_RAW)}`)
}

// Manhattan main island (largest gthc-hcne polygon, outer ring only), projected.
export async function loadManhattan() {
  const raw = JSON.parse(await readFile(path.join(RAW, "boroughs.geojson"), "utf8"))
  const f = raw.features.find(f => String(f.properties?.borocode ?? f.properties?.BoroCode) === "1")
  if (!f) throw new Error("no Manhattan (borocode 1) in data-raw/boroughs.geojson")
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates
  const main = polys.reduce((a, b) => (b[0].length > a[0].length ? b : a))
  return { ring: open(main[0].map(([lon, lat]) => project(lon, lat))), holes: main.length - 1 }
}

// ZONES from the frozen contract (packages/city/src/constants.ts). Node ≥ 22.6 imports the .ts
// directly (type stripping); older Nodes fall back to reading the literal table.
export async function loadZoneDefs() {
  const file = path.join(ROOT, "packages/city/src/constants.ts")
  try {
    const m = await import(pathToFileURL(file).href)
    if (Array.isArray(m.ZONES)) return m.ZONES.map(z => ({ ...z }))
  } catch { /* fall through */ }
  const src = await readFile(file, "utf8")
  const block = src.slice(src.indexOf("export const ZONES"), src.indexOf("] as const", src.indexOf("export const ZONES")))
  const defs = [...block.matchAll(/id:\s*"([^"]+)".*?anchorLatLon:\s*\[([-\d.]+),\s*([-\d.]+)\].*?order:\s*(\d+).*?navOrder:\s*(\d+)/g)]
    .map(m => ({ id: m[1], anchorLatLon: [Number(m[2]), Number(m[3])], order: Number(m[4]), navOrder: Number(m[5]) }))
  if (!defs.length) throw new Error("could not read ZONES from constants.ts")
  return defs
}

// ── Street lines ────────────────────────────────────────────────────────────────────────────────
export function streetLine(features, b, name) {
  const segs = features.filter(f => b.labels.includes(f.properties.stname_label))
  const absent = b.labels.filter(l => !segs.some(f => f.properties.stname_label === l))
  if (absent.length) throw new Error(`${name}: no "${absent.join('", "')}" segments in ${path.relative(ROOT, b.raw ?? STREETS_RAW)} (labels changed? run with --fetch)`)
  const nodes = new Map() // key → { p, adj: Map(key → w), comp }
  const key = (p) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`
  const node = (p) => { const k = key(p); if (!nodes.has(k)) nodes.set(k, { k, p, adj: new Map() }); return nodes.get(k) }
  const link = (a, b2, w) => { if (a === b2) return; if (!a.adj.has(b2.k) || a.adj.get(b2.k) > w) { a.adj.set(b2.k, w); b2.adj.set(a.k, w) } }
  const rw = new Map()
  for (const f of segs) {
    rw.set(f.properties.rw_type, (rw.get(f.properties.rw_type) ?? 0) + 1)
    const g = f.geometry
    const lines = g.type === "LineString" ? [g.coordinates] : g.coordinates
    for (const l of lines) {
      const pts = l.map(([lon, lat]) => node(project(lon, lat)))
      for (let i = 1; i < pts.length; i++) link(pts[i - 1], pts[i], Math.hypot(pts[i].p[0] - pts[i - 1].p[0], pts[i].p[1] - pts[i - 1].p[1]))
    }
  }
  // components, then straight joins between line ends of different components
  let c = 0
  for (const n of nodes.values()) {
    if (n.comp !== undefined) continue
    const st = [n]; n.comp = c
    while (st.length) for (const k of st.pop().adj.keys()) { const m = nodes.get(k); if (m.comp === undefined) { m.comp = c; st.push(m) } }
    c++
  }
  // each loose end joins the nearest node of every other piece within the gap (straight, ×3 cost)
  const ends = [...nodes.values()].filter(n => n.adj.size <= 1)
  let joins = 0
  for (const a of ends) {
    const best = new Map() // comp → [node, d]
    for (const n of nodes.values()) {
      if (n.comp === a.comp) continue
      const d = Math.hypot(a.p[0] - n.p[0], a.p[1] - n.p[1])
      if (d <= (b.gap ?? GAP_M) && d < (best.get(n.comp)?.[1] ?? Infinity)) best.set(n.comp, [n, d])
    }
    for (const [n, d] of best.values()) { link(a, n, d * 3); joins++ }
  }
  const nearest = ([lat, lon]) => {
    const [x, z] = project(lon, lat)
    let best = null, bd = Infinity
    for (const n of nodes.values()) { const d = Math.hypot(n.p[0] - x, n.p[1] - z); if (d < bd) { bd = d; best = n } }
    if (bd > 400) throw new Error(`${name}: hint ${lat}, ${lon} is ${bd.toFixed(0)} m from ${b.labels.join(" / ")}`)
    return best
  }
  // Dijkstra leg by leg: from → via… → to (a few hundred nodes; a linear scan is fine)
  const stops = [b.from, ...(b.via ?? []), b.to].map(nearest)
  const pathPts = []
  let lengthM = 0
  for (let leg = 0; leg + 1 < stops.length; leg++) {
    const src = stops[leg], dst = stops[leg + 1]
    const dist = new Map([[src.k, 0]]), prev = new Map(), done = new Set()
    for (;;) {
      let u = null, ud = Infinity
      for (const [k, d] of dist) if (!done.has(k) && d < ud) { ud = d; u = k }
      if (u === null) throw new Error(`${name}: no path between the hints along ${b.labels.join(" / ")}`)
      if (u === dst.k) break
      done.add(u)
      for (const [v, w] of nodes.get(u).adj) if (!done.has(v) && ud + w < (dist.get(v) ?? Infinity)) { dist.set(v, ud + w); prev.set(v, u) }
    }
    const legPts = [dst.p]
    for (let k = dst.k; prev.has(k); ) { k = prev.get(k); legPts.push(nodes.get(k).p) }
    pathPts.push(...legPts.reverse().slice(leg ? 1 : 0))
    lengthM += dist.get(dst.k)
  }
  let line = despike(simplify(pathPts, STREET_TOL))
  const cross = selfCrossing(line)
  if (cross) throw new Error(`${name}: the street line crosses itself at ${cross}`)
  // orient: west→east for "north" half-planes, south→north (z decreasing) for "west" ones
  if (b.side === "north" ? line[0][0] > line.at(-1)[0] : line[0][1] < line.at(-1)[1]) line = line.reverse()
  return { line, segments: segs.length, rw: Object.fromEntries(rw), joins, lengthM }
}

// Drop short back-and-forth kinks (a ramp stub at a bridge plaza): a vertex where the line turns
// back by > 135° and one of its two segments is < SPIKE_M long.
const SPIKE_M = 40
function despike(line) {
  const pts = [...line]
  for (let changed = true; changed && pts.length > 2; ) {
    changed = false
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1]
      const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]
      const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz)
      if ((lu < SPIKE_M || lv < SPIKE_M) && (ux * vx + uz * vz) / (lu * lv) < Math.cos((135 * Math.PI) / 180)) { pts.splice(i, 1); changed = true; break }
    }
  }
  return pts
}
function selfCrossing(line) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]))
  for (let i = 0; i + 1 < line.length; i++) for (let j = i + 2; j + 1 < line.length; j++) {
    const [a, b, c, d] = [line[i], line[i + 1], line[j], line[j + 1]]
    if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return `segments ${i} and ${j}`
  }
  return null
}

function endDir(line, atEnd) {
  const pts = atEnd ? line : [...line].reverse()
  const e = pts.at(-1)
  let acc = 0
  for (let i = pts.length - 2; i >= 0; i--) {
    acc += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
    if (acc >= END_DIR_M || i === 0) {
      const dx = e[0] - pts[i][0], dz = e[1] - pts[i][1], l = Math.hypot(dx, dz)
      return [dx / l, dz / l]
    }
  }
  throw new Error("degenerate line")
}
export function extended(line) {
  const a = endDir(line, false), b = endDir(line, true)
  const s = line[0], e = line.at(-1)
  return [[s[0] + a[0] * EXTEND_M, s[1] + a[1] * EXTEND_M], ...line, [e[0] + b[0] * EXTEND_M, e[1] + b[1] * EXTEND_M]]
}
export function halfPlane(line, side) {
  const ext = extended(line)
  const s = ext[0], e = ext.at(-1)
  const ring = side === "north"
    ? [...ext, [FAR, e[1]], [FAR, -FAR], [-FAR, -FAR], [-FAR, s[1]]]          // north = −z
    : [...ext, [e[0], -FAR], [-FAR, -FAR], [-FAR, FAR], [s[0], FAR]]          // west = −x
  return [close(ring)]
}

// ── Build ───────────────────────────────────────────────────────────────────────────────────────
export async function buildZones({ log = console.log } = {}) {
  if (!existsSync(STREETS_RAW)) throw new Error(`${path.relative(ROOT, STREETS_RAW)} missing: run with --fetch`)
  const streets = JSON.parse(await readFile(STREETS_RAW, "utf8")).features
  const man = await loadManhattan()
  const coast = simplifyRing(man.ring, COAST_TOL)
  log(`  Manhattan main island: ${man.ring.length} → ${coast.length} coast vertices (DP ${COAST_TOL} m), ${man.holes} hole dropped`)
  const M = [[close(coast)]]

  const lines = {}, H = {}
  for (const [name, b] of Object.entries(BOUNDARIES)) {
    const s = streetLine(streets, b, name)
    lines[name] = s.line
    H[name] = [halfPlane(s.line, b.side)]
    log(`  ${name.padEnd(9)} ${b.labels.join(" + ").padEnd(34)} ${String(s.segments).padStart(3)} segs (rw ${JSON.stringify(s.rw)}), ${s.joins} joins, path ${s.lengthM.toFixed(0)} m → ${s.line.length} pts`)
  }
  const { intersection: and, difference: minus } = polygonClipping
  const raw = {
    interests:  and(minus(and(M, H.n59), H.n110), H.wCPW),
    life:       minus(minus(and(M, H.n59), H.n96), H.w5th),
    about:      minus(and(M, H.n34), H.n59),
    projects:   minus(and(M, H.nCanal), H.n34),
    experience: minus(and(M, H.nBattery), H.nChambers),
    "say-hi":   minus(M, H.nBattery),
  }
  const buffer = minus(and(M, H.nChambers), H.nCanal)

  // A detached scrap of a zone (a pier tip that a straight-on overshoot cut off from its pier)
  // joins the zone it touches, so every zone is one piece where the land is one piece.
  const moved = []
  for (const [id, mp] of Object.entries(raw)) {
    if (mp.length < 2) continue
    const bySize = [...mp].sort((a, b) => multiArea([b]) - multiArea([a]))
    const keep = [bySize[0]]
    for (const piece of bySize.slice(1)) {
      const a = multiArea([piece])
      if (a < MIN_PIECE_M2) continue // numerical slivers where two edge lines run together (dropped)
      const to = a < DETACHED_M2 && Object.keys(raw).find(o => o !== id && polygonClipping.union(raw[o], [piece]).length === raw[o].length)
      if (to) { raw[to] = polygonClipping.union(raw[to], [piece]); moved.push(`${a.toFixed(0)} m² ${id} → ${to}`) }
      else keep.push(piece)
    }
    raw[id] = keep
  }
  if (moved.length) log(`  detached scraps re-homed: ${moved.join("; ")}`)

  const defs = await loadZoneDefs()
  const zones = []
  for (const d of [...defs].sort((a, b) => a.order - b.order || a.anchorLatLon[1] - b.anchorLatLon[1])) {
    const mp = raw[d.id]
    if (!mp) throw new Error(`no polygon rule for zone "${d.id}" (ZONES in constants.ts)`)
    const rings = []
    let dropped = 0
    for (const poly of mp) {
      const outer = open(poly[0]).map(([x, z]) => [r1(x), r1(z)])
      if (Math.abs(ringArea(outer)) < MIN_PIECE_M2) { dropped++; continue }
      rings.push(outer)
    }
    rings.sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a)))
    zones.push({ id: d.id, rings, dropped })
  }
  return { zones, lines, buffer, coast, M }
}

async function main() {
  const t0 = Date.now()
  if (process.argv.includes("--fetch") || !existsSync(STREETS_RAW) || !existsSync(PARK_RAW)) {
    console.log("Fetching zone sources (NYC Open Data)")
    await fetchRaw()
  }
  console.log("Building zones")
  const { zones } = await buildZones()
  const out = zones.map(({ id, rings }) => ({ id, rings }))
  const json = JSON.stringify(out)
  await mkdir(path.dirname(OUT), { recursive: true })
  await writeFile(OUT, json)
  for (const z of zones) {
    const area = z.rings.reduce((a, r) => a + Math.abs(ringArea(r)), 0)
    console.log(`  ${z.id.padEnd(10)} ${z.rings.length} ring(s), ${z.rings.reduce((a, r) => a + r.length, 0)} vertices, ${(area / 1e6).toFixed(2)} km²${z.dropped ? `, ${z.dropped} sliver(s) < ${MIN_PIECE_M2} m² dropped` : ""}`)
  }
  console.log(`Wrote ${path.relative(ROOT, OUT)}: ${(json.length / 1024).toFixed(1)} KB (${Date.now() - t0} ms)`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e) => { console.error(`zones.mjs failed: ${e.message}`); process.exit(1) })
}
