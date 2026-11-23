#!/usr/bin/env node
/**
 * build-subway.mjs
 * Input:  data-raw/gtfs/ (extracted manually from gtfs.zip)
 *         the scope (bounds.mjs buildScope(): Manhattan's main island south of 110th St; lane C1)
 * Output: apps/web/public/data/subway.json
 * MTA GTFS fields: routes.txt (route_id,route_color), shapes.txt (shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence)
 *   trips.txt (trip_id,route_id,shape_id), stops.txt (stop_id,stop_name,stop_lat,stop_lon,parent_station)
 *
 * Scope (city final run, decision 1; lane C1, Nov 22): every shape is projected and simplified exactly
 * as before (Douglas–Peucker 20 m), THEN clipped to the scope polygon, so every vertex inside the scope
 * is the same as in the full-network build. A shape that leaves the scope ends at the edge (the exact
 * crossing point with the clip ring is the last vertex); one that leaves and comes back becomes two
 * pieces. Pieces shorter than MIN_PIECE_M are dropped, identical pieces of one route are written once,
 * and a route with nothing inside the scope (G, the Rockaway and Franklin Av shuttles, the SIR) is
 * dropped. Colours are unchanged (routes.txt route_color). Stations: the parent stations (no
 * parent_station) whose stop lies inside the clip.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import path from "path"
import { project } from "./projection.mjs"
import { buildScope } from "./bounds.mjs"
const MIN_PIECE_M = 30 // m: shorter pieces are slivers where a line passes a pier tip on its way out (2 m, 1 m at the Battery, R)
const scope = await buildScope()
const clip = scope.bounds.clip
const ROOT = new URL("../../", import.meta.url).pathname
const GTFS = path.join(ROOT, "data-raw/gtfs")
function splitCsvLine(line) {
  const fields = [], n = line.length
  let i = 0, field = ""
  while (i <= n) {
    if (i === n || line[i] === ",") { fields.push(field); field = ""; i++ }
    else if (line[i] === '"') {
      i++
      while (i < n) {
        if (line[i] === '"' && line[i+1] === '"') { field += '"'; i += 2 }
        else if (line[i] === '"') { i++; break }
        else field += line[i++]
      }
    } else field += line[i++]
  }
  return fields
}
function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/)
  const headers = splitCsvLine(lines[0])
  return lines.slice(1).filter(l => l.trim()).map(l => {
    const vals = splitCsvLine(l)
    return Object.fromEntries(headers.map((h,i) => [h, vals[i] ?? ""]))
  })
}
function dpSimplify(pts, tol) {
  if (pts.length < 3) return pts
  let maxD = 0, idx = 0
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length-1]
  const dx = bx-ax, dy = by-ay, len = Math.hypot(dx,dy)
  for (let i = 1; i < pts.length-1; i++) {
    const d = len < 1e-9 ? Math.hypot(pts[i][0]-ax, pts[i][1]-ay)
      : Math.abs(dx*(ay-pts[i][1]) - (ax-pts[i][0])*dy) / len
    if (d > maxD) { maxD = d; idx = i }
  }
  if (maxD > tol) {
    const l = dpSimplify(pts.slice(0, idx+1), tol)
    const r = dpSimplify(pts.slice(idx), tol)
    return [...l.slice(0,-1), ...r]
  }
  return [pts[0], pts[pts.length-1]]
}
const routesCsv = parseCsv(await readFile(path.join(GTFS, "routes.txt"), "utf8"))
const tripsCsv  = parseCsv(await readFile(path.join(GTFS, "trips.txt"), "utf8"))
const shapesCsv = parseCsv(await readFile(path.join(GTFS, "shapes.txt"), "utf8"))
const stopsCsv  = parseCsv(await readFile(path.join(GTFS, "stops.txt"), "utf8"))
const routeColor = new Map(routesCsv.map(r => [r.route_id, "#" + (r.route_color || "808183")]))
// shape_id → sorted points
const rawShapes = new Map()
for (const r of shapesCsv) {
  if (!rawShapes.has(r.shape_id)) rawShapes.set(r.shape_id, [])
  rawShapes.get(r.shape_id).push({ seq: +r.shape_pt_sequence, lat: +r.shape_pt_lat, lon: +r.shape_pt_lon })
}
// route_id → Set of shape_ids (dedupe)
const routeShapes = new Map()
for (const t of tripsCsv) {
  if (!routeShapes.has(t.route_id)) routeShapes.set(t.route_id, new Set())
  routeShapes.get(t.route_id).add(t.shape_id)
}
// ── Clip a polyline to the scope ring ──────────────────────────────────────────────────────────
// Ring edges with their bboxes; a segment's crossings are the parameters t ∈ (0, 1) where it meets an
// edge. Each sub-interval between crossings is inside or outside (its midpoint); inside runs chain into
// pieces. t = 0 / 1 reuse the original vertices, so in-scope vertices are unchanged.
const edges = clip.map((p, i) => {
  const q = clip[(i + 1) % clip.length]
  return { ax: p[0], az: p[1], bx: q[0], bz: q[1], x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), z0: Math.min(p[1], q[1]), z1: Math.max(p[1], q[1]) }
})
function crossings(a, b) {
  const ts = []
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1])
  const rx = b[0] - a[0], rz = b[1] - a[1]
  for (const e of edges) {
    if (e.x1 < x0 || e.x0 > x1 || e.z1 < z0 || e.z0 > z1) continue
    const sx = e.bx - e.ax, sz = e.bz - e.az
    const den = rx * sz - rz * sx
    if (den === 0) continue
    const qx = e.ax - a[0], qz = e.az - a[1]
    const t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den
    if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t)
  }
  return ts.sort((p, q) => p - q)
}
function clipPolyline(pts) {
  const pieces = []
  let cur = null
  const at = (a, b, t) => (t === 0 ? a : t === 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1]
    const ts = [0, ...crossings(a, b), 1]
    for (let k = 0; k + 1 < ts.length; k++) {
      const t0 = ts[k], t1 = ts[k + 1]
      if (t1 - t0 <= 0) continue
      const m = at(a, b, (t0 + t1) / 2)
      if (scope.inside(m[0], m[1])) {
        if (!cur) { cur = [at(a, b, t0)]; pieces.push(cur) }
        cur.push(at(a, b, t1))
      } else cur = null
    }
  }
  const len = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0)
  return pieces.filter(p => len(p) >= MIN_PIECE_M)
}

const routes = []
const dropped = [], split = []
let shapesIn = 0, shapesOut = 0, dupes = 0
for (const [routeId, shapeIds] of routeShapes) {
  const color = routeColor.get(routeId) ?? "#808183"
  const shapes = [], seen = new Set()
  for (const sid of shapeIds) {
    const pts = (rawShapes.get(sid) ?? []).sort((a,b) => a.seq - b.seq)
      .map(p => project(p.lon, p.lat))
    const pieces = clipPolyline(dpSimplify(pts, 20))
    shapesIn++
    if (pieces.length > 1) split.push(`${routeId}/${sid} → ${pieces.length}`)
    for (const piece of pieces) {
      const key = JSON.stringify(piece)
      if (seen.has(key)) { dupes++; continue }
      seen.add(key)
      shapes.push(piece)
    }
  }
  if (!shapes.length) { dropped.push(routeId); continue }
  shapesOut += shapes.length
  routes.push({ id: routeId, color, shapes })
}
const allStations = stopsCsv.filter(s => !s.parent_station)
const stations = allStations
  .map(s => { const [x,y] = project(+s.stop_lon, +s.stop_lat); return { id: s.stop_id, name: s.stop_name, x, y } })
  .filter(s => scope.inside(s.x, s.y))
const out = path.join(ROOT, "apps/web/public/data")
await mkdir(out, { recursive: true })
const json = JSON.stringify({ routes, stations })
await writeFile(path.join(out, "subway.json"), json)
console.log(`Wrote ${routes.length} routes, ${stations.length} stations (scope: ${routeShapes.size} GTFS routes, ${allStations.length} parent stations)`)
console.log(`  routes outside the scope (dropped): ${dropped.join(", ") || "none"}`)
console.log(`  shapes: ${shapesIn} GTFS shapes → ${shapesOut} pieces inside the scope (${dupes} identical pieces merged); split in two or more: ${split.join(", ") || "none"}`)
console.log(`  ${(json.length / 1024).toFixed(1)} KB`)
