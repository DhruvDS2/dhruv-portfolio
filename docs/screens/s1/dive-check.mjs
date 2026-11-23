#!/usr/bin/env node
// Self-checks for the station dive's pure module (lane S1, packages/city/src/travel/dive.ts).
// Plain Node (≥ 22.18 strips the TypeScript types; the hook adds the ".ts" extension the sources
// leave out), offline: reads the committed public/data files.
//
//   node docs/screens/s1/dive-check.mjs          (exit 1 on any failure)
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
const root = path.resolve(here, "../../..")
const SRC = path.join(root, "packages/city/src")
const DATA = path.join(root, "apps/web/public/data")
const { RIDE, TRANSITION, ZONES, CAMERA } = await import(pathToFileURL(path.join(SRC, "constants.ts")).href)
const D = await import(pathToFileURL(path.join(SRC, "travel/dive.ts")).href)
const P = await import(pathToFileURL(path.join(SRC, "travel/pose.ts")).href)
const data = await import(pathToFileURL(path.join(SRC, "travel/data.ts")).href)
const THREE = await import("three")

let failed = 0, passed = 0
const check = (ok, msg) => { if (ok) passed++; else { failed++; console.error(`FAIL ${msg}`) } }
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps
const sameParams = (a, b, eps = 0) => ["fx", "fy", "fz", "ax", "ay", "zoom", "pitch", "yaw"].every(k => (eps ? near(a[k], b[k], eps) : a[k] === b[k]))
const DEG = Math.PI / 180

const subway = JSON.parse(readFileSync(path.join(DATA, "subway.json"), "utf8"))
const travel = data.indexTravel(JSON.parse(readFileSync(path.join(DATA, "travel.json"), "utf8")))
const IDS = ZONES.map(z => z.id)

// Deterministic "random" camera params.
let seed = 11
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const randomParams = () => ({
  fx: (rnd() - 0.5) * 8000, fy: rnd() * 600, fz: (rnd() - 0.5) * 12000, ax: (rnd() - 0.5) * 400, ay: (rnd() - 0.5) * 300,
  zoom: 0.05 + rnd() * 2, pitch: (-10 - rnd() * 60) * DEG, yaw: (rnd() - 0.5) * 2 * Math.PI,
})
const VIEWS = {
  desktop: { width: 1440, height: 900, rectWidth: 1411.2 - 489.6, phone: false, left: 0, top: 0, vw: 1440, vh: 900 },
  phone: { width: 390, height: 844, rectWidth: 390, phone: true, left: 0, top: 0, vw: 390, vh: 844 },
}
const newState = () => D.createDiveState({ subway: { current: subway }, travel: { current: travel }, projects: { current: null } })
const idleRide = P.rideFrame()
const arrivedRide = (cam) => ({ ...P.rideFrame(), active: true, descend: 1, ride: 1, cam: { ...cam }, l2: RIDE.l2Opacity })

// ── 1. projection = three's Vector3.project with CameraRig's camera ────────
{
  const DIST = 3000
  for (let i = 0; i < 40; i++) {
    const p = randomParams(), W = 300 + Math.round(rnd() * 1500), H = 300 + Math.round(rnd() * 900)
    const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, -60000, 60000)
    cam.zoom = p.zoom; cam.updateProjectionMatrix()
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.pitch, p.yaw, 0, "YXZ"))
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), dir = new THREE.Vector3(0, 0, 1).applyQuaternion(q)
    cam.quaternion.copy(q)
    const look = new THREE.Vector3(p.fx, p.fy, p.fz).addScaledVector(right, -p.ax / p.zoom).addScaledVector(up, p.ay / p.zoom)
    cam.position.copy(look).addScaledVector(dir, DIST)
    cam.updateMatrixWorld(true)
    const b = D.basisOf(p.pitch, p.yaw, { rx: 0, ry: 0, rz: 0, ux: 0, uy: 0, uz: 0 })
    check(near(b.rx, right.x, 1e-12) && near(b.ry, right.y, 1e-12) && near(b.rz, right.z, 1e-12), "basis right = three's")
    check(near(b.ux, up.x, 1e-12) && near(b.uy, up.y, 1e-12) && near(b.uz, up.z, 1e-12), "basis up = three's")
    const w = new THREE.Vector3(p.fx + (rnd() - 0.5) * 3000, rnd() * 800, p.fz + (rnd() - 0.5) * 3000)
    const n = w.clone().project(cam)
    const sx = (n.x + 1) / 2 * W, sy = (1 - n.y) / 2 * H
    const o = D.projectPoint(p, W, H, w.x, w.y, w.z, { x: 0, y: 0 })
    check(near(o.x, sx, 1e-6) && near(o.y, sy, 1e-6), `projectPoint = Vector3.project (${o.x.toFixed(3)},${o.y.toFixed(3)} vs ${sx.toFixed(3)},${sy.toFixed(3)})`)
    // The focus lands on the anchor.
    const f = D.projectPoint(p, W, H, p.fx, p.fy, p.fz, { x: 0, y: 0 })
    check(near(f.x, W / 2 + p.ax, 1e-9) && near(f.y, H / 2 + p.ay, 1e-9), "focus → anchor")
  }
}

