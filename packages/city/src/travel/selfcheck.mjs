#!/usr/bin/env node
// Self-checks for the ride's pure modules (lane T2). No test runner is installed, so this is a plain
// Node script: Node ≥ 22.18 strips the TypeScript types itself; the hook below only adds the ".ts"
// extension the sources leave out. Offline: reads the committed public/data files.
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
const { RIDE } = await import("../constants.ts")
const data = await import("./data.ts")
const sched = await import("./schedule.ts")
const geo = await import("./geometry.ts")
const pose = await import("./pose.ts")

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
    const s = sched.rideSchedule(p, { phone, range: index.range, remember: false })
    const scale = phone ? RIDE.mobileScale : 1
    check(s.moving >= RIDE.rideMin * scale - 1e-9 && s.moving <= RIDE.rideMax * scale + 1e-9, `${p.from}>${p.to} moving in range`)
    check(s.transfers === p.legs.length - 1, "transfers = legs − 1")
    check(near(s.ride, s.moving + s.transfers * RIDE.transferPause, 1e-9) && near(s.total, s.ride + RIDE.descend, 1e-9), "ride = moving + pauses; total = + descend")
    check(s.legs[0].t0 === 0 && near(s.legs.at(-1).t1, s.ride, 1e-9) && s.legs.at(-1).r1 === 1, "legs span the ride")
    for (let i = 1; i < s.legs.length; i++) {
      const pz = s.pauses[i - 1]
      check(near(pz.t0, s.legs[i - 1].t1) && near(pz.t1, s.legs[i].t0) && near(pz.t1 - pz.t0, RIDE.transferPause), "pause between legs")
    }
    if (p.to !== "projects" || !p.legs.some(l => l.routeId === data.PROJECT_LEG_ROUTE)) {
      if (!phone) { minRide = Math.min(minRide, s.moving); maxRide = Math.max(maxRide, s.moving) }
      else { minPhone = Math.min(minPhone, s.moving); maxPhone = Math.max(maxPhone, s.moving) }
    }
    // cursor: monotone, ends right, pauses are transfers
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
check(near(minRide, RIDE.rideMin) && near(maxRide, RIDE.rideMax), `section rides span rideMin…rideMax (got ${minRide.toFixed(3)}…${maxRide.toFixed(3)})`)
check(near(minPhone, RIDE.rideMin * RIDE.mobileScale) && near(maxPhone, RIDE.rideMax * RIDE.mobileScale), "phone rides × mobileScale")
check(near(sched.legProfile(0), 0) && near(sched.legProfile(1), 1) && near(sched.legProfile(0.5), 0.5) && sched.legSpeed(0) === 0 && sched.legSpeed(1) === 0, "leg profile starts and ends at rest")
const remembered = sched.rideSchedule(base, { phone: true, range: index.range })
check(sched.scheduleFor(base) === remembered, "scheduleFor returns the timeline's schedule")
const ns = sched.nextStop(remembered, base, 0)
check(ns && ns.name === base.legs[0].stationNames[1], "next stop at departure = the second stop")

// ── geometry + pose (raw track: the ribbon snap needs three.js and is checked in the browser) ──
const view = { width: 1440, height: 900, rect: { x0: 480, x1: 1440, y0: 0, y1: 900 }, phone: false, gap: 550 }
for (const p of all) {
  const g = geo.rideGeometry(p, null)
  check(g.n > 2 && g.legs.length === p.legs.length && g.legs.every((w, i) => w.s1 >= w.s0 && (i === 0 || w.s0 >= g.legs[i - 1].s1)), `${p.from}>${p.to} geometry legs ordered`)
  check(Array.from(g.heading).every(Number.isFinite), "heading finite")
  let maxTurn = 0
  for (let i = 1; i < g.n; i++) { const ds = g.s[i] - g.s[i - 1]; if (ds > 1) maxTurn = Math.max(maxTurn, Math.abs(g.heading[i] - g.heading[i - 1]) / ds) }
  check(maxTurn < (Math.PI / geo.HEADING_HALF_M) * 1.5, `smoothed heading turns gently (${(maxTurn * 1000).toFixed(2)} rad/km)`)
  const s = sched.rideSchedule(p, { phone: false, range: index.range, remember: false })
  const map = { fx: 100, fy: 275, fz: 200, ax: 60, ay: 0, zoom: 0.12, pitch: -34 * Math.PI / 180, yaw: -32 * Math.PI / 180 }
  const f = pose.rideFrame(), out = pose.camParams()
  pose.evalRide(p, g, s, 0, 0, view, f)
  pose.blendRideCamera(map, f, out)
  check(!f.active && f.l2 === 1 && f.others === 1 && Object.keys(map).every(k => out[k] === map[k]), "pose 0/0 = the map view exactly")
  pose.evalRide(p, g, s, 1, 0, view, f)
  pose.blendRideCamera(map, f, out)
  check(f.active && near(f.l2, RIDE.l2Opacity) && near(f.others, RIDE.otherLines) && Object.keys(out).every(k => out[k] === f.cam[k]), "descend 1 = the ride camera, L2 and lines at their RIDE values")
  check(near(f.cam.fx, g.x[0]) && near(f.cam.fz, g.z[0]) && f.cam.fy === 0 && near(f.cam.pitch, RIDE.ridePitch * Math.PI / 180), "the ride starts on the boarding platform at L1, ridePitch")
  const a = pose.camParams()
  pose.evalRide(p, g, s, 0.999, 0, view, f); pose.blendRideCamera(map, f, a)
  check(Math.abs(a.fx - out.fx) < 2 && Math.abs(a.fz - out.fz) < 2 && Math.abs(a.fy) < 2 && Math.abs(Math.log(a.zoom / out.zoom)) < 0.01, "descend → ride is continuous")
  pose.evalRide(p, g, s, 1, 1, view, f)
  check(near(f.cam.fx, g.x[g.n - 1], 1e-6) && near(f.cam.fz, g.z[g.n - 1], 1e-6), "ride 1 = the arrival platform")
}

console.log(`travel selfcheck: ${passed} passed, ${failed} failed`)
console.log(`  shortest/longest pair ${index.range.minM} / ${index.range.maxM} m → ride ${RIDE.rideMin}–${RIDE.rideMax} s desktop, ${(RIDE.rideMin * RIDE.mobileScale).toFixed(2)}–${(RIDE.rideMax * RIDE.mobileScale).toFixed(2)} s phone (+ ${RIDE.transferPause} s per transfer, + ${RIDE.descend} s descend)`)
for (const id of ["about>experience", "interests>life", "life>say-hi"]) {
  const p = index.pairs.get(id)
  const d = sched.rideSchedule(p, { phone: false, range: index.range, remember: false }), m = sched.rideSchedule(p, { phone: true, range: index.range, remember: false })
  console.log(`  ${id.padEnd(18)} ${p.legs.map(l => l.routeId).join(" > ").padEnd(14)} ${String(Math.round(p.lengthM)).padStart(5)} m  total ${d.total.toFixed(2)} s desktop / ${m.total.toFixed(2)} s phone`)
}
process.exit(failed ? 1 : 0)
