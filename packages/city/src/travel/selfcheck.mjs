#!/usr/bin/env node
// Self-checks for the trip's modules (lane T2's data + lane C4's layer split: schedule, pose, camera).
// No test runner is installed, so this is a plain Node script: Node ≥ 22.18 strips the TypeScript
// types itself; the hook below only adds the ".ts" extension the sources leave out. Offline: reads the
// committed public/data files. camera.ts needs three.js (from node_modules), nothing else.
//
//   node packages/city/src/travel/selfcheck.mjs          (from the repo root; exit 1 on any failure)
import { registerHooks } from "node:module"
import { readFileSync, existsSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import path from "node:path"

registerHooks({
  resolve(specifier, context, next) {
    if ((specifier.startsWith(".") || specifier.startsWith("/")) && context.parentURL?.endsWith(".ts") && !path.extname(specifier)) {
      const base = fileURLToPath(new URL(specifier, context.parentURL))
      for (const cand of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
        if (existsSync(cand)) return next(pathToFileURL(cand).href, context)
      }
    }
    return next(specifier, context)
  },
})

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, "../../../..")
const DATA = path.join(root, "apps/web/public/data")
const { RIDE, TRAVEL, LAYERS } = await import("../constants.ts")
const data = await import("./data.ts")
const sched = await import("./schedule.ts")
const geo = await import("./geometry.ts")
const pose = await import("./pose.ts")
const cam = await import("./camera.ts")

let failed = 0, passed = 0
const check = (ok, msg) => { if (ok) passed++; else { failed++; console.error(`FAIL ${msg}`) } }
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps

// ── data ────────────────────────────────────────────────────────────────────
const travel = JSON.parse(readFileSync(path.join(DATA, "travel.json"), "utf8"))
const subway = JSON.parse(readFileSync(path.join(DATA, "subway.json"), "utf8"))
const index = data.indexTravel(travel)
const ids = ["about", "projects", "experience", "interests", "life", "say-hi"]
check(index.pairs.size === 30, `30 section pairs (got ${index.pairs.size})`)
const lengths = travel.paths.map(p => p.lengthM)
check(index.range.minM === Math.min(...lengths) && index.range.maxM === Math.max(...lengths) && index.range.minM > 0, "range = shortest/longest pair")
for (const a of ids) for (const b of ids) {
  const p = data.getTravelPath(index, a, b)
  if (a === b) check(p === null, `${a}>${b} is no trip`)
  else check(p && p.from === a && p.to === b && p.legs.length > 0, `${a}>${b} has a path`)
}
check(data.getTravelPath(index, "about", "nowhere") === null, "unknown target → null")
check(data.getTravelPath(null, "about", "life") === null, "no data → null")
check(data.parseTarget("project:x")?.slug === "x" && data.parseTarget("project:") === null, "parseTarget")

// project:<slug>: the Union Sq trip + the project-line leg.
const projects = [
  { slug: "old", name: "Old", date: "2021-03" },
  { slug: "mid", name: "Mid", date: "2023-06" },
  { slug: "new", name: "New", date: "2025-01" },
  { slug: "undated", name: "Undated" },
]
const ctx = { subway, projects }
const pa = data.getTravelPath(index, "about", "project:mid", ctx)
const base = index.pairs.get("about>projects")
check(pa && pa.to === "projects" && pa.legs.length === base.legs.length + 1, "about → project:mid = about>projects + 1 leg")
if (pa) {
  const leg = pa.legs.at(-1)
  check(leg.routeId === data.PROJECT_LEG_ROUTE && leg.stationNames.at(-1) === "Mid", "project leg ends at the project")
  const end = base.legs.at(-1).points.at(-1), start = leg.points[0]
  check(Math.hypot(end[0] - start[0], end[1] - start[1]) < 200, "project leg starts at Union Sq (≤ 200 m from the trip's end)")
  check(near(pa.lengthM, Math.round((base.lengthM + leg.lengthM) * 10) / 10, 0.051), "project path lengthM = trip + leg")
  check(leg.stationM[0] === 0 && leg.stationM.at(-1) === leg.lengthM, "project leg stationM 0 … lengthM")
  check(data.getTravelPath(index, "about", "project:mid", ctx) === pa, "same project trip → same object (geometry cache)")
}
const pp = data.getTravelPath(index, "projects", "project:old", ctx)
check(pp && pp.legs.length === 1 && pp.legs[0].routeId === data.PROJECT_LEG_ROUTE, "projects → project:old = the project leg alone")
check(data.getTravelPath(index, "about", "project:nope", ctx) === null, "unknown slug → null")
check(data.getTravelPath(index, "about", "project:mid") === null, "project trip without subway/projects → null")

