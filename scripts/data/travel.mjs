#!/usr/bin/env node
/**
 * travel.mjs: the subway ride's precomputed trips (docs/RIDE-RUN.md, lane T1).
 * RIDE-RUN names it scripts/travel.mjs; it lives next to the other data scripts.
 *
 * Input:  data-raw/gtfs/  MTA NYCT gtfs_subway.zip, extracted (the feed that produced subway.json).
 *                         feed_info.txt feed_version is printed on every run.
 *         apps/web/public/data/subway.json  route colours exactly as SubwayLines draws them
 *         apps/web/public/data/boroughs.json  outlines for the QA drawing only
 *         packages/city/src/constants.ts  RIDE (transferPenaltyStops, simplifyM) + RIDE_STATIONS
 * Output: apps/web/public/data/travel.json  TravelData (packages/city/src/types.ts)
 *         docs/screens/t1/paths.svg, docs/screens/t1/summary.txt
 *
 * GTFS files and fields used (headers checked against data-raw/gtfs on 2026-11-22; readGtfs
 * throws if a field is missing):
 *   feed_info.txt  feed_version
 *   calendar.txt   service_id, monday … sunday   the service_id that runs Mon–Fri only ("Weekday")
 *   trips.txt      route_id, trip_id, service_id, direction_id, shape_id
 *   stop_times.txt trip_id, stop_id, departure_time, stop_sequence
 *   stops.txt      stop_id, stop_name, stop_lat, stop_lon, location_type (1 = parent), parent_station
 *   transfers.txt  from_stop_id, to_stop_id   (all transfer_type 2; min_transfer_time unused)
 *   shapes.txt     shape_id, shape_pt_sequence, shape_pt_lat, shape_pt_lon
 * Not used: routes.txt route_color (subway.json is the drawn truth; same values), calendar_dates.txt
 * (holiday swaps only, no service of its own).
 *
 * Method
 *  1. Service: regular weekday daytime. Trips on the Mon–Fri service_id whose first departure is
 *     10:00–14:59 (between the rush hours, so rush-only expresses and short turns drop out).
 *     A stopping pattern = (route_id, direction_id, parent-stop sequence); kept if ≥ 5 such trips
 *     (one an hour or better). Ride edges join consecutive stops of kept patterns, per route.
 *  2. Dijkstra over (parent stop, route, boarded) states. A ride edge costs 1 stop; a transfer costs
 *     RIDE.transferPenaltyStops: a route change inside one parent station, or a walk between two
 *     different parent stations listed in transfers.txt. A trip boards at one of the origin's
 *     RIDE_STATIONS stopIds and must arrive there BY TRAIN at one of the destination's (no walk at
 *     either end). Equal costs break on fewer transfers, then fewer metres; neither outweighs a stop.
 *  3. Geometry: each leg follows the shape_id most used by its pattern. Every stop of the pattern
 *     is placed on that shape (nearest point on the polyline, in order along it; geo.mjs), the
 *     shape is cut at the stops, each stop-to-stop piece simplified to RIDE.simplifyM in scene
 *     metres (stops stay vertices), projected with projection.mjs as build-subway does, rounded to
 *     0.1 m. stationM and lengthM are haversine metres along the unsimplified, unprojected cut shape.
 *  4. B→A is computed on its own, not reversed from A→B: service is directional (separate N/S track
 *     shapes, one-way patterns), so each direction rides its own real track. summary.txt lists which
 *     pairs come out as mirrors.
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs"
import { gzipSync } from "zlib"
import path from "path"
import { pathToFileURL } from "url"
import { readGtfs, gtfsSeconds } from "./travel/gtfs.mjs"
import { haversine, geoPoint, pathLength, locateStops, sliceShape, dpSimplify } from "./travel/geo.mjs"
import { renderPathsSvg } from "./travel/svg.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
const GTFS = path.join(ROOT, "data-raw/gtfs")
const DATA = path.join(ROOT, "apps/web/public/data")
const SCREENS = path.join(ROOT, "docs/screens/t1")

const WINDOW_S = [10 * 3600, 15 * 3600]   // first departure in [10:00, 15:00)
const MIN_TRIPS = 5                       // per pattern inside the window
const TIE_PER_TRANSFER = 0.1              // Dijkstra tie-break: fewer transfers first (≤ 5 × 0.1 < 1 stop)
const TIE_PER_M = 1e-6                    // then fewer metres (< 0.03 for any trip here)
const MAX_END_OFFSET_M = 30               // leg endpoint ↔ station check
const round1 = v => Math.round(v * 10) / 10

const failures = []
const fail = msg => failures.push(msg)

// ── Frozen constants (constants.ts). Node ≥ 22.18 strips TS types natively; older Node falls
// back to evaluating the two object literals from the source text.
async function loadRideConstants() {
  const file = path.join(ROOT, "packages/city/src/constants.ts")
  try {
    const m = await import(pathToFileURL(file).href)
    return { RIDE: m.RIDE, RIDE_STATIONS: m.RIDE_STATIONS }
  } catch {
    const src = readFileSync(file, "utf8")
    const grab = name => {
      const m = src.match(new RegExp(`export const ${name} = (\\{[\\s\\S]*?\\n\\}) as const`))
      if (!m) throw new Error(`constants.ts: cannot find ${name}`)
      return Function(`"use strict"; return (${m[1]})`)()
    }
    return { RIDE: grab("RIDE"), RIDE_STATIONS: grab("RIDE_STATIONS") }
  }
}
const { RIDE, RIDE_STATIONS } = await loadRideConstants()
const SECTIONS = Object.keys(RIDE_STATIONS)
const PENALTY = RIDE.transferPenaltyStops

// ── Load GTFS ────────────────────────────────────────────────────────────────
const feedVersion = readGtfs(GTFS, "feed_info.txt", ["feed_version"])[0].feed_version
const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
const calendar = readGtfs(GTFS, "calendar.txt", ["service_id", ...DAYS])
const weekdayIds = calendar.filter(c => DAYS.every((d, i) => c[d] === (i < 5 ? "1" : "0"))).map(c => c.service_id)
if (weekdayIds.length !== 1) throw new Error(`calendar.txt: expected one Mon–Fri service_id, found [${weekdayIds}]`)
const SERVICE = weekdayIds[0]

const stopsCsv = readGtfs(GTFS, "stops.txt", ["stop_id", "stop_name", "stop_lat", "stop_lon", "location_type", "parent_station"])
const stations = new Map() // parent stop_id → { id, name, lat, lon, x, z }
for (const s of stopsCsv) if (s.location_type === "1") stations.set(s.stop_id, { id: s.stop_id, name: s.stop_name, ...geoPoint(+s.stop_lat, +s.stop_lon) })
const parentOf = new Map(stopsCsv.map(s => [s.stop_id, s.location_type === "1" ? s.stop_id : s.parent_station]))

const trips = readGtfs(GTFS, "trips.txt", ["route_id", "trip_id", "service_id", "direction_id", "shape_id"])
const tripById = new Map(trips.filter(t => t.service_id === SERVICE).map(t => [t.trip_id, t]))
const tripStops = new Map()
for (const r of readGtfs(GTFS, "stop_times.txt", ["trip_id", "stop_id", "departure_time", "stop_sequence"])) {
  if (!tripById.has(r.trip_id)) continue
  const p = parentOf.get(r.stop_id)
  if (!p || !stations.has(p)) throw new Error(`stop_times.txt: stop ${r.stop_id} has no parent station`)
  if (!tripStops.has(r.trip_id)) tripStops.set(r.trip_id, [])
  tripStops.get(r.trip_id).push({ seq: +r.stop_sequence, stop: p, dep: r.departure_time })
}

// ── 1. Stopping patterns (weekday midday) ─────────────────────────────────────
const patternMap = new Map()
let windowTrips = 0
for (const [tripId, rows] of tripStops) {
  rows.sort((a, b) => a.seq - b.seq)
  const dep = gtfsSeconds(rows[0].dep)
  if (dep < WINDOW_S[0] || dep >= WINDOW_S[1]) continue
  windowTrips++
  const t = tripById.get(tripId), stops = rows.map(r => r.stop)
  const key = `${t.route_id}|${t.direction_id}|${stops.join(" ")}`
  if (!patternMap.has(key)) patternMap.set(key, { routeId: t.route_id, dir: t.direction_id, stops, n: 0, shapeCount: new Map() })
  const p = patternMap.get(key)
  p.n++; p.shapeCount.set(t.shape_id, (p.shapeCount.get(t.shape_id) ?? 0) + 1)
}
const allPatterns = [...patternMap.values()]
const patterns = allPatterns.filter(p => p.n >= MIN_TRIPS)
for (const p of patterns) p.shapeId = [...p.shapeCount].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0]
const dropped = allPatterns.filter(p => p.n < MIN_TRIPS)
const patternsByRoute = new Map()
for (const p of patterns) { if (!patternsByRoute.has(p.routeId)) patternsByRoute.set(p.routeId, []); patternsByRoute.get(p.routeId).push(p) }

// Shapes: only the ones the kept patterns use.
const needShapes = new Set(patterns.map(p => p.shapeId))
const shapeRows = new Map()
for (const r of readGtfs(GTFS, "shapes.txt", ["shape_id", "shape_pt_sequence", "shape_pt_lat", "shape_pt_lon"])) {
  if (!needShapes.has(r.shape_id)) continue
  if (!shapeRows.has(r.shape_id)) shapeRows.set(r.shape_id, [])
  shapeRows.get(r.shape_id).push({ seq: +r.shape_pt_sequence, lat: +r.shape_pt_lat, lon: +r.shape_pt_lon })
}
const shapes = new Map()
for (const id of needShapes) {
  const rows = shapeRows.get(id)
  if (!rows) throw new Error(`shapes.txt: shape ${id} missing`)
  shapes.set(id, rows.sort((a, b) => a.seq - b.seq).map(r => geoPoint(r.lat, r.lon)))
}
const located = new Map() // pattern → stop positions on its shape
const locate = p => {
  if (!located.has(p)) located.set(p, locateStops(shapes.get(p.shapeId), p.stops.map(s => stations.get(s))))
  return located.get(p)
}

// ── Graph ────────────────────────────────────────────────────────────────────
const stationM = (a, b) => haversine(stations.get(a).lat, stations.get(a).lon, stations.get(b).lat, stations.get(b).lon)
const ride = new Map()      // "stop|route" → Map(next stop → metres)
const departing = new Map() // stop → Set(route) with a ride edge leaving it
for (const p of patterns) for (let i = 0; i + 1 < p.stops.length; i++) {
  const a = p.stops[i], b = p.stops[i + 1], k = `${a}|${p.routeId}`
  if (a === b) continue
  if (!ride.has(k)) ride.set(k, new Map())
  ride.get(k).set(b, stationM(a, b))
  if (!departing.has(a)) departing.set(a, new Set())
  departing.get(a).add(p.routeId)
}
const transfersCsv = readGtfs(GTFS, "transfers.txt", ["from_stop_id", "to_stop_id"])
const walks = new Map() // stop → Map(other parent stop → metres)
for (const t of transfersCsv) {
  const a = t.from_stop_id, b = t.to_stop_id
  if (a === b) continue
  if (!stations.has(a) || !stations.has(b)) throw new Error(`transfers.txt: ${a}→${b} is not between parent stops`)
  if (!walks.has(a)) walks.set(a, new Map())
  walks.get(a).set(b, stationM(a, b))
}

class Heap {
  constructor() { this.a = []; this.n = 0 }
  get size() { return this.a.length }
  push(c, k) {
    const a = this.a, e = [c, this.n++, k]
    a.push(e)
    let i = a.length - 1
    while (i > 0) { const p = (i - 1) >> 1; if (this.lt(a[p], e)) break; a[i] = a[p]; i = p }
    a[i] = e
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop()
    if (a.length) {
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i, me = last
        if (l < a.length && this.lt(a[l], me)) { m = l; me = a[l] }
        if (r < a.length && this.lt(a[r], me)) { m = r; me = a[r] }
        if (m === i) break
        a[i] = a[m]; i = m
      }
      a[i] = last
    }
    return top
  }
  lt(x, y) { return x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]) }
}

/** Shortest trip between two stop sets. Returns { legs: [{ routeId, stops }], transfers: [...] }. */
function shortestTrip(fromIds, toIds, penalty) {
  const best = new Map(), prev = new Map(), heap = new Heap(), goal = new Set(toIds)
  const relax = (k, c, from) => { if (c < (best.get(k) ?? Infinity)) { best.set(k, c); prev.set(k, from); heap.push(c, k) } }
  for (const o of fromIds) for (const r of departing.get(o) ?? []) relax(`${o}|${r}|0`, 0, null)
  while (heap.size) {
    const [c, , k] = heap.pop()
    if (c > best.get(k)) continue
    const [s, r, b] = k.split("|")
    if (b === "1" && goal.has(s)) return unwind(k, prev)
    for (const [t, m] of ride.get(`${s}|${r}`) ?? []) relax(`${t}|${r}|1`, c + 1 + TIE_PER_M * m, { k, type: "ride" })
    if (b !== "1") continue // transfers only after a ride: no walking off at the start
    for (const r2 of departing.get(s) ?? []) if (r2 !== r) relax(`${s}|${r2}|0`, c + penalty + TIE_PER_TRANSFER, { k, type: "change" })
    for (const [t, m] of walks.get(s) ?? []) for (const r2 of departing.get(t) ?? []) relax(`${t}|${r2}|0`, c + penalty + TIE_PER_TRANSFER + TIE_PER_M * m, { k, type: "walk" })
  }
  return null
}
function unwind(k, prev) {
  const steps = []
  for (let cur = k; cur; cur = prev.get(cur)?.k) steps.push({ k: cur, type: prev.get(cur)?.type ?? "start" })
  steps.reverse()
  const legs = [], transfers = []
  for (const { k, type } of steps) {
    const [s, r] = k.split("|")
    if (type === "start") legs.push({ routeId: r, stops: [s] })
    else if (type === "ride") legs.at(-1).stops.push(s)
    else {
      transfers.push({ type, from: legs.at(-1).stops.at(-1), to: s })
      legs.push({ routeId: r, stops: [s] })
    }
  }
  return { legs, transfers }
}