// ── 2. pose 0/0 = the base camera, bit for bit ──────────────────────────────
for (const [name, v] of Object.entries(VIEWS)) {
  const s = newState()
  for (let i = 0; i < 30; i++) {
    const base = randomParams()
    D.setDivePose(s, IDS[i % IDS.length], { dive: 0, band: 0 })
    const out = P.camParams()
    const got = D.stepDive(s, base, idleRide, v, out)
    check(got === base && sameParams(got, base), `${name}: pose 0/0 returns the base untouched`)
    check(!s.frame.active && s.frame.l2 === 1, `${name}: pose 0/0 leaves L2 alone`)
    check(s.latch === null, `${name}: pose 0/0 holds no latch`)
  }
}

// ── 3. dive 1 depends only on the station (latched), not on the live base ───
for (const [name, v] of Object.entries(VIEWS)) {
  for (const id of IDS) {
    const s = newState()
    const base0 = randomParams()
    D.setDivePose(s, id, { dive: 0.3, band: 0 })
    D.stepDive(s, base0, idleRide, v, P.camParams()) // latch from base0
    D.setDivePose(s, id, { dive: 1, band: 0 })
    const a = { ...D.stepDive(s, base0, idleRide, v, P.camParams()) }
    const b = { ...D.stepDive(s, randomParams(), idleRide, v, P.camParams()) } // the base moved (e.g. T4 reset the ride)
    check(sameParams(a, b), `${name} ${id}: dive 1 is independent of the base`)
    const st = D.stationFor(s, id)
    check(st && st.fixed && a.fx === st.x && a.fz === st.z && a.fy === 0, `${name} ${id}: dive 1 is on the station, on L1`)
    check(near(a.pitch, TRANSITION.divePitch * DEG, 1e-12), `${name} ${id}: dive pitch = TRANSITION.divePitch`)
    check(near(a.zoom, D.diveZoomFor(v), 1e-12), `${name} ${id}: dive zoom = diveZoom × ride zoom`)
    check(near(a.yaw, base0.yaw, 1e-12), `${name} ${id}: the dive keeps the yaw it started with`)
    check(near(s.frame.l2, RIDE.l2Opacity, 1e-12), `${name} ${id}: dive 1 → L2 at RIDE.l2Opacity`)
    // band 0: the station at the viewport centre; band 1: at the band's centre.
    const c = D.projectPoint(a, v.width, v.height, st.x, 0, st.z, { x: 0, y: 0 })
    check(near(c.x, v.vw / 2, 1e-6) && near(c.y, v.vh / 2, 1e-6), `${name} ${id}: band 0 → station at the viewport centre`)
    const band = D.defaultBandRect(v.vw, v.vh)
    D.frameBand(s, id, band)
    D.setDivePose(s, id, { dive: 1, band: 1 })
    const f = { ...D.stepDive(s, base0, idleRide, v, P.camParams()) }
    const cb = D.projectPoint(f, v.width, v.height, st.x, 0, st.z, { x: 0, y: 0 })
    check(near(cb.x, band.x + band.width / 2, 1e-6) && near(cb.y, band.y + band.height / 2, 1e-6), `${name} ${id}: band 1 → station at the band centre`)
    check(near(band.height, Math.round(v.vh * (v.phone ? TRANSITION.bandVhPhone : TRANSITION.bandVh) / 100), 0), `${name}: default band = bandVh`)
  }
}

