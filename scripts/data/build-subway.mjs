#!/usr/bin/env node
/**
 * build-subway.mjs
 * Input:  data-raw/gtfs/ (extracted manually from gtfs.zip)
 * Output: apps/web/public/data/subway.json
 * MTA GTFS fields: routes.txt (route_id,route_color), shapes.txt (shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence)
 *   trips.txt (trip_id,route_id,shape_id), stops.txt (stop_id,stop_name,stop_lat,stop_lon,parent_station)
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import path from "path"
const ROOT = new URL("../../", import.meta.url).pathname
const GTFS = path.join(ROOT, "data-raw/gtfs")
const LON0 = -73.9855, LAT0 = 40.758, K = 111320
const cosLat = Math.cos(LAT0 * Math.PI / 180)
function project(lat, lon) { return [(lon - LON0) * cosLat * K, (lat - LAT0) * K] }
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
const routes = []
for (const [routeId, shapeIds] of routeShapes) {
  const color = routeColor.get(routeId) ?? "#808183"
  const shapes = []
  for (const sid of shapeIds) {
    const pts = (rawShapes.get(sid) ?? []).sort((a,b) => a.seq - b.seq)
      .map(p => project(p.lat, p.lon))
    shapes.push(dpSimplify(pts, 20))
  }
  routes.push({ id: routeId, color, shapes })
}
const stations = stopsCsv
  .filter(s => !s.parent_station)
  .map(s => { const [x,y] = project(+s.stop_lat, +s.stop_lon); return { id: s.stop_id, name: s.stop_name, x, y } })
const out = path.join(ROOT, "apps/web/public/data")
await mkdir(out, { recursive: true })
await writeFile(path.join(out, "subway.json"), JSON.stringify({ routes, stations }))
console.log(`Wrote ${routes.length} routes, ${stations.length} stations`)