// ── 2–3. Leg geometry ─────────────────────────────────────────────────────────
// Cover the leg's stop sequence with the fewest kept patterns of its route (longest match,
// then most trips). Almost always one pattern; the route's patterns share track where they meet.
function coverLeg(routeId, seq) {
  const pieces = []
  for (let i = 0; i < seq.length - 1;) {
    let pick = null
    for (const p of patternsByRoute.get(routeId) ?? []) for (let a = 0; a < p.stops.length; a++) {
      if (p.stops[a] !== seq[i]) continue
      let k = 0
      while (i + k + 1 < seq.length && a + k + 1 < p.stops.length && p.stops[a + k + 1] === seq[i + k + 1]) k++
      if (k > 0 && (!pick || k > pick.k || (k === pick.k && p.n > pick.p.n))) pick = { p, a, k }
    }
    if (!pick) throw new Error(`no ${routeId} pattern covers ${seq[i]}→${seq[i + 1]}`)
    pieces.push(pick); i += pick.k
  }
  return pieces
}

let maxStopOffset = { d: 0 }
function buildLeg(leg, colors) {
  const color = colors.get(leg.routeId)
  if (!color) fail(`route ${leg.routeId} has no colour in subway.json`)
  const geo = [], stationMs = [0], names = [stations.get(leg.stops[0]).name], offsets = []
  let total = 0
  for (const { p, a, k } of coverLeg(leg.routeId, leg.stops)) {
    const loc = locate(p), shape = shapes.get(p.shapeId)
    for (let q = a; q <= a + k; q++) {
      offsets.push(loc[q].d)
      if (loc[q].d > maxStopOffset.d) maxStopOffset = { d: loc[q].d, stop: p.stops[q], routeId: p.routeId, shapeId: p.shapeId }
    }
    for (let q = a; q < a + k; q++) {
      const seg = sliceShape(shape, loc[q], loc[q + 1])
      total += pathLength(seg)
      const simp = dpSimplify(seg, RIDE.simplifyM)
      geo.push(...(geo.length ? simp.slice(1) : simp))
      stationMs.push(total)
      names.push(stations.get(p.stops[q + 1]).name)
    }
  }
  const points = []
  for (const g of geo) {
    const pt = [round1(g.x), round1(g.z)], last = points.at(-1)
    if (!last || last[0] !== pt[0] || last[1] !== pt[1]) points.push(pt)
  }
  const lengthM = round1(total)
  return {
    out: { routeId: leg.routeId, color: color ?? "#808183", stationNames: names, stationM: stationMs.map(round1), points, lengthM },
    planarM: geo.reduce((m, g, i) => i ? m + Math.hypot(g.x - geo[i - 1].x, g.z - geo[i - 1].z) : 0, 0),
    offsets,
  }
}