// ── 4. continuity: the blend never jumps, undive = the same setter backwards ─
for (const [name, v] of Object.entries(VIEWS)) {
  const s = newState()
  const base = randomParams()
  const N = 400
  let prev = null, worst = 0, total = 0
  const run = (from, to) => {
    for (let i = 0; i <= N; i++) {
      const d = from + (to - from) * (i / N)
      D.setDivePose(s, "experience", { dive: d, band: 0 })
      const c = { ...D.stepDive(s, base, idleRide, v, P.camParams()) }
      // Screen position of the station: moves at most a few px per 1/400 of the dive.
      const st = D.stationFor(s, "experience")
      const sp = D.projectPoint(c, v.width, v.height, st.x, 0, st.z, { x: 0, y: 0 })
      if (prev) {
        const step = Math.hypot(sp.x - prev.x, sp.y - prev.y) + Math.abs(Math.log(c.zoom / prev.zoom)) * 100
        worst = Math.max(worst, step); total += step
      }
      prev = { ...sp, zoom: c.zoom }
      if (i === N && to === 0) check(sameParams(c, base), `${name}: undive to 0 ends exactly on the base`)
    }
  }
  D.setDivePose(s, "experience", { dive: 0, band: 0 })
  run(0, 1)
  run(1, 0)
  // No jumps: no step is more than a few times the average step (eased input → up to ~2.5× the mean).
  check(worst < 4 * (total / (2 * N)) + 0.5, `${name}: dive is continuous (worst step ${worst.toFixed(2)}, mean ${(total / (2 * N)).toFixed(2)} px)`)
}

// ── 5. after a ride: the arrival point is the station; T4 may reset the ride ─
for (const [name, v] of Object.entries(VIEWS)) {
  const s = newState()
  const rideCam = { fx: -1985.3, fy: 0, fz: 5690.1, ax: 120, ay: 80, zoom: v.rectWidth / (v.phone ? P.RIDE_VIEW.spanMPhone : P.RIDE_VIEW.spanM), pitch: RIDE.ridePitch * DEG, yaw: 2.9 }
  const ride = arrivedRide(rideCam)
  D.setDivePose(s, "experience", { dive: 0, band: 0 })
  check(D.stepDive(s, rideCam, ride, v, P.camParams()) === rideCam, `${name}: arrived, dive 0 → the ride camera`)
  D.setDivePose(s, "experience", { dive: 0.001, band: 0 })
  D.stepDive(s, rideCam, ride, v, P.camParams())
  check(s.latch?.fromRide && s.latch.x === rideCam.fx && s.latch.z === rideCam.fz, `${name}: the dive goes into the ride's arrival point`)
  D.setDivePose(s, "experience", { dive: 1, band: 0 })
  const a = { ...D.stepDive(s, rideCam, ride, v, P.camParams()) }
  check(near(a.zoom / rideCam.zoom, TRANSITION.diveZoom, 1e-9), `${name}: a 3× dolly from the ride's arrival`)
  check(near(a.yaw, rideCam.yaw, 1e-12), `${name}: keeps the ride's heading`)
  const mapCam = randomParams()
  const b = { ...D.stepDive(s, mapCam, idleRide, v, P.camParams()) } // T4 reset the ride (0/0)
  check(sameParams(a, b), `${name}: resetting the ride while dived moves nothing`)
  check(near(s.frame.l2, RIDE.l2Opacity, 1e-12), `${name}: L2 stays at RIDE.l2Opacity after the reset`)
  // Undive now returns to the map.
  D.setDivePose(s, "experience", { dive: 0, band: 0 })
  check(D.stepDive(s, mapCam, idleRide, v, P.camParams()) === mapCam, `${name}: undive after the reset ends on the map`)
}

