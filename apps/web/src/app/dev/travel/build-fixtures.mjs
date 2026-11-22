#!/usr/bin/env node
/**
 * build-fixtures.mjs: hand-built TravelPath fixtures for the /dev/travel proof (Lane T3).
 *
 *   node apps/web/src/app/dev/travel/build-fixtures.mjs   →   apps/web/src/app/dev/travel/fixtures.ts
 *
 * Everything comes from data-raw/gtfs (MTA gtfs_subway.zip, feed_version
 * 20261028-fall-2026-pick-with-long-term-supplements), never from memory. Fields used:
 *   stops.txt       stop_id, stop_name, stop_lat, stop_lon, location_type, parent_station
 *   trips.txt       route_id, trip_id, service_id, shape_id
 *   stop_times.txt  trip_id, stop_id, stop_sequence
 *   shapes.txt      shape_id, shape_pt_sequence, shape_pt_lat, shape_pt_lon
 *   routes.txt      route_id, route_color
 *   transfers.txt   from_stop_id, to_stop_id   (only to assert that each hand-picked transfer exists)
 *
 * Per leg (route, boarding parent stop, alighting parent stop):
 *   1. Candidate trips: service_id "Weekday" trips of the route whose stop_times visit both
 *      parent stops (platforms <parent>N / <parent>S) in that order.
 *   2. The most common stop pattern between the two stops wins (so late-night local
 *      patterns don't), then the most common shape_id among those trips.
 *   3. stationNames = stop_name of every stop in that pattern (boarding stop first).
 *   4. Each stop is snapped to its nearest point on the shape, searching forward only; the
 *      shape is cut from the first to the last stop.
 *   5. stationM / lengthM = haversine metres along the cut (unprojected) shape.
 *   6. points = the cut shape through the shared projection (scripts/data/projection.mjs),
 *      Douglas–Peucker simplified at RIDE.simplifyM = 3 m, rounded to 0.1 m.
 *   color = routes.txt route_color, which is what subway.json (and so SubwayLines) draws.
 *
 * These are FIXTURES for the HUD, not routing: T1's scripts/travel.mjs builds the real
 * public/data/travel.json with Dijkstra and may pick different trips. Same shape (TravelPath).
 */
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { project } from "../../../../../../scripts/data/projection.mjs"

const HERE = path.dirname(new URL(import.meta.url).pathname)
const ROOT = path.resolve(HERE, "../../../../../../")
const GTFS = path.join(ROOT, "data-raw/gtfs")
const SIMPLIFY_M = 3 // RIDE.simplifyM (packages/city/src/constants.ts)

// Each fixture: section stations from RIDE_STATIONS (constants.ts) and the legs we ride.
const FIXTURES = [
  {
    id: "about-experience",
    title: "About → Experience",
    from: "about", to: "experience",
    legs: [{ route: "2", from: "127", to: "230" }],           // Times Sq-42 St → Wall St
  },
  {
    id: "interests-life",
    title: "Interests → Life (two transfers)",
    from: "interests", to: "life",
    legs: [
      { route: "1", from: "122", to: "127" },                  // 79 St → Times Sq-42 St
      { route: "GS", from: "902", to: "901" },                 // shuttle → Grand Central-42 St
      { route: "6", from: "631", to: "627" },                  // Grand Central-42 St → 77 St
    ],
  },
  {
    id: "interests-say-hi",
    title: "Interests → Say hi (one long leg)",
    from: "interests", to: "say-hi",
    legs: [{ route: "1", from: "122", to: "142" }],           // 79 St → South Ferry
  },
]

// ── CSV (quoted fields, as in build-subway.mjs) ─────────────────────────────
function splitCsvLine(line) {
  const out = []; let f = "", i = 0; const n = line.length
  while (i <= n) {
    if (i === n || line[i] === ",") { out.push(f); f = ""; i++ }
    else if (line[i] === '"') {
      i++
      while (i < n) {
        if (line[i] === '"' && line[i + 1] === '"') { f += '"'; i += 2 }
        else if (line[i] === '"') { i++; break }
        else f += line[i++]
      }
    } else f += line[i++]
  }
  return out
}
async function csv(name) {
  const lines = (await readFile(path.join(GTFS, name), "utf8")).trim().split(/\r?\n/)
  const head = splitCsvLine(lines[0])
  return lines.slice(1).filter(Boolean).map((l) => {
    const v = splitCsvLine(l)
    return Object.fromEntries(head.map((h, i) => [h, v[i] ?? ""]))
  })
}

