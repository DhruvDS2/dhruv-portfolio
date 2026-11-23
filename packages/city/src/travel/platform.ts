// Map ↔ platform camera (REALISM RUN lane R4, decision 68): CityApi.setPlatformPose(id, { dive, stairs }).
// No time of its own: the master timeline (apps/web/src/lib/travel.ts) owns time and easing; this file maps a
// pose to a camera, per frame, with refs only (CameraRig calls stepPlatform; CityRenderer draws through it).
//
// ONE continuous camera path, keyframed in an orbit form (look point L, pitch, yaw, eye distance D, vertical
// fov θ) and interpolated per channel with monotone cubic Hermite splines (C1, no overshoot), so the move
// never stops between the dive and the stairs:
//
//   K0  s = 0          the live MAP view (orthographic). A PerspectiveCamera with a tiny fov (0.05°) at
//                      D = visible height / (2 tan θ/2) draws the same picture (≤ 1 px apart), so the
//                      hand-over from the orthographic map is invisible: an ortho → perspective dolly zoom.
//   K1  s = s1         above the street entrance, looking down the descent heading (38 m, −42°, 50°). The
//                      look point GLIDES in screen space from where the entrance sits on the map to the
//                      centre (its velocity is 0 at K1), while D falls exponentially (ln D is a spline).
//   K2  stair top      eye 1.65 m over the top step, looking down the stairs (−24°)
//   K3  stair foot     eye 1.65 m over the platform floor, still facing down the platform (−8°)
//   K4  s = 1          the platform viewpoint: on the platform, facing the track and the far (poster) wall,
//                      turned 15° towards the end the train comes from (−3°)
//
//   s = dive × s1 + stairs × (1 − s1), s1 = NAV.toPlatform.dive / (dive + stairs). The app eases s with ONE
//   easeInOut over both phases and splits it at s1 (lib/travel.ts), so the camera speed is continuous.
//   Pose 0/0 = the map view EXACTLY (the orthographic camera, untouched); Exit = the same path backwards.
//
// Data: public/data/platforms.json (lane R3, PlatformsData; R3's conventions: heading = three.js rotation.y,
// direction(h) = (cos h, 0, −sin h); platform local +X along the track, +Z from the track to the back wall;
// stairs.top on the street (y 0), stairs.bottom on the platform floor). Until it loads (or if it is missing),
// a stub from travel.json's stations and the leg shapes there (same conventions).
import * as THREE from "three"
import type { PlatformDef, PlatformPose, PlatformsData, ScreenRect, SectionId, TravelData } from "../types"
import { PLATFORM } from "../constants"
import type { CamParams } from "./pose"
import { SPLIT, pathS } from "./platformPose"
export { SPLIT, pathS, poseAt, hasPlatformExtras, type CityPlatformExtras } from "./platformPose"

export const PLATFORMS_URL = "/data/platforms.json"

/** Cross-section defaults (R3's scripts/data/platforms.mjs); platforms.json meta.crossSection wins. */
export const CROSS_SECTION = { edgeToTrackM: 1.55, stairInsetM: 3, railTopBelowFloorM: 1.05 } as const

/** Camera keyframes (tuning, R4). Metres / degrees. */
export const PLATFORM_VIEW = {
  mapFovDeg: 0.05,                                  // K0: the perspective stand-in for the orthographic map
  entrance: { distM: 38, pitchDeg: -42, fovDeg: 50, lookUpM: 1 },
  eyeM: 1.65,                                       // eye height on the stairs
  stairTop: { backM: 0.5, pitchDeg: -24 },          // K2: just behind the top step
  stairFoot: { onM: 0.6, pitchDeg: -8 },            // K3: just off the bottom step
  view: { alongM: 2.5, zM: -1.2, eyeM: 1.6, yawDeg: 15, pitchDeg: -3 }, // K4, platform-local (z: edge is −widthM/2)
  orbitM: 2.5,                                      // K2–K4: look point this far ahead of the eye
  fovDeg: 58, fovPhoneDeg: 78,                      // vertical fov on the stairs / platform (phones: portrait)
  knots: [0.18, 0.72] as const,                     // K2, K3 as fractions of the stairs phase
  undergroundY: -0.3,                               // eye below this → the street layers are not drawn
} as const

