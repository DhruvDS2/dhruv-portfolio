#!/usr/bin/env node
/**
 * platforms.mjs: each section's station in 3D (REALISM RUN, lane R3) → apps/web/public/data/platforms.json
 * (PlatformsData, packages/city/src/types.ts): street entrance → stairs → platform, in scene metres (the shared
 * projection, projection.mjs; y up, street level 0).
 *
 *   node scripts/data/platforms.mjs           # build (local files only, no network)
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
 *     stop_times.txt trip_id, stop_id, departure_time
 *     shapes.txt     shape_id, shape_pt_sequence, shape_pt_lat, shape_pt_lon
 *   data-raw/streets.geojson  NYC Street Centerline (CSCL) inkn-q76z, Manhattan, constructed (the download and the
 *                             field meanings are in streets.mjs's header; verified live 2026-11-22). Used here:
 *                             the_geom (multiline), stname_label, rw_type (1 = Street), streetwidth (paved feet).
 *   packages/city/src/constants.ts  PLATFORM (depthM, widthM, lengthM, stairWidthM), RIDE_STATIONS.
 *
 * ── Method ──────────────────────────────────────────────────────────────────────────────────────────────
 *  1. Station + routes: travel.json's stopId per section; its GTFS stop_name; the route_ids with ≥ 5 weekday trips
 *     departing that stop (any child platform) between 10:00 and 15:00 (the same midday window as travel.mjs).
 *  2. Track direction: the shape_id those trips use most; the nearest point on that polyline to the stop, and the
 *     chord ±TANGENT_M along the polyline around it.
 *  3. Entrance (APPROXIMATE, decision 72): the real station point snapped to the nearest real street corner: the
 *     nearest centreline node (≤ 200 m) where a street running with the track (≤ 20°) meets a crossing street
 *     (≥ 30°: South Ferry's Peter Minuit Pl meets State St at 33°). The stair top sits on that street's sidewalk at the corner (half the paved width + SIDEWALK_IN_M
 *     from the centreline, half the crossing street's width + CORNER_BACK_M back from the crossing), on the side
 *     the station point lies (east/south on a tie), and descends along that street towards the station point.
 *     Marked `"source": "approx"`. The real MTA entrance list (data.ny.gov i9wp-a4ja) needs a host Dhruv has not
 *     approved; the exact switch is in docs/handoffs/r3-to-i.md.
 *  4. Stairs: one straight flight (two runs + a landing, NYC risers 7" / treads 11" ≈ 32.5°) from the stair top
 *     (street, y 0) down PLATFORM.depthM along the descent heading.
 *  5. Platform: a side platform along the track. Its back strip lies under the stair foot (the classic IRT street
 *     stair that lands on the platform at the back wall), so the platform centre is the stair foot moved
 *     STAIR_INSET_M towards the track; the track runs PLATFORM.widthM / 2 + EDGE_TO_TRACK_M beyond the platform
 *     centre (its offset from the GTFS shape is logged; ≤ MAX_TRACK_OFFSET_M, like a local track of a 4-track
 *     line). Along the track the platform centre is the station point's projection, moved only if the stair foot
 *     would land closer than END_MARGIN_M to an end.
 *
 * ── Conventions (also written into platforms.json meta) ───────────────────────────────────────────────────
 *   heading h (radians) is a three.js rotation.y: direction(h) = (cos h, 0, −sin h) in scene x/z. A group with
 *   rotation.y = platform.heading has local +X along the track and local +Z from the track towards the platform's
 *   back wall, so a camera on the platform looking along local −Z faces the far (track) wall. entrance.heading is
 *   the descent direction (down the stairs) in the same convention.
 *   Sidecar fields (not in the frozen PlatformDef): entrance.source "approx" + entrance.corner (the two street
 *   names), track { x, y, z } (rail-top centre opposite the platform centre) + track.offsetM (from the GTFS shape),
 *   shapeId.
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs"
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
const CHECK = process.argv.includes("--check")

// Tuning (lane R3). Metres / degrees.
const WINDOW_S = [10 * 3600, 15 * 3600]
const MIN_TRIPS = 5
const TANGENT_M = 40
const CORNER_MAX_M = 200
const ALONG_MAX_DEG = 20, CROSS_MIN_DEG = 30
const SIDEWALK_IN_M = 2.0        // stair centre from the kerb line, into the sidewalk
const CORNER_BACK_M = 3.0        // stair top back from the crossing street's kerb line
const DEFAULT_WIDTH_FT = 34      // as streets.mjs (paved width when streetwidth is missing)
const RISER_M = 0.1778, TREAD_M = 0.2794, LANDING_M = 1.5
export const EDGE_TO_TRACK_M = 1.55   // platform edge → track centre (half an IRT car, 2.67 m, + the gap)
export const STAIR_INSET_M = 3.0      // platform centre → stair centreline, towards the back wall (0.4 m clear of it)
const MAX_TRACK_OFFSET_M = 9
const END_MARGIN_M = 20
const RAIL_TOP_BELOW_FLOOR_M = 1.05   // platform floor above the rail top
const FT_M = 0.3048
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
const trips = new Map(readGtfs(GTFS, "trips.txt", ["route_id", "trip_id", "service_id", "shape_id"])
  .filter(t => t.service_id === weekday[0]).map(t => [t.trip_id, t]))
const routeTrips = new Map() // stop → Map(route → n)
const shapeTrips = new Map() // stop → Map(shape → n)
for (const r of readGtfs(GTFS, "stop_times.txt", ["trip_id", "stop_id", "departure_time"])) {
  const p = parentOf.get(r.stop_id)
  if (!wanted.has(p)) continue
  const t = trips.get(r.trip_id)
  if (!t) continue
  const dep = gtfsSeconds(r.departure_time)
  if (dep < WINDOW_S[0] || dep >= WINDOW_S[1]) continue
  const bump = (m, k) => m.set(k, (m.get(k) ?? 0) + 1)
  if (!routeTrips.has(p)) { routeTrips.set(p, new Map()); shapeTrips.set(p, new Map()) }
  bump(routeTrips.get(p), t.route_id)
  if (t.shape_id) bump(shapeTrips.get(p), t.shape_id)
}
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

// ── Streets: corners (nodes where two differently named streets meet) ──────────────────────────────
const streets = JSON.parse(readFileSync(STREETS, "utf8"))
const need = ["stname_label", "rw_type", "streetwidth"]
for (const f of streets.features.slice(0, 50)) for (const k of need) if (!(k in f.properties)) throw new Error(`streets.geojson: field ${k} missing`)
const nodes = new Map() // key → { x, z, arms: [{ name, ux, uz, widthM }] }
const key = (lon, lat) => `${lon.toFixed(6)},${lat.toFixed(6)}`
for (const f of streets.features) {
  if (String(f.properties.rw_type) !== "1" || !f.geometry) continue
  const name = f.properties.stname_label
  const widthM = (+f.properties.streetwidth || DEFAULT_WIDTH_FT) * FT_M
  const lines = f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [f.geometry.coordinates]
  for (const line of lines) {
    if (line.length < 2) continue
    for (const [end, next] of [[0, 1], [line.length - 1, line.length - 2]]) {
      const [lon, lat] = line[end], [x, z] = project(lon, lat)
      // Arm direction: away from the node, measured over ≥ 10 m of the line when it has the vertices.
      let k = next, step = end === 0 ? 1 : -1, [nx, nz] = project(...line[k])
      while (Math.hypot(nx - x, nz - z) < 10 && k + step >= 0 && k + step < line.length) { k += step; [nx, nz] = project(...line[k]) }
      const L = Math.hypot(nx - x, nz - z)
      if (L < 1e-6) continue
      const kk = key(lon, lat)
      if (!nodes.has(kk)) nodes.set(kk, { x, z, arms: [] })
      nodes.get(kk).arms.push({ name, ux: (nx - x) / L, uz: (nz - z) / L, widthM })
    }
  }
}
const corners = [...nodes.values()].filter(n => new Set(n.arms.map(a => a.name)).size >= 2)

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

  // Nearest corner of a street running with the track and a crossing street.
  let pick = null
  for (const n of corners) {
    const d = Math.hypot(n.x - P.x, n.z - P.z)
    if (d > CORNER_MAX_M || (pick && d >= pick.d)) continue
    const isCross = (a, name) => a.name !== name && Math.abs(a.ux * tx + a.uz * tz) <= Math.cos(CROSS_MIN_DEG * DEG)
    const along = n.arms.filter(a => Math.abs(a.ux * tx + a.uz * tz) >= Math.cos(ALONG_MAX_DEG * DEG) && n.arms.some(c => isCross(c, a.name)))
    if (!along.length) continue
    // Descend along the street towards the station point (the arm pointing at it; on a tie, along +track).
    const toP = [P.x - n.x, P.z - n.z]
    const arm = [...along].sort((a, b) => (b.ux * toP[0] + b.uz * toP[1]) - (a.ux * toP[0] + a.uz * toP[1]) || (b.ux * tx + b.uz * tz) - (a.ux * tx + a.uz * tz))[0]
    // The crossing street: the most nearly perpendicular arm with another name.
    const cross = n.arms.filter(c => isCross(c, arm.name)).sort((a, b) => Math.abs(a.ux * tx + a.uz * tz) - Math.abs(b.ux * tx + b.uz * tz))[0]
    pick = { d, n, arm, cross }
  }
  if (!pick) throw new Error(`${id}: no street corner within ${CORNER_MAX_M} m of ${stop.stop_name}`)
  const { n, arm, cross } = pick
  const ux = arm.ux, uz = arm.uz
  // Sidewalk side: the side of the street the station point is on (east, then south, on a tie).
  let sx = uz, sz = -ux
  const lat = (P.x - n.x) * sx + (P.z - n.z) * sz
  if (Math.abs(lat) < 2 ? (Math.abs(sx) > 0.2 ? sx < 0 : sz < 0) : lat < 0) { sx = -sx; sz = -sz }
  const E = {
    x: n.x + sx * (arm.widthM / 2 + SIDEWALK_IN_M) + ux * (cross.widthM / 2 + CORNER_BACK_M),
    z: n.z + sz * (arm.widthM / 2 + SIDEWALK_IN_M) + uz * (cross.widthM / 2 + CORNER_BACK_M),
  }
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
    entrance: { x: r2(E.x), z: r2(E.z), heading: r4(entranceHeading), source: "approx", corner: [arm.name, cross.name] },
    stairs: { top: [r2(E.x), 0, r2(E.z)], bottom: [r2(B.x), -depthM, r2(B.z)], widthM: stairWidthM },
    platform: { x: r2(C.x), y: -depthM, z: r2(C.z), heading: r4(heading), lengthM, widthM },
    track: { x: r2(T.x), y: r2(-depthM - RAIL_TOP_BELOW_FLOOR_M), z: r2(T.z), offsetM: r2(trackOffset) },
    shapeId,
  })
  lines.push(
    `${id.padEnd(11)} ${stopId.padEnd(4)} ${stop.stop_name.padEnd(15)} routes ${routes.join(" ").padEnd(6)} shape ${shapeId.padEnd(11)}` +
    ` corner ${arm.name} & ${cross.name} (${pick.d.toFixed(0)} m from the stop)  stair foot local (${footAlong.toFixed(1)}, ${footLat.toFixed(1)})` +
    `  track offset ${trackOffset.toFixed(1)} m  stair/track skew ${skewDeg.toFixed(1)}°`,
  )
}

const meta = {
  generator: "scripts/data/platforms.mjs (lane R3)",
  gtfsFeedVersion: feedVersion,
  sources: {
    station: "MTA NYCT GTFS static (gtfs_subway.zip): stops.txt, trips.txt, stop_times.txt, shapes.txt; station choice from travel.json (T1)",
    entrance: "APPROXIMATE (decision 72): the GTFS station point snapped to the nearest street corner of NYC Street Centerline inkn-q76z (data-raw/streets.geojson). Real entrances: MTA i9wp-a4ja on data.ny.gov, not yet approved.",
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