const [stops, trips, stopTimes, shapes, routes, transfers] = await Promise.all(
  ["stops.txt", "trips.txt", "stop_times.txt", "shapes.txt", "routes.txt", "transfers.txt"].map(csv),
)
const stopById = new Map(stops.map((s) => [s.stop_id, s]))
const parentOf = (id) => stopById.get(id)?.parent_station || id
const routeColor = new Map(routes.map((r) => [r.route_id, `#${r.route_color}`]))
const tripById = new Map(trips.map((t) => [t.trip_id, t]))
const transferPairs = new Set(transfers.map((t) => `${t.from_stop_id}>${t.to_stop_id}`))

const timesByTrip = new Map()
for (const st of stopTimes) {
  let a = timesByTrip.get(st.trip_id)
  if (!a) timesByTrip.set(st.trip_id, (a = []))
  a.push({ seq: +st.stop_sequence, stop: st.stop_id })
}
for (const a of timesByTrip.values()) a.sort((x, y) => x.seq - y.seq)

const shapePts = new Map()
for (const p of shapes) {
  let a = shapePts.get(p.shape_id)
  if (!a) shapePts.set(p.shape_id, (a = []))
  a.push({ seq: +p.shape_pt_sequence, lat: +p.shape_pt_lat, lon: +p.shape_pt_lon })
}
for (const a of shapePts.values()) a.sort((x, y) => x.seq - y.seq)

// ── geometry ────────────────────────────────────────────────────────────────
const R = 6371008.8
const rad = (d) => (d * Math.PI) / 180
function haversine(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
const lerp = (a, b, t) => ({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t })

/** Nearest point on the polyline at or after (seg, t) = `from`; planar in scene metres. */
function snap(pts, stop, from) {
  const [sx, sz] = project(+stop.stop_lon, +stop.stop_lat)
  let best = null
  for (let i = from.seg; i < pts.length - 1; i++) {
    const [ax, az] = project(pts[i].lon, pts[i].lat), [bx, bz] = project(pts[i + 1].lon, pts[i + 1].lat)
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz
    let t = L2 > 0 ? ((sx - ax) * dx + (sz - az) * dz) / L2 : 0
    t = Math.max(i === from.seg ? from.t : 0, Math.min(1, t))
    const d = Math.hypot(ax + dx * t - sx, az + dz * t - sz)
    if (!best || d < best.d) best = { seg: i, t, d }
  }
  if (!best) throw new Error(`could not snap ${stop.stop_name}`)
  if (best.d > 150) throw new Error(`${stop.stop_name} is ${best.d.toFixed(0)} m from the shape`)
  return best
}

function dp(pts, tol) {
  if (pts.length < 3) return pts
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1]
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy)
  let maxD = 0, idx = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = len < 1e-9 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay)
      : Math.abs(dx * (ay - pts[i][1]) - (ax - pts[i][0]) * dy) / len
    if (d > maxD) { maxD = d; idx = i }
  }
  if (maxD <= tol) return [pts[0], pts[pts.length - 1]]
  return [...dp(pts.slice(0, idx + 1), tol).slice(0, -1), ...dp(pts.slice(idx), tol)]
}
const r1 = (v) => Math.round(v * 10) / 10

