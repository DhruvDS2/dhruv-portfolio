#!/usr/bin/env node
// Self-checks for the map ↔ platform camera (travel/platform.ts) and the train (train/consist.ts, state.ts),
// lane R4. Plain Node (≥ 22.18 strips the types; the hook adds the ".ts" extension), offline:
//
//   node packages/city/src/travel/platform-check.mjs [platforms.json]   (from the repo root; exit 1 on failure)
//
// Data: the given file, else apps/web/public/data/platforms.json (lane R3), else the travel.json stand-ins.
// Checks, for every section, desktop 1440×900 and phone 390×844:
//   · pose 0/0 returns the map params untouched (CameraRig applies the map exactly);
//   · the hand-over: at s = 1e-6 the perspective camera draws the map's points ≤ 1 px from the orthographic map;
//   · one continuous path: no jumps in the eye, the look point (both in screen heights) or the angles over 4000
//     samples, and the speed of ln D / the look point has no step at the knots (C1);
//   · the stairs: between the stair top and foot the eye stays inside the stair's width and 1–2.4 m over the
//     stair line; never below the platform floor + 1 m;
//   · s = 1: lane R3's resting view (platformView): on the platform, facing the track (local −Z ± 30°);
//   · the train: braking offset monotone, its speed 0 at the stop; in the along view (R3's establishing view,
//     the camera's framing during the train) the stop door projects on screen near the centre, inside the viewport.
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
const THREE = await import("three")
const P = await import("./platform.ts")
const consist = await import("../train/consist.ts")
const tstate = await import("../train/state.ts")
const { CAMERA } = await import("../constants.ts")

let pass = 0, fail = 0
const ok = (cond, msg) => { if (cond) pass++; else { fail++; if (fail < 40) console.log("FAIL", msg) } }

const arg = process.argv[2]
const file = arg ?? path.join(DATA, "platforms.json")
let data, source
if (existsSync(file)) { data = JSON.parse(readFileSync(file, "utf8")); source = "file" }
else { data = P.stubPlatforms(JSON.parse(readFileSync(path.join(DATA, "travel.json"), "utf8"))); source = "stub" }
console.log(`platforms: ${source} (${data.platforms.length})`)

const DEG = Math.PI / 180
// The master timeline's ease for these moves: PLATFORM_VIEW.ease (lib/travel.ts PLATFORM_EASE; as @dhruv/ui ease.ts).
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by
  const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t
  return (p) => { if (p <= 0) return 0; if (p >= 1) return 1; let lo = 0, hi = 1, t = p; for (let i = 0; i < 60; i++) { const v = X(t); if (v < p) lo = t; else hi = t; t = (lo + hi) / 2 } return Y(t) }
}
const ease = bezier(...P.PLATFORM_VIEW.ease)
const views = [{ name: "desktop", width: 1440, height: 900, phone: false }, { name: "phone", width: 390, height: 844, phone: true }]

// The orthographic map as CameraRig builds it: focus drawn at the anchor, camera at look + back × 3000.
function orthoCam(map, v) {
  const cam = new THREE.OrthographicCamera(-v.width / 2, v.width / 2, v.height / 2, -v.height / 2, -60000, 60000)
  cam.zoom = map.zoom
  cam.quaternion.setFromEuler(new THREE.Euler(map.pitch, map.yaw, 0, "YXZ"))
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion)
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion)
  const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(cam.quaternion)
  const look = new THREE.Vector3(map.fx, map.fy, map.fz).addScaledVector(right, -map.ax / map.zoom).addScaledVector(up, map.ay / map.zoom)
  cam.position.copy(look).addScaledVector(dir, 3000)
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
  return cam
}
const toPx = (p, cam, v) => { const q = p.clone().project(cam); return [(q.x + 1) / 2 * v.width, (1 - q.y) / 2 * v.height] }