// ── 3. All 30 ordered section pairs ──────────────────────────────────────────
const subway = JSON.parse(readFileSync(path.join(DATA, "subway.json"), "utf8"))
const colors = new Map(subway.routes.map(r => [r.id, r.color]))
for (const id of SECTIONS) for (const s of RIDE_STATIONS[id].stopIds) {
  if (!stations.has(s)) fail(`RIDE_STATIONS.${id}: ${s} is not a parent stop in stops.txt`)
  else if (stations.get(s).name !== RIDE_STATIONS[id].name) fail(`RIDE_STATIONS.${id}: ${s} is "${stations.get(s).name}", not "${RIDE_STATIONS[id].name}"`)
}
const transferSet = new Set(transfersCsv.map(t => `${t.from_stop_id}|${t.to_stop_id}`))

const trips30 = [], paths = []
let maxPlanarRatio = 0
for (const from of SECTIONS) for (const to of SECTIONS) {
  if (from === to) continue
  const trip = shortestTrip(RIDE_STATIONS[from].stopIds, RIDE_STATIONS[to].stopIds, PENALTY)
  if (!trip) { fail(`${from}→${to}: no path`); continue }
  const built = trip.legs.map(l => buildLeg(l, colors))
  for (const b of built) maxPlanarRatio = Math.max(maxPlanarRatio, Math.abs(b.planarM / b.out.lengthM - 1))
  const legs = built.map(b => b.out)
  const p = { from, to, legs, lengthM: round1(legs.reduce((m, l) => m + l.lengthM, 0)) }
  paths.push(p); trips30.push({ ...trip, from, to, built })
}

