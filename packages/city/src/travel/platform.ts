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
//   K4  s = 1          the platform's resting view (lane R3's platformView: eye height, facing the poster
//                      wall ~23° down the platform; portrait: square-on), so the DOM posters land on the wall
//
//   u = dive × s1 + stairs × (1 − s1), s1 = NAV.toPlatform.dive / (dive + stairs): the app eases u with ONE
//   easeInOut over both phases and splits it at s1 (lib/travel.ts). u is the share of the move's PERCEIVED
//   length (an arc-length table: screen-height pans + ln zoom + turns + fov change, 256 samples), so the
//   speed you see follows that one ease: no dips at the knots, no rush through the entrance (the JUDGE's
//   round 0: continuous velocity across the master timeline). Pose 0/0 = the map view EXACTLY (the
//   orthographic camera, untouched); Exit = the same path backwards.
//   Review (dev): ?review=persp,<lon>,<lat>,<altM>,<headingDeg>,<pitchDeg>[,<fovDeg>] draws the whole frame
//   through a free perspective camera (the JUDGE's obliques); ?mapcam=persp[,<fovDeg>] draws the MAP through a
//   perspective camera of that fov with the same framing at the focus (Dhruv's ortho-or-perspective choice).
//
// Data: public/data/platforms.json (lane R3, PlatformsData; R3's conventions: heading = three.js rotation.y,
// direction(h) = (cos h, 0, −sin h); platform local +X along the track, +Z from the track to the back wall;
// stairs.top on the street (y 0), stairs.bottom on the platform floor). Until it loads (or if it is missing),
// a stub from travel.json's stations and the leg shapes there (same conventions).
import * as THREE from "three"
import type { PlatformDef, PlatformPose, PlatformsData, ScreenRect, SectionId, TravelData } from "../types"
import { PLATFORM } from "../constants"
import type { CamParams } from "./pose"
import { mapOverlay } from "./overlay"
import { project } from "../projection"
import { cornersToRect, platformEstablishingView, platformView, regionCorners, type PlatformRegion, type PlatformScreenRect, type PlatformView as R3View } from "../platform/layout"
import { setActivePlatform } from "../platform/runtime"
import { PLATFORM_EASE_BEZIER, SPLIT, pathS } from "./platformPose"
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
  walkWeight: 1.2,                                  // timing: a metre walked (eye ≤ 6 m from its look point) counts ×1.2
  ease: PLATFORM_EASE_BEZIER,                       // the master's ease for these moves (platformPose.ts)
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
  /** Dev review camera (?review=persp,…): a free perspective view instead of the map; null = off. */
  review: ReviewCam | null
  /** The train's framing on the platform, 0..1 (setTrainPose): 1 = R3's establishing view (the platform photo's
   *  3/4 view down the platform) to watch the train come in; back to the resting view as the doors open. */
  trainView: number
  /** Platform → platform: the next platform, mounted ahead of the doorway (its scene builds while the train
   *  arrives) and drawn in the doorway's inset pass (travel/Doorway.tsx). */
  prepared: SectionId | null
  /** ?mapcam=persp[,fov]: the map's own fov (degrees); PLATFORM_VIEW.mapFovDeg (≈ orthographic) by default. */
  mapFovDeg: number
  /** QA: the camera this frame was drawn with, in the orbit form (look point, visible height, angles, fov 0 =
   *  orthographic), and the move's progress u / path parameter s. */
  applied: { lx: number; ly: number; lz: number; h: number; pitch: number; yaw: number; fov: number; u: number; s: number }
}

/** A free perspective camera for reviews: eye in scene metres, compass heading (0 = north), pitch (− = down). */
export interface ReviewCam { x: number; y: number; z: number; headingDeg: number; pitchDeg: number; fovDeg: number }

/** ?review=persp,<lon>,<lat>,<altM>,<headingDeg>,<pitchDeg>[,<fovDeg>] (altitude in scene metres: building
 *  heights are × the vertical scale). null when absent or malformed. */