const DEG = Math.PI / 180
/** CameraRig's orthographic camera sits this far behind its look point (scene/CameraRig.tsx DIST). */
export const ORTHO_DIST = 3000

// ── Geometry ───────────────────────────────────────────────────────────────
/** One platform with its derived frame (world xz unit vectors of local +X / +Z). */
export interface PlatformGeo {
  def: PlatformDef
  ex: [number, number]
  ez: [number, number]
  /** World [x, y, z] of the platform floor centre. */
  origin: [number, number, number]
  /** The descent runs along sigma × local +X (stairs top → bottom). */
  sigma: 1 | -1
  /** Local z of the track centre (−widthM/2 − edgeToTrack). */
  trackZ: number
  /** World y of the rail top. */
  railY: number
  /** Local x of the stair foot. */
  footX: number
  /** Unit descent direction in world xz, and the stair's horizontal run (m). */
  dh: [number, number]
  run: number
}

type Vec3 = [number, number, number]

export function platformGeo(def: PlatformDef, xs: Partial<typeof CROSS_SECTION> = {}): PlatformGeo {
  const p = def.platform
  const ex: [number, number] = [Math.cos(p.heading), -Math.sin(p.heading)]
  const ez: [number, number] = [Math.sin(p.heading), Math.cos(p.heading)]
  const origin: Vec3 = [p.x, p.y, p.z]
  const [tx, , tz] = def.stairs.top
  const [bx, , bz] = def.stairs.bottom
  let dx = bx - tx, dz = bz - tz
  const run = Math.hypot(dx, dz) || 1
  dx /= run; dz /= run
  const along = dx * ex[0] + dz * ex[1]
  const edge = xs.edgeToTrackM ?? CROSS_SECTION.edgeToTrackM
  const rail = xs.railTopBelowFloorM ?? CROSS_SECTION.railTopBelowFloorM
  const footX = (bx - p.x) * ex[0] + (bz - p.z) * ex[1]
  return {
    def, ex, ez, origin, sigma: along >= 0 ? 1 : -1,
    trackZ: -(p.widthM / 2 + edge), railY: p.y - rail, footX, dh: [dx, dz], run,
  }
}

/** Platform-local (x along the track, y above the FLOOR, z towards the back wall) → world. */
export function toWorld(g: PlatformGeo, lx: number, ly: number, lz: number, out: Vec3 = [0, 0, 0]): Vec3 {
  out[0] = g.origin[0] + g.ex[0] * lx + g.ez[0] * lz
  out[1] = g.origin[1] + ly
  out[2] = g.origin[2] + g.ex[1] * lx + g.ez[1] * lz
  return out
}

/** Camera yaw (CameraRig / three YXZ: forward = (−sin yaw, ·, −cos yaw)) that looks along world xz (fx, fz). */
export const yawOfDir = (fx: number, fz: number) => Math.atan2(-fx, -fz)

/** a + the shortest turn from a to b. */
function unwrapTo(b: number, a: number): number {
  let d = (b - a) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d < -Math.PI) d += 2 * Math.PI
  return a + d
}

/** Where the viewpoint stands on the platform (platform-local x, z) and which way it faces. */
export function viewLocal(g: PlatformGeo) {
  const V = PLATFORM_VIEW.view
  return { x: g.footX + g.sigma * V.alongM, z: V.zM, yaw: g.def.platform.heading - g.sigma * V.yawDeg * DEG }
}

// ── Data ───────────────────────────────────────────────────────────────────
interface PlatformsFile extends PlatformsData { meta?: { crossSection?: Partial<typeof CROSS_SECTION> } }