// ── 6. page → page: a new ride starting while dived descends from the dived pose ─
{
  const v = VIEWS.desktop
  const s = newState()
  const map = randomParams()
  D.setDivePose(s, "about", { dive: 1, band: 0 })
  const dived = { ...D.stepDive(s, map, idleRide, v, P.camParams()) }
  // The new ride's first frame: active, descend ε.
  const rideCam = { fx: -168, fy: 0, fz: 301, ax: 100, ay: 60, zoom: 0.35, pitch: RIDE.ridePitch * DEG, yaw: 3 }
  const f = { ...P.rideFrame(), active: true, descend: 0.01, ride: 0, cam: rideCam, l2: 0.98, gap: 550 }
  const c1 = { ...D.stepDive(s, P.blendRideCamera(map, f, P.camParams()), f, v, P.camParams()) }
  check(sameParams(c1, dived, 1e-9), "page → page: the trigger frame shows the dived pose (no jump)")
  check(s.park && s.dive === 0 && s.latch === null, "page → page: the dive is parked")
  const c2 = D.stepDive(s, P.blendRideCamera(s.park, f, P.camParams()), f, v, P.camParams())
  check(Math.abs(Math.log(c2.zoom / dived.zoom)) < 0.02 && Math.hypot(c2.fx - dived.fx, c2.fz - dived.fz) < 20, "page → page: the descend starts from the park")
  check(s.frame.active && near(s.frame.l2, RIDE.l2Opacity, 1e-12), "page → page: L2 stays down while parked")
  D.stepDive(s, map, idleRide, v, P.camParams())
  check(s.park === null, "the park clears once the ride is reset")
}

// ── 7. getLabelRect = the MAP pose, even while dived ────────────────────────
{
  const v = VIEWS.desktop, gap = 550
  const s = newState()
  const map = { fx: -900, fy: 270, fz: 3200, ax: 290, ay: 0, zoom: 0.14, pitch: CAMERA.pitchDeg * DEG, yaw: CAMERA.yawDeg * DEG }
  D.publishCamera(s, map, map, v.width, v.height, gap, true)
  const before = D.labelRect(s, "experience")
  D.setDivePose(s, "experience", { dive: 1, band: 1 })
  const applied = D.stepDive(s, map, idleRide, v, P.camParams())
  D.publishCamera(s, map, applied, v.width, v.height, gap, true)
  const during = D.labelRect(s, "experience")
  check(before && during && JSON.stringify(before) === JSON.stringify(during), "getLabelRect while dived = the map-pose rect")
  check(before.width > 10 && before.width < 200 && before.height > 5 && before.height < 120, `slab rect is slab-sized (${before.width.toFixed(1)} × ${before.height.toFixed(1)} px)`)
  // It is Lane E's label slab (zones/labelAnchor.ts): the rect the scene draws at the ZONES anchor,
  // projected at street level (e-to-i.md #2; replaced the old 300 × 20 × 150 m box on Nov 22).
  const LA = await import(pathToFileURL(path.join(SRC, "zones/labelAnchor.ts")).href)
  const a = LA.zoneLabelAnchor("experience", gap)
  const c = D.projectPoint(map, v.width, v.height, a[0], a[1], a[2], { x: 0, y: 0 })
  const want = LA.zoneLabelRect("experience", c.x, c.y, v.width < 768)
  check(want && JSON.stringify(want) === JSON.stringify(before), "slab rect = zoneLabelRect at the projected street-level ZONES anchor")
  const fresh = newState()
  check(D.labelRect(fresh, "about") === null, "getLabelRect before the first fitted frame → null")
}