// Section stations: the stop most of the section's 10 trips board or alight at (ties: RIDE_STATIONS order).
const stationsOut = SECTIONS.map(id => {
  const use = new Map(RIDE_STATIONS[id].stopIds.map(s => [s, 0]))
  for (const t of trips30) {
    if (t.from === id) use.set(t.legs[0].stops[0], use.get(t.legs[0].stops[0]) + 1)
    if (t.to === id) use.set(t.legs.at(-1).stops.at(-1), use.get(t.legs.at(-1).stops.at(-1)) + 1)
  }
  const stopId = [...use].sort((a, b) => b[1] - a[1])[0][0], st = stations.get(stopId)
  return { id, stopId, name: st.name, x: round1(st.x), z: round1(st.z), _use: use }
})

// ── 4. Checks ────────────────────────────────────────────────────────────────
if (paths.length !== SECTIONS.length * (SECTIONS.length - 1)) fail(`expected 30 paths, got ${paths.length}`)
for (const t of trips30) {
  const tag = `${t.from}→${t.to}`, p = paths.find(q => q.from === t.from && q.to === t.to)
  if (!p.legs.length) fail(`${tag}: no legs`)
  if (!RIDE_STATIONS[t.from].stopIds.includes(t.legs[0].stops[0])) fail(`${tag}: boards outside ${t.from}'s stops`)
  if (!RIDE_STATIONS[t.to].stopIds.includes(t.legs.at(-1).stops.at(-1))) fail(`${tag}: alights outside ${t.to}'s stops`)
  t.legs.forEach((leg, i) => {
    const out = p.legs[i], lt = `${tag} leg ${i + 1} (${leg.routeId})`
    if (out.points.length < 2 || out.stationNames.length < 2) fail(`${lt}: empty`)
    if (out.stationNames.length !== out.stationM.length) fail(`${lt}: stationNames/stationM length mismatch`)
    if (out.stationM[0] !== 0) fail(`${lt}: stationM starts at ${out.stationM[0]}`)
    for (let k = 1; k < out.stationM.length; k++) if (!(out.stationM[k] > out.stationM[k - 1])) fail(`${lt}: stationM not increasing at ${k}`)
    if (out.stationM.at(-1) !== out.lengthM) fail(`${lt}: stationM ends at ${out.stationM.at(-1)}, lengthM ${out.lengthM}`)
    for (const [end, stop] of [[out.points[0], leg.stops[0]], [out.points.at(-1), leg.stops.at(-1)]]) {
      const st = stations.get(stop), d = Math.hypot(end[0] - st.x, end[1] - st.z)
      if (d > MAX_END_OFFSET_M) fail(`${lt}: endpoint ${d.toFixed(1)} m from ${st.name} (${stop})`)
    }
  })
  t.transfers.forEach(tr => {
    const real = tr.type === "change" ? tr.from === tr.to : transferSet.has(`${tr.from}|${tr.to}`)
    if (!real) fail(`${tag}: transfer ${tr.from}→${tr.to} is not in transfers.txt`)
  })
  if (Math.abs(p.lengthM - p.legs.reduce((m, l) => m + l.lengthM, 0)) > 0.1 + 1e-9) fail(`${tag}: lengthM ≠ sum of legs`)
}
// Interests (79 St, 1) ↔ Life (77 St, 6): a real transfer, and a train that crosses town.
for (const [a, b] of [["interests", "life"], ["life", "interests"]]) {
  const t = trips30.find(q => q.from === a && q.to === b), p = paths.find(q => q.from === a && q.to === b)
  if (!t) continue
  if (t.transfers.length < 1) fail(`${a}→${b}: no transfer`)
  const sa = stationsOut.find(s => s.id === a), sb = stationsOut.find(s => s.id === b)
  const dir = Math.sign(sb.x - sa.x)
  const crosses = p.legs.some(l => dir * (l.points.at(-1)[0] - l.points[0][0]) > 1000)
  if (!crosses) fail(`${a}→${b}: no leg crosses town (≥ 1 km east–west)`)
}