function validPlatforms(d: unknown): d is PlatformsFile {
  const t = d as PlatformsFile
  const n3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
  return !!t && Array.isArray(t.platforms) && t.platforms.length > 0 && t.platforms.every(p =>
    typeof p.id === "string" && n3(p.stairs?.top) && n3(p.stairs?.bottom) &&
    [p.platform?.x, p.platform?.y, p.platform?.z, p.platform?.heading, p.platform?.widthM].every(Number.isFinite))
}

const loads = new Map<string, Promise<PlatformsFile | null>>()
/** platforms.json → PlatformsData (cached per URL); null on any failure (the stub takes over). */
export function loadPlatforms(url: string = PLATFORMS_URL): Promise<PlatformsFile | null> {
  let p = loads.get(url)
  if (!p) {
    p = fetch(url).then(r => (r.ok ? r.json() : null)).then(d => (validPlatforms(d) ? d : null)).catch(() => null)
    loads.set(url, p)
  }
  return p
}

/**
 * Stand-in placements until platforms.json is in (same conventions as R3's file): the platform under each
 * section's GTFS station (travel.json), along the track of a leg leaving it, the stairs landing 15 m from the
 * centre on the back strip and climbing PLATFORM.depthM at NYC's ~32.5°.
 */
export function stubPlatforms(travel: TravelData): PlatformsData {
  const run = PLATFORM.depthM / Math.tan(32.5 * DEG)
  const platforms: PlatformDef[] = []
  for (const st of travel.stations) {
    let tx = 0, tz = -1
    const leg = travel.paths.find(p => p.from === st.id)?.legs[0]
    if (leg && leg.points.length > 1) {
      const a = leg.points[0]!
      const b = leg.points.find(q => Math.hypot(q[0] - a[0], q[1] - a[1]) > 30) ?? leg.points[leg.points.length - 1]!
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      tx = (b[0] - a[0]) / l; tz = (b[1] - a[1]) / l
    }
    const heading = Math.atan2(-tz, tx)
    const ez: [number, number] = [Math.sin(heading), Math.cos(heading)]
    const edge = PLATFORM.widthM / 2 + CROSS_SECTION.edgeToTrackM
    const cx = st.x + ez[0] * edge, cz = st.z + ez[1] * edge
    const foot: Vec3 = [cx - tx * 15 + ez[0] * CROSS_SECTION.stairInsetM, -PLATFORM.depthM, cz - tz * 15 + ez[1] * CROSS_SECTION.stairInsetM]
    const top: Vec3 = [foot[0] - tx * run, 0, foot[2] - tz * run]
    platforms.push({
      id: st.id, stopId: st.stopId, name: st.name, routes: leg ? [leg.routeId] : [],
      entrance: { x: top[0], z: top[2], heading },
      stairs: { top, bottom: foot, widthM: PLATFORM.stairWidthM },
      platform: { x: cx, y: -PLATFORM.depthM, z: cz, heading, lengthM: PLATFORM.lengthM, widthM: PLATFORM.widthM },
    })
  }
  return { platforms }
}

// ── State ──────────────────────────────────────────────────────────────────
export interface PlatformState {
  geo: Map<SectionId, PlatformGeo>
  /** "file" = platforms.json (R3), "stub" = travel.json stand-ins, null = nothing yet. */
  source: "file" | "stub" | null
  id: SectionId | null
  dive: number
  stairs: number
  /** Platform → platform (the doorway): this platform's end view, drawn inside `rect` over the main view. */
  inset: { id: SectionId; rect: ScreenRect } | null
  /** The camera the frame is drawn through while active (CityRenderer), and the doorway's. */
  camera: THREE.PerspectiveCamera
  insetCamera: THREE.PerspectiveCamera
  /** This frame: drawn through `camera` (pose not 0/0 and the platform known). */
  active: boolean
  underground: boolean
  insetUnderground: boolean
  /** Fog near/far shift for the perspective pass: D − ORTHO_DIST (the same view depth at the look point). */
  fogOffset: number
  /** Canvas size (CSS px) and element: for screen rects. */
  width: number
  height: number
  canvas: HTMLCanvasElement | null
  invalidate: (() => void) | null
  /** Bumped whenever the set of visible platforms changes (R3's scene can subscribe). */
  onVisible: Set<(ids: readonly SectionId[]) => void>
  visible: SectionId[]
}