// ── 8. render region: scissor box, scroll, visibility ───────────────────────
{
  const s = newState()
  const canvas = { left: 0, top: 0, width: 1440, height: 900 }
  check(D.regionBox(s, canvas, 0, 2, D.regionBoxOf()) === null, "no region → full canvas")
  D.setRenderRegion(s, { x: 0, y: 0, width: 1440, height: 342 })
  check(D.regionMode(s, 1440, 900, 0) === "on", "band at the top → on")
  const b = D.regionBox(s, canvas, 0, 2, D.regionBoxOf())
  check(b.x === 0 && b.y === 900 - 342 && b.w === 1440 && b.h === 342 && b.bx === 0 && b.by === (900 - 342) * 2 && b.bw === 2880 && b.bh === 684 && b.visible,
    "scissor = the band, bottom-left origin, × pixel ratio")
  const sc = D.regionBox(s, canvas, 200, 2, D.regionBoxOf())
  check(sc.y === 900 - 342 + 200 && sc.h === 342 && sc.visible, "scrolled 200 px: the band moved up, same size")
  check(D.regionMode(s, 1440, 900, 341) === "on" && D.regionMode(s, 1440, 900, 342) === "hidden", "pauses once the band has scrolled away")
  check(!D.regionBox(s, canvas, 400, 2, D.regionBoxOf()).visible, "off-screen band → nothing to draw")
  // A resize after setRenderRegion scales the box with the canvas.
  s.width = 1440; s.height = 900
  D.setRenderRegion(s, { x: 0, y: 0, width: 1440, height: 342 })
  const r = D.regionBox(s, { left: 0, top: 0, width: 1000, height: 600 }, 0, 1, D.regionBoxOf())
  check(near(r.w, 1000, 1e-9) && near(r.h, 342 * 600 / 900, 1e-9), "region follows a resize")
  D.setRenderRegion(s, null)
  check(D.regionMode(s, 1440, 900, 0) === "off" && s.region === null, "null → full canvas")
}

// ── 9. stations: the real GTFS stops; project targets; fallback ─────────────
{
  const s = newState()
  for (const st of travel.data.stations) {
    const got = D.stationFor(s, st.id)
    check(got.fixed && near(got.x, st.x, 0.05) && near(got.z, st.z, 0.05), `${st.id}: the dive station = travel.json's ${st.name}`)
  }
  const empty = D.createDiveState()
  const fb = D.stationFor(empty, "about")
  check(fb && !fb.fixed, "no data yet → the ZONES anchor, re-resolved later")
  const projects = [{ slug: "a-proj", name: "A", date: "2024-01" }, { slug: "b-proj", name: "B", date: "2025-06" }]
  const sp = D.createDiveState({ subway: { current: subway }, travel: { current: travel }, projects: { current: projects } })
  D.setDiveStation(sp, "project:b-proj")
  const ps = D.stationFor(sp, "projects")
  const path_ = data.getTravelPath(travel, "about", "project:b-proj", { subway, projects })
  const end = path_?.legs.at(-1).points.at(-1)
  check(ps && end && near(ps.x, end[0], 1e-9) && near(ps.z, end[1], 1e-9), "setDiveStation(project:<slug>) → the project's station (where its ride ends)")
  check(D.stationFor(sp, "about").x === D.stationFor(s, "about").x, "a project target only applies to the projects section")
}

// ── 10. deepLinkDive: end state, band, region ───────────────────────────────
{
  const calls = []
  const api = {
    setDivePose: (id, p) => calls.push(["pose", id, p.dive, p.band]),
    frameBand: (id, r) => { calls.push(["band", id, r.height]); return Promise.resolve() },
    setRenderRegion: (r) => calls.push(["region", r && r.height]),
    getStationRect: () => null, setDiveStation: (t) => calls.push(["station", t]),
  }
  globalThis.window = { innerWidth: 1440, innerHeight: 900, scrollY: 0 }
  const id = D.deepLinkDive(api, "project:faxtract")
  check(id === "projects", "deepLinkDive(project:<slug>) → the projects section")
  check(JSON.stringify(calls) === JSON.stringify([["station", "project:faxtract"], ["band", "projects", 342], ["pose", "projects", 1, 1], ["region", 342]]),
    `deepLinkDive calls: ${JSON.stringify(calls)}`)
  delete globalThis.window
}

console.log(`dive-check: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