// ── Summary ──────────────────────────────────────────────────────────────────
const nameOf = s => stations.get(s).name
const rows = trips30.map(t => {
  const p = paths.find(q => q.from === t.from && q.to === t.to)
  const via = t.transfers.map(tr => tr.type === "change" ? `${nameOf(tr.from)} (${tr.from})` : `${nameOf(tr.from)} (${tr.from}) walk ${nameOf(tr.to)} (${tr.to})`)
  return {
    from: t.from, to: t.to, routes: t.legs.map(l => l.routeId).join(" > "), transfers: t.transfers.length,
    stops: t.legs.reduce((m, l) => m + l.stops.length - 1, 0), lengthM: p.lengthM, via: via.join("; ") || "-",
    board: t.legs[0].stops[0], alight: t.legs.at(-1).stops.at(-1),
  }
})
const pad = (s, n) => String(s).padEnd(n), lpad = (s, n) => String(s).padStart(n)
const table = [
  `${pad("pair", 24)} ${pad("routes", 18)} ${lpad("transfers", 9)} ${lpad("stops", 5)} ${lpad("lengthM", 8)}  board→alight  transfer at`,
  ...rows.map(r => `${pad(`${r.from} → ${r.to}`, 24)} ${pad(r.routes, 18)} ${lpad(r.transfers, 9)} ${lpad(r.stops, 5)} ${lpad(r.lengthM.toFixed(1), 8)}  ${pad(`${r.board}→${r.alight}`, 12)}  ${r.via}`),
]
// Mirrors: is B→A the reverse of A→B?
const mirrors = []
for (let i = 0; i < SECTIONS.length; i++) for (let j = i + 1; j < SECTIONS.length; j++) {
  const ab = trips30.find(t => t.from === SECTIONS[i] && t.to === SECTIONS[j]), ba = trips30.find(t => t.from === SECTIONS[j] && t.to === SECTIONS[i])
  const stopsOf = t => t.legs.flatMap(l => l.stops), routesOf = t => t.legs.map(l => l.routeId)
  const sameStops = stopsOf(ab).join() === stopsOf(ba).reverse().join(), sameRoutes = routesOf(ab).join() === routesOf(ba).reverse().join()
  mirrors.push(`${pad(`${SECTIONS[i]} ↔ ${SECTIONS[j]}`, 24)} ${sameStops && sameRoutes ? "mirror" : sameStops ? "same stops, different route ids" : "differs"}  (${routesOf(ab).join(">")} | ${routesOf(ba).join(">")})`)
}
// Sensitivity of the frozen transfer penalty (route sequences only; travel.json always uses RIDE's value).
const sensitivity = [1, 3, 4].map(pen => {
  const changed = []
  for (const r of rows) {
    const alt = shortestTrip(RIDE_STATIONS[r.from].stopIds, RIDE_STATIONS[r.to].stopIds, pen)
    const seq = alt.legs.map(l => l.routeId).join(" > ")
    if (seq !== r.routes) changed.push(`${r.from}→${r.to}: ${seq}`)
  }
  return `penalty ${pen}: ${changed.length} of 30 change${changed.length ? `\n    ${changed.join("\n    ")}` : ""}`
})