// ── legs ────────────────────────────────────────────────────────────────────
function buildLeg({ route, from, to }) {
  const patterns = new Map() // pattern key → { stops, shapes: Map<shape_id, count>, count }
  for (const t of trips) {
    if (t.route_id !== route || t.service_id !== "Weekday") continue
    const st = timesByTrip.get(t.trip_id)
    if (!st) continue
    const i = st.findIndex((s) => parentOf(s.stop) === from)
    const j = st.findIndex((s) => parentOf(s.stop) === to)
    if (i < 0 || j <= i) continue
    const seq = st.slice(i, j + 1).map((s) => parentOf(s.stop))
    const key = seq.join(" ")
    let p = patterns.get(key)
    if (!p) patterns.set(key, (p = { seq, count: 0, shapes: new Map() }))
    p.count++
    p.shapes.set(t.shape_id, (p.shapes.get(t.shape_id) ?? 0) + 1)
  }
  const best = [...patterns.values()].sort((a, b) => b.count - a.count)[0]
  if (!best) throw new Error(`no Weekday ${route} trip from ${from} to ${to}`)
  const shapeId = [...best.shapes.entries()].sort((a, b) => b[1] - a[1])[0][0]
  const pts = shapePts.get(shapeId)
  if (!pts?.length) throw new Error(`shape ${shapeId} missing`)

  // Snap every stop forward along the shape, then cut first → last.
  let cur = { seg: 0, t: 0 }
  const snaps = best.seq.map((id) => (cur = snap(pts, stopById.get(id), cur)))
  const first = snaps[0], last = snaps[snaps.length - 1]
  const cut = [lerp(pts[first.seg], pts[first.seg + 1], first.t)]
  for (let i = first.seg + 1; i <= last.seg; i++) cut.push(pts[i])
  cut.push(lerp(pts[last.seg], pts[last.seg + 1], last.t))

  // Metres along the cut at each vertex, then at each stop.
  const along = [0]
  for (let i = 1; i < cut.length; i++) along.push(along[i - 1] + haversine(cut[i - 1], cut[i]))
  const stationM = snaps.map((s) => {
    if (s === first) return 0
    // vertex index in `cut` of the segment start: cut[0] is first's point, cut[k] = pts[first.seg + k]
    const k = s.seg - first.seg
    const a = cut[k], b = s.seg === last.seg ? cut[cut.length - 1] : cut[k + 1]
    const segStart = k === 0 ? first.t : 0
    const segEnd = s.seg === last.seg ? last.t : 1
    const frac = segEnd > segStart ? (s.t - segStart) / (segEnd - segStart) : 0
    return along[k] + haversine(a, b) * frac
  })
  const lengthM = along[along.length - 1]
  stationM[stationM.length - 1] = lengthM

  return {
    routeId: route,
    color: routeColor.get(route) ?? "#808183",
    stationNames: best.seq.map((id) => stopById.get(id).stop_name),
    stationM: stationM.map(r1),
    points: dp(cut.map((p) => project(p.lon, p.lat)), SIMPLIFY_M).map(([x, z]) => [r1(x), r1(z)]),
    lengthM: r1(lengthM),
    _source: { shapeId, trips: best.count, stopIds: best.seq },
  }
}

const out = []
for (const f of FIXTURES) {
  f.legs.forEach((l, i) => {
    const next = f.legs[i + 1]
    if (next && !transferPairs.has(`${l.to}>${next.from}`)) throw new Error(`no transfers.txt row ${l.to} → ${next.from}`)
  })
  const legs = f.legs.map(buildLeg)
  const lengthM = r1(legs.reduce((s, l) => s + l.lengthM, 0))
  out.push({ id: f.id, title: f.title, source: legs.map((l) => l._source), path: {
    from: f.from, to: f.to, lengthM, legs: legs.map(({ _source, ...l }) => l),
  } })
  console.log(`${f.id}: ${legs.map((l) => `${l.routeId} ${l.stationNames[0]} → ${l.stationNames.at(-1)} (${l.stationNames.length} stops, ${l.lengthM} m, ${l.points.length} pts, shape ${l._source.shapeId}, ${l._source.trips} trips)`).join(" | ")}`)
}

const ts = `// GENERATED by build-fixtures.mjs from data-raw/gtfs. Do not edit by hand; re-run the script.
// Hand-picked trips for the /dev/travel HUD proof (Lane T3). Same shape as T1's travel.json paths.
// \`source\` records, per leg, the GTFS shape_id, how many Weekday trips share the stop pattern, and
// the parent stop_ids of that pattern.
import type { TravelPath } from "@dhruv/city"

export interface TravelFixture {
  id: string
  title: string
  source: { shapeId: string; trips: number; stopIds: string[] }[]
  path: TravelPath
}

export const FIXTURES: readonly TravelFixture[] = ${JSON.stringify(out, null, 1)}
`
await writeFile(path.join(HERE, "fixtures.ts"), ts)
console.log(`wrote ${path.relative(ROOT, path.join(HERE, "fixtures.ts"))}`)
