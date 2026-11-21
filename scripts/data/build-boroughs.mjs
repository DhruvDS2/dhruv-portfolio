#!/usr/bin/env node
/**
 * build-boroughs.mjs
 * Input:  data-raw/boroughs.geojson
 * Output: apps/web/public/data/boroughs.json
 * Dataset: NYC Open Data Borough Boundaries ID: 7t3b-ywvw
 *   Name field: BoroName  Code field: BoroCode
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import path from "path"
const ROOT = new URL("../../", import.meta.url).pathname
const LON0 = -73.9855, LAT0 = 40.758, K = 111320
const cosLat = Math.cos(LAT0 * Math.PI / 180)
function project([lon, lat]) { return [(lon - LON0) * cosLat * K, (lat - LAT0) * K] }
function simplify(pts, tol) {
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
    const l = simplify(pts.slice(0, idx+1), tol)
    const r = simplify(pts.slice(idx), tol)
    return [...l.slice(0,-1), ...r]
  }
  return [pts[0], pts[pts.length-1]]
}
const raw = JSON.parse(await readFile(path.join(ROOT, "data-raw/boroughs.geojson"), "utf8"))
const boroughs = []
for (const f of raw.features) {
  const id = f.properties.BoroCode || f.properties.borocode
  const name = f.properties.BoroName || f.properties.boro_name
  const rings = []
  const coords = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates
  for (const poly of coords) {
    const outer = poly[0].map(project)
    rings.push(simplify(outer, 50))
  }
  boroughs.push({ id: String(id), name, rings })
}
const out = path.join(ROOT, "apps/web/public/data")
await mkdir(out, { recursive: true })
await writeFile(path.join(out, "boroughs.json"), JSON.stringify({ boroughs }))
console.log(`Wrote ${boroughs.length} boroughs`)