const json = JSON.stringify({ stations: stationsOut.map(({ _use, ...s }) => s), paths })
const gz = gzipSync(json, { level: 9 }).length
const sorted = [...rows].sort((a, b) => a.lengthM - b.lengthM)
const il = rows.filter(r => (r.from === "interests" && r.to === "life") || (r.from === "life" && r.to === "interests"))
const offsetsAll = trips30.flatMap(t => t.built.flatMap(b => b.offsets))
const summary = [
  `travel.json: ${paths.length} paths, ${paths.reduce((m, p) => m + p.legs.length, 0)} legs, ${paths.reduce((m, p) => m + p.legs.reduce((n, l) => n + l.points.length, 0), 0)} points; ${json.length} bytes raw, ${gz} bytes gzip`,
  `feed ${feedVersion}; service_id "${SERVICE}" (calendar.txt Mon–Fri), first departure 10:00–14:59: ${windowTrips} trips, ${patterns.length} patterns kept (≥ ${MIN_TRIPS} trips), ${dropped.length} dropped (${dropped.reduce((m, p) => m + p.n, 0)} trips: ${dropped.map(p => `${p.routeId}×${p.n}`).join(" ")})`,
  `graph: ${[...ride.values()].reduce((m, e) => m + e.size, 0)} ride edges, ${[...walks.values()].reduce((m, e) => m + e.size, 0)} walk transfers; transfer penalty ${PENALTY} stops, simplify ${RIDE.simplifyM} m`,
  `stations: ${stationsOut.map(s => `${s.id}=${s.stopId} (${[...s._use].map(([k, v]) => `${k}:${v}`).join(" ")})`).join("; ")}`,
  `stop-to-shape offset on ride legs: median ${offsetsAll.sort((a, b) => a - b)[offsetsAll.length >> 1].toFixed(1)} m, max ${offsetsAll.at(-1).toFixed(1)} m; worst on any used pattern ${maxStopOffset.d.toFixed(1)} m (${maxStopOffset.stop ? `${nameOf(maxStopOffset.stop)} ${maxStopOffset.stop}, ${maxStopOffset.routeId} ${maxStopOffset.shapeId}` : "-"})`,
  `planar length of points vs lengthM (haversine): max ${(maxPlanarRatio * 100).toFixed(2)} % (normalise by stationM/lengthM)`,
  `shortest: ${sorted[0].from} → ${sorted[0].to} ${sorted[0].lengthM.toFixed(1)} m (${sorted[0].routes}); longest: ${sorted.at(-1).from} → ${sorted.at(-1).to} ${sorted.at(-1).lengthM.toFixed(1)} m (${sorted.at(-1).routes})`,
  ...il.map(r => `${r.from} → ${r.to}: ${r.routes}, ${r.transfers} transfer(s) at ${r.via}`),
  "",
  ...table,
  "",
  "B→A vs A→B (each direction computed on its own directed graph):",
  ...mirrors,
  "",
  "Transfer-penalty sensitivity (not used for travel.json):",
  ...sensitivity,
  "",
  failures.length ? `CHECKS FAILED (${failures.length}):\n  ${failures.join("\n  ")}` : "checks: all passed (30 pairs non-empty; leg ends ≤ 30 m from their stops; stationM increasing, ends at lengthM; every transfer real; interests ↔ life crosses town)",
].join("\n") + "\n"

console.log(summary)
if (failures.length) process.exit(1)

writeFileSync(path.join(DATA, "travel.json"), json)
mkdirSync(SCREENS, { recursive: true })
writeFileSync(path.join(SCREENS, "summary.txt"), summary)
const boroughs = JSON.parse(readFileSync(path.join(DATA, "boroughs.json"), "utf8"))
writeFileSync(path.join(SCREENS, "paths.svg"), renderPathsSvg({
  boroughs, stations: stationsOut, paths, order: SECTIONS, rows,
  title: `travel.json: 30 section-to-section trips (T1, ${feedVersion})`,
}))
console.log(`Wrote ${path.relative(ROOT, path.join(DATA, "travel.json"))}, docs/screens/t1/paths.svg, docs/screens/t1/summary.txt`)
