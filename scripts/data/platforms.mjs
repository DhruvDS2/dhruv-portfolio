#!/usr/bin/env node
/**
 * platforms.mjs: each section's station in 3D (REALISM RUN, lane R3) → apps/web/public/data/platforms.json
 * (PlatformsData, packages/city/src/types.ts): street entrance → stairs → platform, in scene metres (the shared
 * projection, projection.mjs; y up, street level 0).
 *
 *   node scripts/data/platforms.mjs           # build (fetches data-raw/subway-entrances.json only if it's missing)
 *   node scripts/data/platforms.mjs --fetch   # re-download the MTA entrances first (re-verifies the fields)
 *   node scripts/data/platforms.mjs --check   # fail if the committed platforms.json differs from a fresh build
 *
 * Runs after travel.mjs (reads its station choice) and needs data-raw/streets.geojson (streets.mjs / fetch.mjs).
 *
 * ── Inputs (all local; headers checked by readGtfs / the field check below, which throw if one is missing) ──
 *   apps/web/public/data/travel.json  stations[].stopId: the parent stop of each section's complex that its trips
 *                                     board/alight at (T1), so the platform is where R4's train arrives.
 *   data-raw/gtfs/ (MTA NYCT gtfs_subway.zip; feed_version printed and stored in meta)
 *     stops.txt      stop_id, stop_name, stop_lat, stop_lon, location_type, parent_station
 *     calendar.txt   service_id, monday … sunday              the one Mon–Fri service ("Weekday")
 *     trips.txt      route_id, trip_id, service_id, shape_id
 *     stop_times.txt trip_id, stop_id, arrival_time, departure_time, stop_sequence
 *     routes.txt     route_id, route_short_name, route_color   the sign's bullets (sidecar `bullets`)
 *     shapes.txt     shape_id, shape_pt_sequence, shape_pt_lat, shape_pt_lon
 *   data-raw/streets.geojson  NYC Street Centerline (CSCL) inkn-q76z, Manhattan, constructed (the download and the
 *                             field meanings are in streets.mjs's header; verified live 2026-11-22). Used here:
 *                             the_geom (multiline), stname_label, rw_type (1 = Street), streetwidth (paved feet).
 *   packages/city/src/constants.ts  PLATFORM (depthM, widthM, lengthM, stairWidthM), RIDE_STATIONS.
 *   data-raw/subway-entrances.json  MTA Subway Entrances and Exits: 2024, data.ny.gov Socrata id i9wp-a4ja (the ONLY
 *     data.ny.gov dataset allowed, decision 73), attribution Metropolitan Transportation Authority, rows updated
 *     2025-12-05T18:36:18Z, 2,120 rows; no licence field on the dataset (NY Open Data terms of use). Downloaded
 *     whole (one request, $order=:id) by --fetch or when missing; gitignored like the rest of data-raw/.
 *     Fields used (fieldName · Socrata type, verified live 2026-11-22):
 *       gtfs_stop_id · text           "The GTFS Stop ID or IDs for the station" (several joined by "; ", e.g. "718; R09")
 *       entrance_type · text          Stair, Stair/Escalator, Elevator, Escalator, Easement - Street/Passage, Station House, …
 *       entry_allowed · text          "YES" / "NO"
 *       entrance_latitude · number, entrance_longitude · number   WGS84
 *       (kept in the raw file for the record: stop_name, constituent_station_name, exit_allowed)
 *
 * ── Method ──────────────────────────────────────────────────────────────────────────────────────────────
 *  1. Station + routes: travel.json's stopId per section; its GTFS stop_name; the route_ids with ≥ 5 weekday trips
 *     departing that stop (any child platform) between 10:00 and 15:00 (the same midday window as travel.mjs).
 *  2. Track direction: the shape_id those trips use most; the nearest point on that polyline to the stop, and the
 *     chord ±TANGENT_M along the polyline around it.
 *  3. Entrance (decision 73): MTA's real entrances. Rows of i9wp-a4ja whose gtfs_stop_id (one id, or several joined
 *     by "; ") includes the stop and entry_allowed = "YES"; the stairs among them (entrance_type starting "Stair")
 *     when there are any; the one nearest the GTFS station point. The dataset has no stair orientation, so the
 *     stair descends along the street the entrance stands on (the nearest centreline within STREET_MAX_M that runs
 *     with the track, ≤ ALONG_MAX_DEG; else along the track), towards the station point. `"source": "mta"`.
 *  4. Stairs: one straight flight (two runs + a landing, NYC risers 7" / treads 11" ≈ 32.5°) from the stair top
 *     (street, y 0) down PLATFORM.depthM along the descent heading.
 *  5. Platform: a side platform along the track. Its back strip lies under the stair foot (the classic IRT street
 *     stair that lands on the platform at the back wall), so the platform centre is the stair foot moved
 *     STAIR_INSET_M towards the track; the track runs PLATFORM.widthM / 2 + EDGE_TO_TRACK_M beyond the platform
 *     centre (its offset from the GTFS shape is logged; ≤ MAX_TRACK_OFFSET_M, like the outer local track of a 4-track
 *     line). Along the track the platform centre is the station point's projection, moved only if the stair foot
 *     would land closer than END_MARGIN_M to an end.
 *
 * ── Conventions (also written into platforms.json meta) ───────────────────────────────────────────────────
 *   heading h (radians) is a three.js rotation.y: direction(h) = (cos h, 0, −sin h) in scene x/z. A group with
 *   rotation.y = platform.heading has local +X along the track and local +Z from the track towards the platform's
 *   back wall, so a camera on the platform looking along local −Z faces the far (track) wall. entrance.heading is
 *   the descent direction (down the stairs) in the same convention.
 *   Sidecar fields (not in the frozen PlatformDef): entrance.source "mta", entrance.type (entrance_type),
 *   entrance.street (the street the stair runs along, null = along the track), track { x, y, z } (rail-top centre opposite the platform centre) + track.offsetM (from the GTFS shape),
 *   shapeId, next [{ to, minutes }] (the LED board: scheduled in-train minutes to each other section along T1's
 *   travel.json route, median of weekday 10:00–15:00 trips per leg, transfers add 0, rounded up), bullets [{ label, color }] (route_short_name + route_color, one per name: 6X shows as the 6).
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs"
import path from "path"
import { pathToFileURL } from "url"
import { readGtfs, gtfsSeconds } from "./travel/gtfs.mjs"
import { geoPoint } from "./travel/geo.mjs"
import { project } from "./projection.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
const GTFS = path.join(ROOT, "data-raw/gtfs")
const STREETS = path.join(ROOT, "data-raw/streets.geojson")
const TRAVEL = path.join(ROOT, "apps/web/public/data/travel.json")
const OUT = path.join(ROOT, "apps/web/public/data/platforms.json")
const SUMMARY = path.join(ROOT, "docs/screens/r3/platforms.txt")
const ENTRANCES_RAW = path.join(ROOT, "data-raw/subway-entrances.json")
const CHECK = process.argv.includes("--check")
const FETCH = process.argv.includes("--fetch")
const MTA_HOST = "https://data.ny.gov", MTA_ID = "i9wp-a4ja"
// Verified LIVE 2026-11-22 (/api/views/i9wp-a4ja.json; --fetch re-checks every name + type and stops on a change).
const MTA_FIELDS = {
  gtfs_stop_id: "text", stop_name: "text", constituent_station_name: "text", entrance_type: "text",
  entry_allowed: "text", exit_allowed: "text", entrance_latitude: "number", entrance_longitude: "number",
}

// Tuning (lane R3). Metres / degrees.
const WINDOW_S = [10 * 3600, 15 * 3600]
const MIN_TRIPS = 5
const TANGENT_M = 40
const ALONG_MAX_DEG = 20         // a street "runs with the track" within this angle
const STREET_MAX_M = 40          // the entrance's street: the nearest such centreline within this distance
const RISER_M = 0.1778, TREAD_M = 0.2794, LANDING_M = 1.5
export const EDGE_TO_TRACK_M = 1.55   // platform edge → track centre (half an IRT car, 2.67 m, + the gap)
export const STAIR_INSET_M = 3.0      // platform centre → stair centreline, towards the back wall (0.4 m clear of it)
const MAX_TRACK_OFFSET_M = 12   // wide avenues put the sidewalk stairs ~15–20 m from the line's centre
const END_MARGIN_M = 20
const RAIL_TOP_BELOW_FLOOR_M = 1.05   // platform floor above the rail top
const DEG = Math.PI / 180
const r2 = v => Math.round(v * 100) / 100
const r4 = v => Math.round(v * 1e4) / 1e4

async function loadConstants() {
  const file = path.join(ROOT, "packages/city/src/constants.ts")
  try {
    const m = await import(pathToFileURL(file).href)
    return { PLATFORM: m.PLATFORM, RIDE_STATIONS: m.RIDE_STATIONS }
  } catch {
    const src = readFileSync(file, "utf8")
    const grab = name => {
      const m = src.match(new RegExp(`export const ${name} = (\\{[\\s\\S]*?\\n\\}) as const`))
      if (!m) throw new Error(`constants.ts: cannot find ${name}`)
      return Function(`"use strict"; return (${m[1]})`)()
    }
    return { PLATFORM: grab("PLATFORM"), RIDE_STATIONS: grab("RIDE_STATIONS") }
  }
}
const { PLATFORM, RIDE_STATIONS } = await loadConstants()
const SECTIONS = Object.keys(RIDE_STATIONS)

// ── GTFS ─────────────────────────────────────────────────────────────────────────────────────────────
const feedVersion = readGtfs(GTFS, "feed_info.txt", ["feed_version"])[0].feed_version
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
const weekday = readGtfs(GTFS, "calendar.txt", ["service_id", ...DAYS])
  .filter(c => DAYS.every((d, i) => c[d] === (i < 5 ? "1" : "0"))).map(c => c.service_id)
if (weekday.length !== 1) throw new Error(`calendar.txt: expected one Mon–Fri service_id, found [${weekday}]`)
const stops = readGtfs(GTFS, "stops.txt", ["stop_id", "stop_name", "stop_lat", "stop_lon", "location_type", "parent_station"])
const parentOf = new Map(stops.map(s => [s.stop_id, s.location_type === "1" ? s.stop_id : s.parent_station]))
const stopById = new Map(stops.map(s => [s.stop_id, s]))
const travel = JSON.parse(readFileSync(TRAVEL, "utf8"))
const chosen = new Map(travel.stations.map(s => [s.id, s.stopId]))
for (const id of SECTIONS) {
  const sid = chosen.get(id)
  if (!sid) throw new Error(`travel.json: no station for ${id}`)
  if (!RIDE_STATIONS[id].stopIds.includes(sid)) throw new Error(`travel.json: ${id} → ${sid} is not one of RIDE_STATIONS.${id}`)
  const s = stopById.get(sid)
  if (!s || s.location_type !== "1") throw new Error(`stops.txt: ${sid} is not a parent stop`)
}
const wanted = new Set(chosen.values())
const routeInfo = new Map(readGtfs(GTFS, "routes.txt", ["route_id", "route_short_name", "route_color"]).map(r => [r.route_id, r]))
const trips = new Map(readGtfs(GTFS, "trips.txt", ["route_id", "trip_id", "service_id", "shape_id"])
  .filter(t => t.service_id === weekday[0]).map(t => [t.trip_id, t]))
const routeTrips = new Map() // stop → Map(route → n)
const shapeTrips = new Map() // stop → Map(shape → n)
const legRoutes = new Set(travel.paths.flatMap(p => p.legs.map(l => l.routeId)))
const tripTimes = new Map()  // trip → [{ seq, name, arr, dep }] for the routes travel.json rides (LED board minutes)
for (const r of readGtfs(GTFS, "stop_times.txt", ["trip_id", "stop_id", "arrival_time", "departure_time", "stop_sequence"])) {
  const t = trips.get(r.trip_id)
  if (!t) continue
  const p = parentOf.get(r.stop_id)
  if (legRoutes.has(t.route_id)) {
    if (!tripTimes.has(r.trip_id)) tripTimes.set(r.trip_id, [])
    tripTimes.get(r.trip_id).push({ seq: +r.stop_sequence, name: stopById.get(p)?.stop_name, arr: gtfsSeconds(r.arrival_time), dep: gtfsSeconds(r.departure_time) })
  }
  if (!wanted.has(p)) continue
  const dep = gtfsSeconds(r.departure_time)
  if (dep < WINDOW_S[0] || dep >= WINDOW_S[1]) continue
  const bump = (m, k) => m.set(k, (m.get(k) ?? 0) + 1)
  if (!routeTrips.has(p)) { routeTrips.set(p, new Map()); shapeTrips.set(p, new Map()) }
  bump(routeTrips.get(p), t.route_id)
  if (t.shape_id) bump(shapeTrips.get(p), t.shape_id)
}
// LED board minutes: scheduled in-train time of each travel.json trip (T1's route), leg by leg: the median, over the
// weekday trips of the leg's route that leave its boarding stop between 10:00 and 15:00, of (arrival at the alighting
// stop − departure from the boarding stop). Transfers add nothing (no walking time is invented); rounded up to a minute.
const tripsByRoute = new Map()
for (const [id, rows] of tripTimes) {
  rows.sort((a, b) => a.seq - b.seq)
  const rt = trips.get(id).route_id
  if (!tripsByRoute.has(rt)) tripsByRoute.set(rt, [])
  tripsByRoute.get(rt).push(rows)
}
function legSeconds(leg) {
  const from = leg.stationNames[0], to = leg.stationNames.at(-1), samples = []
  for (const rows of tripsByRoute.get(leg.routeId) ?? []) {
    const i = rows.findIndex(r => r.name === from)
    if (i < 0 || rows[i].dep < WINDOW_S[0] || rows[i].dep >= WINDOW_S[1]) continue
    const j = rows.findIndex((r, k) => k > i && r.name === to)
    if (j > i) samples.push(rows[j].arr - rows[i].dep)
  }
  if (!samples.length) throw new Error(`no ${leg.routeId} trip ${from} → ${to} in the midday window`)
  samples.sort((a, b) => a - b)
  return samples[Math.floor(samples.length / 2)]
}
const rideMinutes = new Map(travel.paths.map(p => [`${p.from}|${p.to}`, Math.ceil(p.legs.reduce((s, l) => s + legSeconds(l), 0) / 60)]))
const shapeFor = new Map()
for (const sid of wanted) {
  const counts = [...(shapeTrips.get(sid) ?? [])].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
  if (!counts.length) throw new Error(`no weekday midday trip with a shape stops at ${sid}`)
  shapeFor.set(sid, counts[0][0])
}
const needShapes = new Set(shapeFor.values())
const shapeRows = new Map()
for (const r of readGtfs(GTFS, "shapes.txt", ["shape_id", "shape_pt_sequence", "shape_pt_lat", "shape_pt_lon"])) {
  if (!needShapes.has(r.shape_id)) continue
  if (!shapeRows.has(r.shape_id)) shapeRows.set(r.shape_id, [])
  shapeRows.get(r.shape_id).push({ seq: +r.shape_pt_sequence, lat: +r.shape_pt_lat, lon: +r.shape_pt_lon })
}
const shapes = new Map([...shapeRows].map(([id, rows]) => [id, rows.sort((a, b) => a.seq - b.seq).map(p => geoPoint(p.lat, p.lon))]))

// Nearest point on a polyline + the point `m` metres from it along the polyline (scene metres).
function nearestOnPolyline(pts, x, z) {
  let best = { d: Infinity }
  for (let j = 0; j + 1 < pts.length; j++) {
    const a = pts[j], b = pts[j + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz
    const t = L2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2))
    const px = a.x + t * dx, pz = a.z + t * dz, d = Math.hypot(px - x, pz - z)
    if (d < best.d) best = { d, j, t, x: px, z: pz }
  }
  return best
}
function walk(pts, at, m) {
  let j = at.j, x = at.x, z = at.z, left = Math.abs(m)
  if (m >= 0) {
    for (let k = j + 1; k < pts.length; k++) {
      const seg = Math.hypot(pts[k].x - x, pts[k].z - z)
      if (seg >= left) { const f = left / seg; return [x + f * (pts[k].x - x), z + f * (pts[k].z - z)] }
      left -= seg; x = pts[k].x; z = pts[k].z
    }
  } else {
    for (let k = j; k >= 0; k--) {
      const seg = Math.hypot(pts[k].x - x, pts[k].z - z)
      if (seg >= left) { const f = left / seg; return [x + f * (pts[k].x - x), z + f * (pts[k].z - z)] }
      left -= seg; x = pts[k].x; z = pts[k].z
    }
  }
  return [x, z]
}

// ── Streets: segments (the stair runs along the street its entrance stands on) ──────────────────────
const streets = JSON.parse(readFileSync(STREETS, "utf8"))
for (const f of streets.features.slice(0, 50)) for (const k of ["stname_label", "rw_type"]) if (!(k in f.properties)) throw new Error(`streets.geojson: field ${k} missing`)
const segments = [] // { ax, az, bx, bz, name }
for (const f of streets.features) {
  if (String(f.properties.rw_type) !== "1" || !f.geometry) continue
  const lines = f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates]
  for (const line of lines) for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = project(...line[i]), [bx, bz] = project(...line[i + 1])
    if (Math.hypot(bx - ax, bz - az) > 1e-3) segments.push({ ax, az, bx, bz, name: f.properties.stname_label })
  }
}

// ── MTA Subway Entrances and Exits (i9wp-a4ja), fetched once into data-raw/ ────────────────────────────
async function fetchEntrances() {
  const res = await fetch(`${MTA_HOST}/api/views/${MTA_ID}.json`)
  if (!res.ok) throw new Error(`${MTA_ID} metadata: HTTP ${res.status}`)
  const view = await res.json()
  const cols = new Map(view.columns.map(c => [c.fieldName, c.dataTypeName]))
  for (const [f, t] of Object.entries(MTA_FIELDS)) {
    if (cols.get(f) !== t) throw new Error(`${MTA_ID}: field ${f} is ${cols.get(f) ?? "missing"}, expected ${t} (columns: ${[...cols.keys()].join(", ")})`)
  }
  const q = new URLSearchParams({ $select: Object.keys(MTA_FIELDS).join(","), $order: ":id", $limit: "50000" })
  const data = await fetch(`${MTA_HOST}/resource/${MTA_ID}.json?${q}`)
  if (!data.ok) throw new Error(`${MTA_ID} rows: HTTP ${data.status}`)
  const rows = await data.json()
  const raw = { dataset: MTA_ID, name: view.name, attribution: view.attribution, rowsUpdatedAt: new Date(view.rowsUpdatedAt * 1000).toISOString(), rows }
  mkdirSync(path.dirname(ENTRANCES_RAW), { recursive: true })
  writeFileSync(ENTRANCES_RAW, JSON.stringify(raw))
  console.log(`${MTA_ID}: ${rows.length} entrances (${view.name}, rows updated ${raw.rowsUpdatedAt}) → ${path.relative(ROOT, ENTRANCES_RAW)}`)
}
if (FETCH || !existsSync(ENTRANCES_RAW)) await fetchEntrances()
const mta = JSON.parse(readFileSync(ENTRANCES_RAW, "utf8"))
for (const f of Object.keys(MTA_FIELDS)) if (!mta.rows.some(r => f in r)) throw new Error(`${ENTRANCES_RAW}: no row has ${f}`)
const stopIdsOf = r => String(r.gtfs_stop_id ?? "").split(/[;,\s]+/).filter(Boolean)

// ── Build ────────────────────────────────────────────────────────────────────────────────────────────
const { depthM, widthM, lengthM, stairWidthM } = PLATFORM
const flights = depthM / RISER_M
const runM = flights * TREAD_M + LANDING_M
const routeOrder = r => (/^\d/.test(r) ? `0${r.padStart(3, "0")}` : `1${r}`)
const lines = [], platforms = []
for (const id of SECTIONS) {
  const stopId = chosen.get(id), stop = stopById.get(stopId)
  const P = geoPoint(+stop.stop_lat, +stop.stop_lon)
  const routes = [...(routeTrips.get(stopId) ?? [])].filter(([, n]) => n >= MIN_TRIPS).map(([r]) => r).sort((a, b) => (routeOrder(a) < routeOrder(b) ? -1 : 1))
  if (!routes.length) throw new Error(`${id}: no route with ≥ ${MIN_TRIPS} midday weekday trips at ${stopId}`)
  const shapeId = shapeFor.get(stopId), shape = shapes.get(shapeId)
  const Q = nearestOnPolyline(shape, P.x, P.z)
  const [ax, az] = walk(shape, Q, -TANGENT_M), [bx, bz] = walk(shape, Q, TANGENT_M)
  const tl = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / tl, tz = (bz - az) / tl

  // The real entrance: entry allowed, a stair where the station has one, nearest the station point.
  const cand = mta.rows.filter(r => stopIdsOf(r).includes(stopId) && r.entry_allowed === "YES")
  if (!cand.length) throw new Error(`${id}: ${MTA_ID} has no entry-allowed entrance for GTFS stop ${stopId}`)
  const stairsOnly = cand.filter(r => /^Stair/.test(r.entrance_type))
  const pool = (stairsOnly.length ? stairsOnly : cand).map(r => ({ r, ...geoPoint(+r.entrance_latitude, +r.entrance_longitude) }))
  pool.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z) || a.lat - b.lat || a.lon - b.lon)
  const ent = pool[0], E = { x: ent.x, z: ent.z }, entDist = Math.hypot(E.x - P.x, E.z - P.z)
  // Descent heading: along the street the entrance stands on (the nearest centreline within STREET_MAX_M that
  // runs with the track, ≤ ALONG_MAX_DEG), else along the track; towards the station point.
  let street = null
  for (const s of segments) {
    const dx = s.bx - s.ax, dz = s.bz - s.az, L = Math.hypot(dx, dz)
    if (Math.abs((dx * tx + dz * tz) / L) < Math.cos(ALONG_MAX_DEG * DEG)) continue
    const f = Math.max(0, Math.min(1, ((E.x - s.ax) * dx + (E.z - s.az) * dz) / (L * L)))
    const d = Math.hypot(s.ax + f * dx - E.x, s.az + f * dz - E.z)
    if (d <= STREET_MAX_M && (!street || d < street.d)) street = { d, ux: dx / L, uz: dz / L, name: s.name }
  }
  let ux = street ? street.ux : tx, uz = street ? street.uz : tz
  const toP = (P.x - E.x) * ux + (P.z - E.z) * uz
  if (Math.abs(toP) < 3 ? ux * tx + uz * tz < 0 : toP < 0) { ux = -ux; uz = -uz }
  const entranceHeading = Math.atan2(-uz, ux)
  const B = { x: E.x + ux * runM, z: E.z + uz * runM }

  // Platform frame: local +Z (sin h, cos h) = from the track towards the stair foot; local +X = (cos h, −sin h).
  let nx = -tz, nz = tx
  if ((B.x - Q.x) * nx + (B.z - Q.z) * nz < 0) { nx = -nx; nz = -nz }
  const heading = Math.atan2(nx, nz)
  const px = Math.cos(heading), pz = -Math.sin(heading) // local +X
  const lB = (B.x - Q.x) * nx + (B.z - Q.z) * nz, sB = (B.x - Q.x) * px + (B.z - Q.z) * pz
  let centreLat = lB - STAIR_INSET_M
  let trackOffset = centreLat - widthM / 2 - EDGE_TO_TRACK_M
  if (Math.abs(trackOffset) > MAX_TRACK_OFFSET_M) {
    trackOffset = Math.sign(trackOffset) * MAX_TRACK_OFFSET_M
    centreLat = trackOffset + widthM / 2 + EDGE_TO_TRACK_M
  }
  const half = lengthM / 2 - END_MARGIN_M
  const centreAlong = Math.min(sB + half, Math.max(sB - half, 0))
  const C = { x: Q.x + nx * centreLat + px * centreAlong, z: Q.z + nz * centreLat + pz * centreAlong }
  const T = { x: C.x - nx * (widthM / 2 + EDGE_TO_TRACK_M), z: C.z - nz * (widthM / 2 + EDGE_TO_TRACK_M) }
  const skewDeg = Math.acos(Math.min(1, Math.abs(ux * px + uz * pz))) / DEG
  const footLat = (B.x - C.x) * nx + (B.z - C.z) * nz, footAlong = (B.x - C.x) * px + (B.z - C.z) * pz

  platforms.push({
    id, stopId, name: stop.stop_name, routes,
    entrance: { x: r2(E.x), z: r2(E.z), heading: r4(entranceHeading), source: "mta", type: ent.r.entrance_type, street: street?.name ?? null },
    stairs: { top: [r2(E.x), 0, r2(E.z)], bottom: [r2(B.x), -depthM, r2(B.z)], widthM: stairWidthM },
    platform: { x: r2(C.x), y: -depthM, z: r2(C.z), heading: r4(heading), lengthM, widthM },
    track: { x: r2(T.x), y: r2(-depthM - RAIL_TOP_BELOW_FLOOR_M), z: r2(T.z), offsetM: r2(trackOffset) },
    shapeId,
    // The LED board: the other sections, soonest first, with the scheduled ride time (minutes, GTFS).
    next: SECTIONS.filter(o => o !== id).map(o => ({ to: o, minutes: rideMinutes.get(`${id}|${o}`) }))
      .sort((a, b) => a.minutes - b.minutes || SECTIONS.indexOf(a.to) - SECTIONS.indexOf(b.to)),
    // The sign's bullets: route_short_name + route_color (routes.txt), one per name; the diamond expresses (6X, 7X, FX) show as their base bullet, as on the platform signs.
    bullets: [...new Map(routes.map(r => routeInfo.get(r)).filter(Boolean).map(r => [r.route_short_name.replace(/^(\w+)X$/, "$1"), `#${r.route_color.toUpperCase()}`])).entries()]
      .map(([label, color]) => ({ label, color })),
  })
  lines.push(
    `${id.padEnd(11)} ${stopId.padEnd(4)} ${stop.stop_name.padEnd(15)} routes ${routes.join(" ").padEnd(6)} shape ${shapeId.padEnd(11)}` +
    ` entrance ${ent.r.entrance_type} ${ent.lat},${ent.lon} (${entDist.toFixed(0)} m from the stop; ${cand.length} entry-allowed, ${stairsOnly.length} stairs) along ${street?.name ?? "the track"}  stair foot local (${footAlong.toFixed(1)}, ${footLat.toFixed(1)})` +
    `  track offset ${trackOffset.toFixed(1)} m  stair/track skew ${skewDeg.toFixed(1)}°`,
  )
}

const meta = {
  generator: "scripts/data/platforms.mjs (lane R3)",
  gtfsFeedVersion: feedVersion,
  sources: {
    station: "MTA NYCT GTFS static (gtfs_subway.zip): stops.txt, trips.txt, stop_times.txt, shapes.txt; station choice from travel.json (T1)",
    entrance: `MTA Subway Entrances and Exits: 2024 (${MTA_ID}, data.ny.gov, rows updated ${mta.rowsUpdatedAt}): the entry-allowed stair nearest the GTFS station point (decision 73); descent along the street it stands on (NYC Street Centerline inkn-q76z)`,
  },
  conventions: {
    heading: "three.js rotation.y; direction(h) = (cos h, 0, -sin h) in scene x/z. platform: local +X along the track, local +Z from the track to the back wall; entrance.heading = the descent direction",
    units: "scene metres (1 unit = 1 m); street level y = 0; platform.y = the floor; track.y = the rail top",
  },
  crossSection: { edgeToTrackM: EDGE_TO_TRACK_M, stairInsetM: STAIR_INSET_M, railTopBelowFloorM: RAIL_TOP_BELOW_FLOOR_M, stairRunM: r2(runM) },
}
const json = JSON.stringify({ meta, platforms }, null, 1) + "\n"
if (CHECK) {
  const have = readFileSync(OUT, "utf8")
  if (have !== json) { console.error("platforms.json differs from a fresh build"); process.exit(1) }
  console.log("platforms.json: up to date")
} else {
  writeFileSync(OUT, json)
  mkdirSync(path.dirname(SUMMARY), { recursive: true })
  writeFileSync(SUMMARY, `platforms.mjs: GTFS ${feedVersion}\n${lines.join("\n")}\n`)
  console.log(`platforms.json: ${platforms.length} platforms, ${json.length} bytes (GTFS ${feedVersion})`)
  for (const l of lines) console.log("  " + l)
}