export function createPlatformState(): PlatformState {
  const cam = () => { const c = new THREE.PerspectiveCamera(50, 1, 0.05, 1000); c.matrixAutoUpdate = true; return c }
  return {
    geo: new Map(), source: null, id: null, dive: 0, stairs: 0, inset: null,
    camera: cam(), insetCamera: cam(), active: false, underground: false, insetUnderground: false, fogOffset: 0,
    width: 1, height: 1, canvas: null, invalidate: null, onVisible: new Set(), visible: [],
  }
}

export function setPlatformData(s: PlatformState, data: PlatformsData, source: "file" | "stub") {
  if (s.source === "file" && source === "stub") return
  const xs = (data as PlatformsFile).meta?.crossSection ?? {}
  s.geo.clear()
  for (const def of data.platforms) s.geo.set(def.id, platformGeo(def, xs))
  s.source = source
  s.invalidate?.()
}

const finite01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** CityApi.setPlatformPose: store the pose, ask for a frame. No tween, no timer. */
export function setPlatformPose(s: PlatformState, id: SectionId, pose: Readonly<PlatformPose>) {
  s.id = id
  s.dive = finite01(pose.dive)
  s.stairs = finite01(pose.stairs)
  if (s.dive <= 0 && s.stairs <= 0) s.id = null
  publishVisible(s)
  s.invalidate?.()
}

/** The doorway (platform → platform): `id`'s platform view inside `rect` (viewport CSS px); null ends it. */
export function setPlatformClip(s: PlatformState, id: SectionId | null, rect: ScreenRect | null) {
  s.inset = id && rect ? { id, rect: { ...rect } } : null
  publishVisible(s)
  s.invalidate?.()
}


function publishVisible(s: PlatformState) {
  const ids: SectionId[] = []
  if (s.id && (s.dive > 0 || s.stairs > 0)) ids.push(s.id)
  if (s.inset && !ids.includes(s.inset.id)) ids.push(s.inset.id)
  if (ids.length === s.visible.length && ids.every((v, i) => v === s.visible[i])) return
  s.visible = ids
  for (const fn of s.onVisible) fn(ids)
}

/** Platforms the scene should draw this frame (the active one, and the doorway's): R3's platform scene. */
export const visiblePlatforms = (s: PlatformState): readonly SectionId[] => s.visible

// ── Splines ────────────────────────────────────────────────────────────────
const N = 5
const S = new Float64Array(N)
const CH = { pitch: new Float64Array(N), yaw: new Float64Array(N), lnD: new Float64Array(N), lnT: new Float64Array(N),
  lx: new Float64Array(N), ly: new Float64Array(N), lz: new Float64Array(N) }
const TAN = new Float64Array(N)
const SEC = new Float64Array(N)

/** Fritsch–Carlson monotone tangents for ys over xs[from..N-1]; `zeroFirst` pins the first tangent to 0. */
function tangents(ys: Float64Array, from: number, zeroFirst: boolean, out: Float64Array) {
  for (let i = from; i < N - 1; i++) SEC[i] = (ys[i + 1]! - ys[i]!) / Math.max(1e-9, S[i + 1]! - S[i]!)
  out[from] = zeroFirst ? 0 : SEC[from]!
  out[N - 1] = SEC[N - 2]!
  for (let i = from + 1; i < N - 1; i++) {
    const a = SEC[i - 1]!, b = SEC[i]!
    if (a * b <= 0) { out[i] = 0; continue }
    const h0 = S[i]! - S[i - 1]!, h1 = S[i + 1]! - S[i]!
    const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0
    out[i] = (w1 + w2) / (w1 / a + w2 / b)
  }
}