// ── schedule ────────────────────────────────────────────────────────────────
const all = [...index.pairs.values(), pa, pp].filter(Boolean)
let minRide = Infinity, maxRide = -Infinity, minPhone = Infinity, maxPhone = -Infinity
for (const p of all) {
  for (const phone of [false, true]) {
    const s = sched.tripSchedule(p, { phone, range: index.range, remember: false })
    const scale = phone ? TRAVEL.phoneScale : 1
    check(s.ride >= TRAVEL.rideMin * scale - 1e-9 && s.ride <= TRAVEL.rideMax * scale + 1e-9, `${p.from}>${p.to} ride in range`)
    check(s.separate === TRAVEL.separate && s.rejoin === TRAVEL.rejoin && near(s.total, s.separate + s.ride + s.rejoin, 1e-9), "separate + ride + rejoin = total")
    check(s.transfers === p.legs.length - 1, "transfers = legs − 1")
    check(near(s.ride, s.moving + s.transfers * s.pause, 1e-9) && s.pause <= RIDE.transferPause + 1e-12 && s.transfers * s.pause <= 0.25 * s.ride + 1e-9, "pauses carved out of the ride (≤ a quarter)")
    check(s.legs[0].t0 === 0 && near(s.legs.at(-1).t1, s.ride, 1e-9) && s.legs.at(-1).r1 === 1, "legs span the ride")
    for (let i = 1; i < s.legs.length; i++) {
      const pz = s.pauses[i - 1]
      check(near(pz.t0, s.legs[i - 1].t1) && near(pz.t1, s.legs[i].t0) && near(pz.t1 - pz.t0, s.pause), "pause between legs")
    }
    if (p.to !== "projects" || !p.legs.some(l => l.routeId === data.PROJECT_LEG_ROUTE)) {
      if (!phone) { minRide = Math.min(minRide, s.ride); maxRide = Math.max(maxRide, s.ride) }
      else { minPhone = Math.min(minPhone, s.ride); maxPhone = Math.max(maxPhone, s.ride) }
    }
    let prevM = -1, prevLeg = 0, mono = true
    for (let k = 0; k <= 400; k++) {
      const c = sched.rideCursor(s, k / 400, p)
      const g = c.leg * 1e7 + (c.kind === "transfer" ? 5e6 : 0) + c.legM
      if (g < prevM - 1e-6 || c.leg < prevLeg) mono = false
      prevM = g; prevLeg = c.leg
    }
    check(mono, `${p.from}>${p.to} cursor monotone`)
    const c0 = sched.rideCursor(s, 0, p), c1 = sched.rideCursor(s, 1, p)
    check(c0.leg === 0 && c0.legM === 0 && c1.leg === p.legs.length - 1 && near(c1.legM, p.legs.at(-1).lengthM, 1e-6), "cursor 0 → start, 1 → end")
    for (const pz of s.pauses) check(sched.rideCursor(s, (pz.r0 + pz.r1) / 2, p).kind === "transfer", "mid-pause is a transfer")
  }
}
check(near(minRide, TRAVEL.rideMin) && near(maxRide, TRAVEL.rideMax), `section rides span rideMin…rideMax (got ${minRide.toFixed(3)}…${maxRide.toFixed(3)})`)
check(near(minPhone, TRAVEL.rideMin * TRAVEL.phoneScale) && near(maxPhone, TRAVEL.rideMax * TRAVEL.phoneScale), "phone rides × phoneScale")
check(near(sched.legProfile(0), 0) && near(sched.legProfile(1), 1) && near(sched.legProfile(0.5), 0.5) && sched.legSpeed(0) === 0 && sched.legSpeed(1) === 0, "leg profile starts and ends at rest")
const remembered = sched.tripSchedule(base, { phone: true, range: index.range })
check(sched.scheduleFor(base) === remembered, "scheduleFor returns the timeline's schedule")
const ns = sched.nextStop(remembered, base, 0)
check(ns && ns.name === base.legs[0].stationNames[1], "next stop at departure = the second stop")