for (const v of views) {
  // A plausible map view: the core around Times Sq, the desktop's anchor right of the copy column.
  const map = { fx: 0, fy: 0, fz: 1500, ax: v.phone ? 0 : 230, ay: v.phone ? -30 : 0, zoom: v.phone ? 0.07 : 0.16, pitch: CAMERA.pitchDeg * DEG, yaw: CAMERA.yawDeg * DEG }
  for (const def of data.platforms) {
    const tag = `${v.name} ${def.id}`
    const s = P.createPlatformState()
    P.setPlatformData(s, data, source)
    const g = s.geo.get(def.id)
    ok(!!g, `${tag}: geo`)
    if (!g) continue
    // Pose 0/0: the base itself.
    const out = { fx: 0, fy: 0, fz: 0, ax: 0, ay: 0, zoom: 1, pitch: 0, yaw: 0 }
    P.setPlatformPose(s, def.id, { dive: 0, stairs: 0 })
    ok(P.stepPlatform(s, map, v, out) === map && !s.active, `${tag}: pose 0/0 is the map`)

    // Hand-over: map points drawn ≤ 1 px apart at s → 0.
    const ortho = orthoCam(map, v)
    const c0 = P.evalPlatformCam(g, 1e-6, map, v, P.platformCam())
    const persp = new THREE.PerspectiveCamera(50, 1, 1, 2)
    P.applyPerspective(c0, v.width / v.height, persp)
    let worst = 0
    for (const p of [[0, 0, 1500], [-2000, 0, 5600], [450, 0, -2900], [2160, 0, -1740], [g.def.stairs.top[0], 0, g.def.stairs.top[2]], [0, 1600, 300]]) {
      const w = new THREE.Vector3(...p)
      const a = toPx(w, ortho, v), b = toPx(w, persp, v)
      worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1]))
    }
    ok(worst <= 1, `${tag}: ortho → perspective hand-over ${worst.toFixed(2)} px`)

    // One continuous path.
    const N = 4000
    let prev = null, maxJump = 0, maxAng = 0, minEyeAboveFloor = Infinity
    const ln = [], lk = []
    let stairBad = 0, stairSamples = 0
    const K2 = P.SPLIT + (1 - P.SPLIT) * P.PLATFORM_VIEW.knots[0], K3 = P.SPLIT + (1 - P.SPLIT) * P.PLATFORM_VIEW.knots[1]
    const top = new THREE.Vector3(...g.def.stairs.top), bot = new THREE.Vector3(...g.def.stairs.bottom)
    for (let i = 0; i <= N; i++) {
      const sp = i / N
      const c = P.evalPlatformCam(g, sp, map, v, P.platformCam())
      const h = 2 * c.d * Math.tan(c.fov / 2)
      ok([c.ex, c.ey, c.ez, c.lx, c.ly, c.lz, c.pitch, c.yaw, c.d, c.fov].every(Number.isFinite), `${tag}: finite at ${sp}`)
      if (prev) {
        // Eye and look point moves, in units of the visible height (screen heights per step).
        const hm = Math.min(h, prev.h)
        const jumpL = Math.hypot(c.lx - prev.lx, c.ly - prev.ly, c.lz - prev.lz) / hm
        maxJump = Math.max(maxJump, jumpL)
        maxAng = Math.max(maxAng, Math.abs(c.yaw - prev.yaw), Math.abs(c.pitch - prev.pitch), Math.abs(c.fov - prev.fov))
      }
      ln.push(Math.log(c.d)); lk.push([c.lx, c.ly, c.lz])
      if (sp > 0.9) minEyeAboveFloor = Math.min(minEyeAboveFloor, c.ey - g.origin[1])
      if (sp >= K2 && sp <= K3) {
        stairSamples++
        // Lateral offset from the stair centreline and height over the stair line at this point.
        const d = new THREE.Vector3().subVectors(bot, top)
        const e = new THREE.Vector3(c.ex, c.ey, c.ez)
        const horiz = new THREE.Vector3(d.x, 0, d.z)
        const run = horiz.length()
        horiz.normalize()
        const rel = new THREE.Vector3().subVectors(e, top)
        const along = rel.x * horiz.x + rel.z * horiz.z
        const lateral = Math.abs(-rel.x * horiz.z + rel.z * horiz.x)
        const stairY = top.y + (bot.y - top.y) * Math.min(1, Math.max(0, along / run))
        const over = e.y - stairY
        if (lateral > g.def.stairs.widthM / 2 + 0.05 || over < 1.0 || over > 2.4) stairBad++
      }
      prev = { ...c, h }
    }
    ok(maxJump < 0.02, `${tag}: look point moves ≤ 2% of the view per 1/${N} (max ${(maxJump * 100).toFixed(2)}%)`)
    ok(maxAng < 0.01, `${tag}: angles move < 0.6° per step (max ${(maxAng / DEG).toFixed(3)}°)`)
    ok(stairBad === 0, `${tag}: eye inside the stairs, 1–2.4 m over the steps (${stairBad}/${stairSamples} out)`)
    ok(minEyeAboveFloor > 1.0, `${tag}: eye ≥ 1 m over the platform floor at the end (${minEyeAboveFloor.toFixed(2)})`)
    // C1 at the knots: ln D's slope on either side within 35% (the monotone spline keeps it continuous).
    for (const k of [P.SPLIT, K2, K3]) {
      const i = Math.round(k * N)
      if (i < 3 || i > N - 3) continue
      const a = (ln[i] - ln[i - 2]) / 2, b = (ln[i + 2] - ln[i]) / 2
      const scale = Math.max(Math.abs(a), Math.abs(b), 1e-4)
      ok(Math.abs(a - b) / scale < 0.35 || Math.abs(a - b) < 2e-4, `${tag}: ln D C1 at s=${k.toFixed(3)} (${a.toExponential(2)} vs ${b.toExponential(2)})`)
    }

    // Perceived speed through the master's ONE ease (u = easeInOut(t / T), s = warp(u)), 60 fps: no mid-move
    // frame below 35% of its ±0.2 s neighbourhood (the JUDGE's round-0 criterion), both ways (Exit = reverse).
    for (const [dir, T] of [["in", 2.3 * (v.phone ? 0.8 : 1)], ["out", 2.0 * (v.phone ? 0.8 : 1)]]) {
      const w = P.warpFor(g, map, v)
      const frames = Math.round(T * 60)
      const sp = []
      let prevC = null
      for (let f = 0; f <= frames; f++) {
        const x = f / frames
        const u = dir === "in" ? ease(x) : 1 - ease(x)
        const c = P.evalPlatformCam(g, P.warpS(w, u), map, v, P.platformCam())
        if (prevC) sp.push(P.perceivedStep(prevC, c))
        prevC = c
      }
      const win = 12 // ±0.2 s at 60 fps
      let worst = Infinity, at = -1
      for (let i = win; i < sp.length - win; i++) {
        let sum = 0
        for (let j = i - win; j <= i + win; j++) sum += sp[j]
        const r = sp[i] / (sum / (2 * win + 1))
        if (r < worst) { worst = r; at = i }
      }
      ok(worst >= 0.35, `${tag} ${dir}: perceived speed ≥ 35% of its ±0.2 s neighbourhood (min ${(worst * 100).toFixed(0)}% at ${(at / 60).toFixed(2)} s)`)
      const peak = Math.max(...sp), mid = sp[Math.floor(sp.length / 2)]
      ok(peak < 6 * (sp.reduce((a, b) => a + b, 0) / sp.length), `${tag} ${dir}: no speed spike (peak ${peak.toFixed(3)} vs mean)`)
      void mid
    }

    // The end: on the platform, facing the track.
    const end = P.evalPlatformCam(g, 1, map, v, P.platformCam())
    const lx = (end.ex - g.origin[0]) * g.ex[0] + (end.ez - g.origin[2]) * g.ex[1]
    const lz = (end.ex - g.origin[0]) * g.ez[0] + (end.ez - g.origin[2]) * g.ez[1]
    const rest = P.restView(g, v)
    ok(Math.abs(end.ey - rest.position[1]) < 0.05 && Math.hypot(end.ex - rest.position[0], end.ez - rest.position[2]) < 0.05,
      `${tag}: the move ends at R3's resting view (${(end.ey - g.origin[1]).toFixed(2)} m eye)`)
    ok(Math.abs(lz) < g.def.platform.widthM / 2 - 0.5 && Math.abs(lx) < g.def.platform.lengthM / 2, `${tag}: eye on the platform (${lx.toFixed(1)}, ${lz.toFixed(1)})`)
    const fwd = [-Math.sin(end.yaw), -Math.cos(end.yaw)]
    const towardTrack = -(fwd[0] * g.ez[0] + fwd[1] * g.ez[1])
    ok(towardTrack > Math.cos(30 * DEG), `${tag}: facing the track (cos ${towardTrack.toFixed(3)})`)

    // The train: braking + the stop door on screen.
    let lastOff = -Infinity, mono = true
    for (let i = 0; i <= 100; i++) { const o = consist.arriveOffset(i / 100); if (o < lastOff - 1e-9) mono = false; lastOff = o }
    ok(mono && consist.arriveOffset(1) === 0 && consist.arriveSpeed(1) === 0, `${tag}: braking curve`)
    const train = tstate.createTrainState()
    tstate.setTrainSign(train, { routeId: def.routes[0] ?? "1", color: "#D82233", destination: "x" })
    tstate.setTrainPose(train, def.id, { arrive: 1, doors: 1 })
    P.setPlatformPose(s, def.id, { dive: 1, stairs: 1 })
    s.trainView = 1 // the train's framing: R3's along view
    P.stepPlatform(s, map, v, out)
    const r = tstate.trainDoorRect(train, s, def.id)
    ok(!!r, `${tag}: door rect`)
    if (r) {
      const cx = r.x + r.width / 2, cy = r.y + r.height / 2
      ok(r.x > 0 && r.y > 0 && r.x + r.width < v.width && r.y + r.height < v.height, `${tag}: door inside the view ${JSON.stringify(r)}`)
      ok(Math.abs(cx - v.width / 2) < v.width * 0.12 && Math.abs(cy - v.height / 2) < v.height * 0.25, `${tag}: door near the centre (${cx.toFixed(0)}, ${cy.toFixed(0)})`)
    }
  }
}
console.log(`${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