function hermite(ys: Float64Array, ms: Float64Array, s: number, from: number): number {
  let k = from
  while (k < N - 2 && s > S[k + 1]!) k++
  const h = Math.max(1e-9, S[k + 1]! - S[k]!)
  const t = Math.min(1, Math.max(0, (s - S[k]!) / h))
  const t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * ys[k]! + (t3 - 2 * t2 + t) * h * ms[k]! + (-2 * t3 + 3 * t2) * ys[k + 1]! + (t3 - t2) * h * ms[k + 1]!
}
const interp = (ys: Float64Array, s: number, from = 0, zeroFirst = false) => {
  tangents(ys, from, zeroFirst, TAN)
  return hermite(ys, TAN, s, from)
}
/** The look point on K1…K4: at rest at K1 (the glide ends there), a straight, even walk down the stairs
 *  (K2 → K3 share one tangent: the stair's secant, so the eye never drifts off the stair line), then the
 *  turn onto the platform. C1 at every knot. */
const lookAt = (ys: Float64Array, s: number) => {
  const stair = (ys[3]! - ys[2]!) / Math.max(1e-9, S[3]! - S[2]!)
  TAN[1] = 0; TAN[2] = stair; TAN[3] = stair
  TAN[4] = (ys[4]! - ys[3]!) / Math.max(1e-9, S[4]! - S[3]!)
  return hermite(ys, TAN, s, 1)
}

// ── The camera ─────────────────────────────────────────────────────────────
/** One evaluated camera: the orbit form + the perspective camera it stands for. */
export interface PlatformCam {
  lx: number; ly: number; lz: number   // look point (screen centre)
  pitch: number; yaw: number
  d: number                            // eye distance behind the look point
  fov: number                          // vertical, radians
  ex: number; ey: number; ez: number   // eye
}
export const platformCam = (): PlatformCam => ({ lx: 0, ly: 0, lz: 0, pitch: 0, yaw: 0, d: 1, fov: 1, ex: 0, ey: 0, ez: 0 })

export interface PlatformView { width: number; height: number; phone: boolean }

const _l1: Vec3 = [0, 0, 0], _w: Vec3 = [0, 0, 0]

function fwdOf(pitch: number, yaw: number, out: Vec3): Vec3 {
  const cp = Math.cos(pitch)
  out[0] = -Math.sin(yaw) * cp; out[1] = Math.sin(pitch); out[2] = -Math.cos(yaw) * cp
  return out
}
const _f: Vec3 = [0, 0, 0]