export function readReviewParam(search: string): ReviewCam | null {
  const raw = new URLSearchParams(search).get("review")
  if (!raw) return null
  const [kind, ...rest] = raw.split(",")
  const n = rest.map(Number)
  if (kind !== "persp" || n.length < 5 || !n.slice(0, 5).every(Number.isFinite)) return null
  const [x, z] = project(n[0]!, n[1]!)
  return { x, y: n[2]!, z, headingDeg: n[3]!, pitchDeg: n[4]!, fovDeg: Number.isFinite(n[5]) ? n[5]! : 45 }
}
/** ?mapcam=persp[,<fovDeg>] → the map's fov (default 30°); null when absent (orthographic map). */
export function readMapCamParam(search: string): number | null {
  const raw = new URLSearchParams(search).get("mapcam")
  if (!raw) return null
  const [kind, f] = raw.split(",")
  if (kind !== "persp") return null
  const fov = Number(f)
  return Number.isFinite(fov) && fov > 0.01 && fov < 120 ? fov : 30
}

export function createPlatformState(): PlatformState {
  const cam = () => { const c = new THREE.PerspectiveCamera(50, 1, 0.05, 1000); c.matrixAutoUpdate = true; return c }
  return {
    geo: new Map(), source: null, id: null, dive: 0, stairs: 0, inset: null,
    camera: cam(), insetCamera: cam(), active: false, underground: false, insetUnderground: false, fogOffset: 0,
    width: 1, height: 1, canvas: null, invalidate: null, onVisible: new Set(), visible: [],
    review: null, mapFovDeg: PLATFORM_VIEW.mapFovDeg, trainView: 0, prepared: null,
    applied: { lx: 0, ly: 0, lz: 0, h: 1, pitch: 0, yaw: 0, fov: 0, u: 0, s: 0 },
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
  // Lane R3's platform scene draws while the camera is on its way down, there, or on its way back up
  // (platform/runtime.ts: 9 draw calls, 0 on the map).
  setActivePlatform(s.id)
  publishVisible(s)
  s.invalidate?.()
}

/** The doorway (platform → platform): `id`'s platform view inside `rect` (viewport CSS px). `id` with no rect
 *  prepares it (its scene mounts and builds, off screen); null, null ends it. */
export function setPlatformClip(s: PlatformState, id: SectionId | null, rect: ScreenRect | null) {
  s.inset = id && rect ? { id, rect: { ...rect } } : null
  s.prepared = id
  publishVisible(s)
  s.invalidate?.()
}

/** CityApi.getPlatformRect for the doorway's next platform (not lane R3's active one): its regions through the
 *  inset camera, so the next page's posters grow out of the door on its own wall. null otherwise. */
export function insetPlatformRect(s: PlatformState, id: SectionId, region: PlatformRegion): PlatformScreenRect | null {
  const g = s.inset?.id === id ? s.geo.get(id) : undefined
  if (!g) return null
  const cam = s.insetCamera
  const r = s.canvas?.getBoundingClientRect()
  const size = { width: r?.width ?? s.width, height: r?.height ?? s.height, left: r?.left ?? 0, top: r?.top ?? 0 }
  const aspect = size.width / Math.max(1, size.height)
  return cornersToRect(regionCorners(g.def, region, aspect), (p) => {
    _v.set(p[0], p[1], p[2]).applyMatrix4(cam.matrixWorldInverse)
    if (_v.z > -0.05) return null
    _v.set(p[0], p[1], p[2]).project(cam)
    return [_v.x, _v.y, _v.z]
  }, size)
}


let lastPrepared: SectionId | null = null
function publishVisible(s: PlatformState) {
  const ids: SectionId[] = []
  if (s.id && (s.dive > 0 || s.stairs > 0)) ids.push(s.id)
  if (s.inset && !ids.includes(s.inset.id)) ids.push(s.inset.id)
  const preparedChanged = s.prepared !== lastPrepared
  lastPrepared = s.prepared
  if (!preparedChanged && ids.length === s.visible.length && ids.every((v, i) => v === s.visible[i])) return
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
function keyframes(g: PlatformGeo, map: Readonly<CamParams>, v: Readonly<PlatformView>, mapFovDeg: number = PLATFORM_VIEW.mapFovDeg) {
  const PV = PLATFORM_VIEW
  const [k2, k3] = PV.knots
  S[0] = 0; S[1] = SPLIT; S[2] = SPLIT + (1 - SPLIT) * k2; S[3] = SPLIT + (1 - SPLIT) * k3; S[4] = 1
  const fov = (v.phone ? PV.fovPhoneDeg : PV.fovDeg) * DEG
  const lnT = Math.log(Math.tan(fov / 2))

  // K0: the map (orthographic: visible height = canvas height / zoom).
  const h0 = v.height / Math.max(1e-9, map.zoom)
  const t0 = Math.tan((mapFovDeg * DEG) / 2)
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
  // K4: lane R3's resting view (platform/layout.ts platformView): eye height, facing the poster wall.
  const rv = restView(g, v)
  key(4, rv.position[0], rv.position[1], rv.position[2], rv.pitch, unwrapTo(rv.yaw, yaw1))
  CH.lnT[4] = Math.log(Math.tan((rv.fov * DEG) / 2))
}

/** R3's view (position, target, fov) as the orbit angles. */
function anglesOf(view: R3View) {
  const dx = view.target[0] - view.position[0], dy = view.target[1] - view.position[1], dz = view.target[2] - view.position[2]
  const l = Math.hypot(dx, dy, dz) || 1
  return { ...view, pitch: Math.asin(dy / l), yaw: yawOfDir(dx, dz) }
}
/** The resting view on platform g (R3's platformView) for this viewport, and the establishing view. */
export const restView = (g: PlatformGeo, v: Readonly<PlatformView>) => anglesOf(platformView(g.def, v.width / Math.max(1, v.height)))
export const establishingView = (g: PlatformGeo, v: Readonly<PlatformView>) => anglesOf(platformEstablishingView(g.def, v.width / Math.max(1, v.height)))

/**
 * The camera at path parameter s (0 = map … 1 = platform) for platform g. `map` is this frame's map view
 * (CameraRig's params); K0 follows it live, so the Exit ends exactly on the map. Allocation-free.
 */
export function evalPlatformCam(g: PlatformGeo, s: number, map: Readonly<CamParams>, v: Readonly<PlatformView>, out: PlatformCam,
  mapFovDeg: number = PLATFORM_VIEW.mapFovDeg): PlatformCam {
  keyframes(g, map, v, mapFovDeg)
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
    const restEye = CH.ly[4]! - Math.sin(CH.pitch[4]!) * PV.orbitM - g.origin[1]
    const eyeH = PV.eyeM + (restEye - PV.eyeM) * smooth(S[3]!, 1, s)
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

// ── Timing: the perceived arc length ───────────────────────────────────────
const WARP_N = 256
interface Warp { key: string; s: Float64Array; len: Float64Array }
const _warp: Warp = { key: "", s: new Float64Array(WARP_N + 1), len: new Float64Array(WARP_N + 1) }
const _a = platformCam(), _b = platformCam()
/** Perceived distance between two cameras: the look point's move in view heights + |Δ ln height| + turns +
 *  half the fov change (radians). The dolly-zoom start (fov 0.05° → 50°) counts through height and fov. */
export function perceivedStep(a: Readonly<PlatformCam>, b: Readonly<PlatformCam>): number {
  const ha = 2 * a.d * Math.tan(a.fov / 2), hb = 2 * b.d * Math.tan(b.fov / 2)
  let pan = Math.hypot(b.lx - a.lx, b.ly - a.ly, b.lz - a.lz) / Math.max(1e-6, (ha + hb) / 2)
  if (a.d < 6 && b.d < 6) pan *= PLATFORM_VIEW.walkWeight
  return pan + Math.abs(Math.log(hb / ha)) + Math.abs(b.pitch - a.pitch) + Math.abs(b.yaw - a.yaw) + 0.5 * Math.abs(b.fov - a.fov)
}
/** The table u (share of the perceived length) → s (spline parameter) for platform g from this map view. */
export function warpFor(g: PlatformGeo, map: Readonly<CamParams>, v: Readonly<PlatformView>, mapFovDeg: number = PLATFORM_VIEW.mapFovDeg): Warp {
  const key = `${g.def.id}|${v.width}x${v.height}|${v.phone}|${mapFovDeg}|${map.zoom.toPrecision(5)}|${Math.round(map.fx)},${Math.round(map.fy)},${Math.round(map.fz)}|${Math.round(map.ax)},${Math.round(map.ay)}`
  if (_warp.key === key) return _warp
  let prev = evalPlatformCam(g, 0, map, v, _a, mapFovDeg)
  _warp.s[0] = 0; _warp.len[0] = 0
  for (let i = 1; i <= WARP_N; i++) {
    const cur = evalPlatformCam(g, i / WARP_N, map, v, prev === _a ? _b : _a, mapFovDeg)
    _warp.s[i] = i / WARP_N
    _warp.len[i] = _warp.len[i - 1]! + perceivedStep(prev, cur)
    prev = cur
  }
  const total = _warp.len[WARP_N]! || 1
  for (let i = 1; i <= WARP_N; i++) _warp.len[i] = _warp.len[i]! / total
  _warp.key = key
  return _warp
}
/** u → s through the table (binary search, linear between samples). */
export function warpS(w: Warp, u: number): number {
  if (u <= 0) return 0
  if (u >= 1) return 1
  let lo = 0, hi = WARP_N
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (w.len[m]! <= u) lo = m; else hi = m }
  const a = w.len[lo]!, b = w.len[hi]!
  return (w.s[lo]! + (w.s[hi]! - w.s[lo]!) * (b > a ? (u - a) / (b - a) : 0))
}

function publish(s: PlatformState, c: Readonly<PlatformCam> | null, base: Readonly<CamParams>, height: number, u: number, sp: number) {
  const a = s.applied
  if (c) {
    a.lx = c.lx; a.ly = c.ly; a.lz = c.lz; a.h = 2 * c.d * Math.tan(c.fov / 2); a.pitch = c.pitch; a.yaw = c.yaw; a.fov = c.fov
  } else {
    // The orthographic map: its look point (focus minus the anchor offset) and visible height.
    const z = Math.max(1e-9, base.zoom)
    a.lx = base.fx - (base.ax / z) * Math.cos(base.yaw) + (base.ay / z) * Math.sin(base.yaw) * Math.sin(base.pitch)
    a.ly = base.fy + (base.ay / z) * Math.cos(base.pitch)
    a.lz = base.fz + (base.ax / z) * Math.sin(base.yaw) + (base.ay / z) * Math.cos(base.yaw) * Math.sin(base.pitch)
    a.h = height / z; a.pitch = base.pitch; a.yaw = base.yaw; a.fov = 0
  }
  a.u = u; a.s = sp
}

const DEFAULT_REVIEW_D = 120
/**
 * CameraRig, every frame, after the trip and the dive: pose → the perspective camera (state.camera) and the
 * orthographic params to apply (written into `out`; `base` itself when the pose is 0/0: the map exactly).
 */
export function stepPlatform(s: PlatformState, base: Readonly<CamParams>, v: Readonly<PlatformView>, out: CamParams): Readonly<CamParams> {
  s.width = v.width; s.height = v.height
  const g = s.id ? s.geo.get(s.id) : undefined
  const u = pathS(s.dive, s.stairs)
  const aspect = v.width / Math.max(1, v.height)
  if (s.inset) {
    const gi = s.geo.get(s.inset.id)
    if (gi) {
      endPlatformCam(gi, v, _inset)
      applyPerspective(_inset, aspect, s.insetCamera)
      s.insetUnderground = _inset.ey < gi.def.stairs.top[1] + PLATFORM_VIEW.undergroundY
    }
  }
  // Dev review: a free perspective camera over everything (no overlays, no pose).
  const r = s.review
  if (r) {
    const pitch = r.pitchDeg * DEG, yaw = yawOfDir(Math.sin(r.headingDeg * DEG), -Math.cos(r.headingDeg * DEG))
    fwdOf(pitch, yaw, _f)
    // The look point (the published focus: fog, window LOD) where the view's centre meets the street.
    const d = Math.min(20000, Math.max(DEFAULT_REVIEW_D, r.y / Math.max(0.05, -Math.sin(pitch))))
    _cam.pitch = pitch; _cam.yaw = yaw; _cam.d = d; _cam.fov = r.fovDeg * DEG
    _cam.ex = r.x; _cam.ey = r.y; _cam.ez = r.z
    _cam.lx = r.x + _f[0] * d; _cam.ly = r.y + _f[1] * d; _cam.lz = r.z + _f[2] * d
    applyPerspective(_cam, aspect, s.camera)
    s.active = true; s.underground = r.y < PLATFORM_VIEW.undergroundY; s.fogOffset = d - ORTHO_DIST
    mapOverlay.value = 0
    publish(s, _cam, base, v.height, 0, 0)
    return orthoOf(_cam, v.height, out)
  }
  const perspMap = s.mapFovDeg > PLATFORM_VIEW.mapFovDeg + 1e-6
  if (!g || u <= 0) {
    s.underground = false
    mapOverlay.value = 1
    if (perspMap) {
      // ?mapcam=persp: the map through a perspective camera with the same framing at the focus.
      const h0 = v.height / Math.max(1e-9, base.zoom)
      _cam.fov = s.mapFovDeg * DEG; _cam.d = h0 / (2 * Math.tan(_cam.fov / 2)); _cam.pitch = base.pitch; _cam.yaw = base.yaw
      publish(s, null, base, v.height, 0, 0)
      _cam.lx = s.applied.lx; _cam.ly = s.applied.ly; _cam.lz = s.applied.lz
      fwdOf(_cam.pitch, _cam.yaw, _f)
      _cam.ex = _cam.lx - _f[0] * _cam.d; _cam.ey = _cam.ly - _f[1] * _cam.d; _cam.ez = _cam.lz - _f[2] * _cam.d
      applyPerspective(_cam, aspect, s.camera)
      s.active = true; s.fogOffset = _cam.d - ORTHO_DIST
      publish(s, _cam, base, v.height, 0, 0)
      return base
    }
    s.active = false; s.fogOffset = 0
    publish(s, null, base, v.height, 0, 0)
    return base
  }
  const sp = warpS(warpFor(g, base, v, s.mapFovDeg), u)
  evalPlatformCam(g, sp, base, v, _cam, s.mapFovDeg)
  if (s.trainView > 0 && sp >= 1) trainFraming(g, v, s.trainView, _cam)
  applyPerspective(_cam, aspect, s.camera)
  s.active = true
  s.underground = _cam.ey < g.def.stairs.top[1] + PLATFORM_VIEW.undergroundY
  s.fogOffset = _cam.d - ORTHO_DIST
  // The map's overlays (zone slabs, labels) leave over the first part of the dive and come back last on the
  // way out (the JUDGE's round 0).
  mapOverlay.value = 1 - smooth(0.01, 0.14, u)
  publish(s, _cam, base, v.height, u, sp)
  return orthoOf(_cam, v.height, out)
}

/** On the platform with a train: blend the resting view towards R3's establishing view (w 0..1, eased by the
 *  caller): eye, angles and fov; the look point stays the orbit distance ahead. */
function trainFraming(g: PlatformGeo, v: Readonly<PlatformView>, w: number, c: PlatformCam) {
  const e = establishingView(g, v)
  const k = w * w * (3 - 2 * w)
  c.ex += (e.position[0] - c.ex) * k; c.ey += (e.position[1] - c.ey) * k; c.ez += (e.position[2] - c.ez) * k
  c.pitch += (e.pitch - c.pitch) * k
  c.yaw += (unwrapTo(e.yaw, c.yaw) - c.yaw) * k
  c.fov += (e.fov * DEG - c.fov) * k
  fwdOf(c.pitch, c.yaw, _f)
  c.lx = c.ex + _f[0] * c.d; c.ly = c.ey + _f[1] * c.d; c.lz = c.ez + _f[2] * c.d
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