// ── geometry, pose, camera (raw track: the ribbon snap needs the bundled ribbons, checked in the browser) ──
const H = TRAVEL.liftFrac * LAYERS.gapDefault
const DEG = Math.PI / 180
const keys = ["fx", "fy", "fz", "ax", "ay", "zoom", "pitch", "yaw"]
const same = (a, b, eps = 0) => keys.every(k => Math.abs(a[k] - b[k]) <= eps)
const view = { width: 1440, height: 900, left: 0, top: 0, vw: 1440, vh: 900, phone: false, fitZoom: 0.16 }
const map = { fx: 100, fy: 0, fz: 200, ax: 230, ay: 0, zoom: 0.16, pitch: -34 * DEG, yaw: -32 * DEG }
const P = (separate, ride, rejoin) => ({ separate, ride, rejoin })
for (const p of all) {
  const g = geo.rideGeometry(p, null)
  check(g.n > 2 && g.legs.length === p.legs.length && g.legs.every((w, i) => w.s1 >= w.s0 && (i === 0 || w.s0 >= g.legs[i - 1].s1)), `${p.from}>${p.to} geometry legs ordered`)
  check(Array.from(g.heading).every(Number.isFinite), "heading finite")
  const s = sched.tripSchedule(p, { phone: false, range: index.range, remember: false })
  const f = pose.tripFrame(), out = pose.camParams()

  // Pose 0/0/0 = inactive: CameraRig applies the map view untouched.
  pose.evalTrip(p, g, s, P(0, 0, 0), H, null, false, f)
  check(!f.active && f.lift === 0 && f.network === 0 && f.lines === 0 && f.route === 0 && f.light.alpha === 0, "pose 0/0/0 is inactive (map view, layers at rest, lines hidden)")
  // Separated: the lift, the network at TRAVEL.networkOpacity, the lines; the camera on the side view at the origin.
  pose.evalTrip(p, g, s, P(1, 0, 0), H, null, false, f)
  cam.tripCamera(g, f, map, map, view, out)
  check(f.active && near(f.lift, H) && near(f.network, TRAVEL.networkOpacity) && f.lines === 1 && f.head === 0 && f.light.alpha === 1, "separate 1: lifted, network at 45%, lines on, light on the platform")
  const c = cam.tripCurves(g)
  check(same(out, f.cam) && near(out.pitch, TRAVEL.sideCam.pitchDeg * DEG) && near(out.yaw, c.yaw) && near(out.zoom, TRAVEL.sideCam.zoomFactor * view.fitZoom), "separate 1 = the side view (pitch, yaw, zoom)")
  check(Math.hypot(out.fx - g.x[0], out.fz - g.z[0]) < 1e-6 && out.fy === 0, "the side view starts at the boarding platform")
  const yawOff = Math.abs(pose.angleDelta(c.yaw, pose.yawForHeading(Math.atan2(g.z[g.n - 1] - g.z[0], g.x[g.n - 1] - g.x[0]))))
  check(Math.hypot(g.x[g.n - 1] - g.x[0], g.z[g.n - 1] - g.z[0]) < 1 || near(yawOff, TRAVEL.sideCam.yawOffsetDeg * DEG, 1e-9), "side yaw = yawOffsetDeg off the trip's direction")
  // Separate 0 → the from camera exactly; continuity through the separate.
  pose.evalTrip(p, g, s, P(1e-9, 0, 0), H, null, false, f)
  cam.tripCamera(g, f, map, map, view, out)
  check(same(out, map, 1e-3), "separate → 0 = the map view")
  let prev = null, smooth = true
  for (let k = 0; k <= 50; k++) {
    pose.evalTrip(p, g, s, P(k / 50, 0, 0), H, null, false, f)
    const o = cam.tripCamera(g, f, map, map, view, pose.camParams())
    if (prev && (Math.abs(Math.log(o.zoom / prev.zoom)) > 0.1 || Math.abs(o.pitch - prev.pitch) > 0.05)) smooth = false
    prev = o
  }
  check(smooth, "separate is continuous")
  // Ride: the head runs monotone from 0 to the polyline's end; the route shows.
  let head = -1, mono = true
  for (let k = 0; k <= 100; k++) {
    pose.evalTrip(p, g, s, P(1, k / 100, 0), H, null, false, f)
    if (f.head < head - 1e-6) mono = false
    head = f.head
  }
  check(mono && near(head, g.length, 1e-6) && f.route === 1, "ride: the route draws to the end, head monotone")
  // Rejoin: the swoop from the side view at the destination to the close view, one continuous curve.
  pose.evalTrip(p, g, s, P(1, 1, 0), H, null, false, f)
  const side = cam.tripCamera(g, f, map, map, view, pose.camParams())
  pose.evalTrip(p, g, s, P(1, 1, 1e-9), H, null, false, f)
  const sw0 = cam.tripCamera(g, f, map, map, view, pose.camParams())
  check(same(side, sw0, 1e-3), "rejoin starts where the ride ended")
  prev = null; smooth = true
  let lastPitch = 0
  for (let k = 0; k <= 100; k++) {
    pose.evalTrip(p, g, s, P(1, 1, k / 100), H, null, false, f)
    const o = cam.tripCamera(g, f, map, map, view, pose.camParams())
    if (prev && (Math.abs(Math.log(o.zoom / prev.zoom)) > 0.06 || Math.abs(pose.angleDelta(o.yaw, prev.yaw)) > 0.08 || Math.abs(o.pitch - prev.pitch) > 0.03)) smooth = false
    prev = o; lastPitch = o.pitch
  }
  check(smooth, `${p.from}>${p.to} swoop is one smooth curve (no steps)`)
  pose.evalTrip(p, g, s, P(1, 1, 1), H, null, false, f)
  cam.tripCamera(g, f, map, map, view, out)
  check(f.arrived && f.lift === 0 && f.network === 0 && f.lines === 0 && f.route === 0, "rejoin 1: rejoined, lines out")
  check(near(out.fx, g.x[g.n - 1]) && near(out.fz, g.z[g.n - 1]) && out.fy === 0 && near(out.yaw, map.yaw) && near(out.pitch, TRAVEL.closeCam.pitchDeg * DEG) && near(out.zoom, TRAVEL.closeCam.zoomFactor * view.fitZoom), "rejoin 1 = the close view over the destination, map yaw")
  check(near(out.ax, 0) && near(out.ay, 0) && near(lastPitch, out.pitch), "close view: the station at the viewport centre")
  // Back home with no split (an interrupted trip after the rejoin): separate 1 → 0 at rejoin 1.
  pose.evalTrip(p, g, s, P(1e-9, 1, 1), H, null, false, f)
  cam.tripCamera(g, f, map, map, view, out)
  check(f.lift === 0 && same(out, map, 1e-3), "rejoined, separate → 0 = the map, no lift")
  // Interrupt: a parked state blends out from where it was (lift kept at separate 0).
  const from = { lift: H, network: TRAVEL.networkOpacity, lines: 1 }
  pose.evalTrip(p, g, s, P(0, 0, 0), H, from, true, f)
  check(f.active && near(f.lift, H) && near(f.network, TRAVEL.networkOpacity) && f.lines === 1, "parked: the new trip starts from the old lift / network / lines")
}

console.log(`travel selfcheck: ${passed} passed, ${failed} failed`)
console.log(`  shortest/longest pair ${index.range.minM} / ${index.range.maxM} m → ride ${TRAVEL.rideMin}–${TRAVEL.rideMax} s desktop, ${(TRAVEL.rideMin * TRAVEL.phoneScale).toFixed(2)}–${(TRAVEL.rideMax * TRAVEL.phoneScale).toFixed(2)} s phone (separate ${TRAVEL.separate} s + rejoin ${TRAVEL.rejoin} s)`)
for (const id of ["about>experience", "interests>life", "life>say-hi"]) {
  const p = index.pairs.get(id)
  const d = sched.tripSchedule(p, { phone: false, range: index.range, remember: false }), m = sched.tripSchedule(p, { phone: true, range: index.range, remember: false })
  console.log(`  ${id.padEnd(18)} ${p.legs.map(l => l.routeId).join(" > ").padEnd(14)} ${String(Math.round(p.lengthM)).padStart(5)} m  ride ${d.ride.toFixed(2)} / ${m.ride.toFixed(2)} s · trip ${d.total.toFixed(2)} s desktop / ${m.total.toFixed(2)} s phone`)
}
process.exit(failed ? 1 : 0)