/** Fills the keyframe channels K0…K4 for platform g from the live map params. */
function keyframes(g: PlatformGeo, map: Readonly<CamParams>, v: Readonly<PlatformView>) {
  const PV = PLATFORM_VIEW
  const [k2, k3] = PV.knots
  S[0] = 0; S[1] = SPLIT; S[2] = SPLIT + (1 - SPLIT) * k2; S[3] = SPLIT + (1 - SPLIT) * k3; S[4] = 1
  const fov = (v.phone ? PV.fovPhoneDeg : PV.fovDeg) * DEG
  const lnT = Math.log(Math.tan(fov / 2))

  // K0: the map (orthographic: visible height = canvas height / zoom).
  const h0 = v.height / Math.max(1e-9, map.zoom)
  const t0 = Math.tan((PV.mapFovDeg * DEG) / 2)
  CH.pitch[0] = map.pitch; CH.yaw[0] = map.yaw
  CH.lnT[0] = Math.log(t0); CH.lnD[0] = Math.log(h0 / (2 * t0))

  // K1: above the entrance, looking along the descent.
  const top = g.def.stairs.top, bot = g.def.stairs.bottom
  const yaw1 = unwrapTo(yawOfDir(g.dh[0], g.dh[1]), map.yaw)
  CH.pitch[1] = PV.entrance.pitchDeg * DEG; CH.yaw[1] = yaw1
  CH.lnD[1] = Math.log(PV.entrance.distM); CH.lnT[1] = Math.log(Math.tan((PV.entrance.fovDeg * DEG) / 2))
  CH.lx[1] = top[0]; CH.ly[1] = top[1] + PV.entrance.lookUpM; CH.lz[1] = top[2]

  // K2: the stair top; K3: the stair foot (eye = look − forward × orbit).
  const orbit = PV.orbitM
  const key = (i: number, ex: number, ey: number, ez: number, pitch: number, yaw: number) => {
    fwdOf(pitch, yaw, _f)
    CH.pitch[i] = pitch; CH.yaw[i] = yaw; CH.lnD[i] = Math.log(orbit); CH.lnT[i] = lnT
    CH.lx[i] = ex + _f[0] * orbit; CH.ly[i] = ey + _f[1] * orbit; CH.lz[i] = ez + _f[2] * orbit
  }
  key(2, top[0] - g.dh[0] * PV.stairTop.backM, top[1] + PV.eyeM, top[2] - g.dh[1] * PV.stairTop.backM, PV.stairTop.pitchDeg * DEG, yaw1)
  key(3, bot[0] + g.dh[0] * PV.stairFoot.onM, bot[1] + PV.eyeM, bot[2] + g.dh[1] * PV.stairFoot.onM, PV.stairFoot.pitchDeg * DEG, yaw1)
  // K4: the viewpoint, facing the track (local −Z), turned towards the end the train comes from.
  const vl = viewLocal(g)
  toWorld(g, vl.x, PV.view.eyeM, vl.z, _w)
  key(4, _w[0], _w[1], _w[2], PV.view.pitchDeg * DEG, unwrapTo(vl.yaw, yaw1))
}

/**
 * The camera at path parameter s (0 = map … 1 = platform) for platform g. `map` is this frame's map view
 * (CameraRig's params); K0 follows it live, so the Exit ends exactly on the map. Allocation-free.
 */
export function evalPlatformCam(g: PlatformGeo, s: number, map: Readonly<CamParams>, v: Readonly<PlatformView>, out: PlatformCam): PlatformCam {
  keyframes(g, map, v)
  s = Math.min(1, Math.max(0, s))
  out.pitch = interp(CH.pitch, s)
  out.yaw = interp(CH.yaw, s)
  const lnD = interp(CH.lnD, s), lnT = interp(CH.lnT, s)
  out.d = Math.exp(lnD)
  out.fov = 2 * Math.atan(Math.exp(lnT))

  if (s < SPLIT) {
    // The glide: the entrance's screen offset from the centre shrinks to 0 (ease-out, so its velocity is 0
    // at K1, where the stairs' spline starts from rest), measured in the CURRENT view's height.
    const u = s / SPLIT
    const w = 1 - (1 - u) * (1 - u)
    _l1[0] = CH.lx[1]!; _l1[1] = CH.ly[1]!; _l1[2] = CH.lz[1]!
    // The entrance's offset on the map, in units of the map's visible height (orthographic: depth-free).
    const h0 = v.height / Math.max(1e-9, map.zoom)
    const look0x = map.fx - (map.ax / map.zoom) * Math.cos(map.yaw) + (map.ay / map.zoom) * Math.sin(map.yaw) * Math.sin(map.pitch)
    const look0y = map.fy + (map.ay / map.zoom) * Math.cos(map.pitch)
    const look0z = map.fz + (map.ax / map.zoom) * Math.sin(map.yaw) + (map.ay / map.zoom) * Math.cos(map.yaw) * Math.sin(map.pitch)
    const r0x = Math.cos(map.yaw), r0z = -Math.sin(map.yaw)
    const u0x = Math.sin(map.yaw) * Math.sin(map.pitch), u0y = Math.cos(map.pitch), u0z = Math.cos(map.yaw) * Math.sin(map.pitch)
    const dx = _l1[0] - look0x, dy = _l1[1] - look0y, dz = _l1[2] - look0z
    const ox = (dx * r0x + dz * r0z) / h0            // right, in heights
    const oy = (dx * u0x + dy * u0y + dz * u0z) / h0 // up, in heights
    const h = 2 * out.d * Math.tan(out.fov / 2)
    const k = (1 - w) * h
    const rx = Math.cos(out.yaw), rz = -Math.sin(out.yaw)
    const ux = Math.sin(out.yaw) * Math.sin(out.pitch), uy = Math.cos(out.pitch), uz = Math.cos(out.yaw) * Math.sin(out.pitch)
    out.lx = _l1[0] - (rx * ox + ux * oy) * k
    out.ly = _l1[1] - (uy * oy) * k
    out.lz = _l1[2] - (rz * ox + uz * oy) * k
  } else {
    out.lx = lookAt(CH.lx, s)
    out.ly = lookAt(CH.ly, s)
    out.lz = lookAt(CH.lz, s)
  }
  fwdOf(out.pitch, out.yaw, _f)
  out.ex = out.lx - _f[0] * out.d; out.ey = out.ly - _f[1] * out.d; out.ez = out.lz - _f[2] * out.d
  // From the stair top on, the eye walks: its height is the walking surface under it (the street, the stair
  // line, the platform floor, with rounded joints) + the eye height, blended in over the first steps, so it
  // stays over the steps and never dips at the foot. The look point keeps the interpolated pitch.
  const k2 = S[2]!
  if (s > k2 - 1e-9) {
    const PV = PLATFORM_VIEW
    const top = g.def.stairs.top, bot = g.def.stairs.bottom
    const a = (out.ex - top[0]) * g.dh[0] + (out.ez - top[2]) * g.dh[1]
    const lat = Math.abs(-(out.ex - top[0]) * g.dh[1] + (out.ez - top[2]) * g.dh[0])
    const stairY = top[1] + (bot[1] - top[1]) * (ramp(a, g.run, 0.8) / g.run)
    const surface = stairY + (bot[1] - stairY) * smooth(g.def.stairs.widthM / 2, g.def.stairs.widthM / 2 + 0.6, lat) * smooth(g.run * 0.4, g.run * 0.6, a)
    const eyeH = PV.eyeM + (PV.view.eyeM - PV.eyeM) * smooth(S[3]!, 1, s)
    const w = smooth(k2, k2 + 0.04, s)
    out.ey = out.ey + (surface + eyeH - out.ey) * w
    out.ly = out.ey + _f[1] * out.d
  }
  return out
}

/** clamp(a, 0, run) with its two corners rounded over ±r (C1). */
function ramp(a: number, run: number, r: number): number {
  if (a <= -r) return 0
  if (a < r) return ((a + r) * (a + r)) / (4 * r)
  if (a <= run - r) return a
  if (a < run + r) return run - ((run + r - a) * (run + r - a)) / (4 * r)
  return run
}
const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }

/** The platform end view (s = 1) of g: the doorway's camera (no map needed). */
export function endPlatformCam(g: PlatformGeo, v: Readonly<PlatformView>, out: PlatformCam): PlatformCam {
  return evalPlatformCam(g, 1, ORIGIN_MAP, v, out)
}
const ORIGIN_MAP: CamParams = { fx: 0, fy: 0, fz: 0, ax: 0, ay: 0, zoom: 1, pitch: -0.6, yaw: 0 }

const _e = new THREE.Euler(0, 0, 0, "YXZ")
/** Writes an evaluated camera into a three PerspectiveCamera (near/far sized for D: depth precision). */
export function applyPerspective(c: Readonly<PlatformCam>, aspect: number, cam: THREE.PerspectiveCamera) {
  cam.position.set(c.ex, c.ey, c.ez)
  _e.set(c.pitch, c.yaw, 0, "YXZ")
  cam.quaternion.setFromEuler(_e)
  const fovDeg = c.fov / DEG
  // Far enough for the whole map at the start (towers × the vertical scale, the haze field), tight near
  // the platform; near ≥ 2% of D, or D − 50 km once the eye is far out (the map's stand-in).
  const near = c.d > 51000 ? c.d - 50000 : Math.max(0.05, 0.02 * c.d)
  const far = c.d + (c.d > 200 ? 60000 : 2000)
  if (cam.fov !== fovDeg || cam.aspect !== aspect || cam.near !== near || cam.far !== far) {
    cam.fov = fovDeg; cam.aspect = aspect; cam.near = near; cam.far = far
    cam.updateProjectionMatrix()
  }
  cam.updateMatrixWorld(true)
}

/** The orthographic equivalent (CameraRig's params) of an evaluated camera: same look point, view and height. */
export function orthoOf(c: Readonly<PlatformCam>, height: number, out: CamParams): CamParams {
  out.fx = c.lx; out.fy = c.ly; out.fz = c.lz
  out.ax = 0; out.ay = 0
  out.zoom = height / Math.max(1e-6, 2 * c.d * Math.tan(c.fov / 2))
  out.pitch = c.pitch; out.yaw = c.yaw
  return out
}

const _cam = platformCam(), _inset = platformCam()
/**
 * CameraRig, every frame, after the trip and the dive: pose → the perspective camera (state.camera) and the
 * orthographic params to apply (written into `out`; `base` itself when the pose is 0/0: the map exactly).
 */
export function stepPlatform(s: PlatformState, base: Readonly<CamParams>, v: Readonly<PlatformView>, out: CamParams): Readonly<CamParams> {
  s.width = v.width; s.height = v.height
  const g = s.id ? s.geo.get(s.id) : undefined
  const sp = pathS(s.dive, s.stairs)
  const aspect = v.width / Math.max(1, v.height)
  if (s.inset) {
    const gi = s.geo.get(s.inset.id)
    if (gi) {
      endPlatformCam(gi, v, _inset)
      applyPerspective(_inset, aspect, s.insetCamera)
      s.insetUnderground = _inset.ey < gi.def.stairs.top[1] + PLATFORM_VIEW.undergroundY
    }
  }
  if (!g || sp <= 0) {
    s.active = false; s.underground = false; s.fogOffset = 0
    return base
  }
  evalPlatformCam(g, sp, base, v, _cam)
  applyPerspective(_cam, aspect, s.camera)
  s.active = true
  s.underground = _cam.ey < g.def.stairs.top[1] + PLATFORM_VIEW.undergroundY
  s.fogOffset = _cam.d - ORTHO_DIST
  return orthoOf(_cam, v.height, out)
}

/** The last evaluated main camera (QA, the train's sign facing). */
export const lastPlatformCam = (): Readonly<PlatformCam> => _cam

// ── Screen projection (for R3's getPlatformRect and the train's door rect) ──
const _v = new THREE.Vector3()
/**
 * World point → viewport CSS px through the camera this frame is drawn with (the platform camera when
 * active, else null: use the map's own projection). `inset` projects through the doorway's camera.
 */
export function platformProject(s: PlatformState, x: number, y: number, z: number, out: { x: number; y: number }, inset = false): { x: number; y: number } | null {
  if (!inset && !s.active) return null
  const cam = inset ? s.insetCamera : s.camera
  _v.set(x, y, z).project(cam)
  if (_v.z > 1 || _v.z < -1) return null
  const r = s.canvas?.getBoundingClientRect()
  const left = r?.left ?? 0, top = r?.top ?? 0, w = r?.width ?? s.width, h = r?.height ?? s.height
  out.x = left + (_v.x + 1) / 2 * w
  out.y = top + (1 - _v.y) / 2 * h
  return out
}

/** Screen bounds (viewport CSS px) of world points through the platform camera; null if any is behind it. */
export function platformRectOf(s: PlatformState, pts: readonly Vec3[], inset = false): ScreenRect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const o = { x: 0, y: 0 }
  for (const p of pts) {
    if (!platformProject(s, p[0], p[1], p[2], o, inset)) return null
    x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x); y1 = Math.max(y1, o.y)
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null
}
