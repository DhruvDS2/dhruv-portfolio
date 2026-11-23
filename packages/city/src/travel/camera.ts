// The trip camera (lane C4, docs/CITY-FINAL-RUN.md decision 4b/4c), built every frame by CameraRig from
// the trip frame (pose.ts) and the live map view. three.js curves (CatmullRomCurve3 for the side view's
// track, QuadraticBezierCurve3 for the swoop), so this module stays out of the pure @dhruv/city/travel
// barrel (the app's travel chunk never pulls three.js).
//
//   side    TRAVEL.sideCam: a fixed yaw per trip, TRAVEL.sideCam.yawOffsetDeg off the map's yaw (which
//           looks up the island), so the camera looks ACROSS Manhattan from over the water and sees the
//           stack edge-on: the subway slab, the gap, the lifted streets. Of the two shores, the one the
//           route is nearest (hullExit); pitch TRAVEL.sideCam.pitchDeg. The focus follows the train along
//           a CatmullRom spline through the route (smoothed), the train held at SIDE.trainX / trainY.
//   swoop   REJOIN: ONE quadratic bezier in world space for the eye (position) and a straight line for
//           the target, from the side view at the destination to TRAVEL.closeCam over the destination
//           station: map yaw (as a deep link frames it), the station at the viewport centre (where the
//           station dive starts from, dive.ts band 0). Zoom log-lerps, the anchor lerps.
//   blend   SEPARATE (and an interrupted trip): from-camera → trip camera by `away`, S1's blendDive
//           (geometric zoom, focus blended in screen space, pitch/yaw/anchor lerped).
import * as THREE from "three"
import { CAMERA, TRAVEL } from "../constants"
import { hullExit } from "../scene/hull"
import type { RideGeometry } from "./geometry"
import { angleDelta, lerp, type CamParams, type TripFrame } from "./pose"
import { blendDive } from "./dive"

const DEG = Math.PI / 180

/** Side-view framing (local tuning, C4): where the train sits on the canvas, and the phone zoom boost. */
export const SIDE = {
  trainX: 0.5,        // × canvas width
  trainY: 0.64,       // × canvas height (the lifted city fills the space above)
  smoothM: 320,       // CatmullRom control points along the route, metres apart
  phoneZoom: 2.6,     // × on phones: their fit is the whole island in portrait, far smaller than the desktop core
} as const
/** Close street view (local tuning, C4). */
export const CLOSE = {
  phoneZoom: 1.2,     // × on phones, as SIDE.phoneZoom (their fit is closer than the side view's reference)
} as const
const EYE_M = 3000    // eye distance for the swoop's bezier (orthographic: only the direction it gives matters)

export interface TripView {
  width: number; height: number      // canvas, CSS px
  left: number; top: number          // the canvas's offset in the viewport
  vw: number; vh: number             // viewport, CSS px
  phone: boolean
  fitZoom: number                    // CameraRig's default-view zoom (TRAVEL zoom factors multiply it)
}
export const tripView = (): TripView => ({ width: 1, height: 1, left: 0, top: 0, vw: 1, vh: 1, phone: false, fitZoom: 1 })

export interface TripCurves {
  track: THREE.CatmullRomCurve3
  length: number                     // the ride polyline's length (geometry.ts)
  yaw: number                        // the side view's yaw
  start: THREE.Vector3; end: THREE.Vector3
}

const cache = new WeakMap<RideGeometry, TripCurves>()
/** The side view's spline and yaw for a ride polyline (cached per geometry). */
export function tripCurves(g: RideGeometry): TripCurves {
  let c = cache.get(g)
  if (c) return c
  const pts: THREE.Vector3[] = []
  const n = g.n
  for (let i = 0, next = 0; i < n; i++) {
    if (g.s[i] >= next || i === n - 1) { pts.push(new THREE.Vector3(g.x[i], 0, g.z[i])); next = g.s[i] + SIDE.smoothM }
  }
  if (pts.length < 2) pts.push(pts[0]?.clone() ?? new THREE.Vector3())
  if (pts[pts.length - 1].distanceTo(pts[pts.length - 2]) < SIDE.smoothM * 0.3 && pts.length > 2) pts.splice(pts.length - 2, 1)
  const track = new THREE.CatmullRomCurve3(pts, false, "centripetal")
  track.arcLengthDivisions = Math.max(200, pts.length * 8)
  c = { track, length: g.length, yaw: sideYaw(g), start: pts[0].clone(), end: pts[pts.length - 1].clone() }
  cache.set(g, c)
  return c
}

/**
 * The side view's yaw: TRAVEL.sideCam.yawOffsetDeg either side of the map's yaw (CAMERA.yawDeg looks up the
 * island, so ±70° looks across it). Of the two, the shore the route is nearer (the mean distance from the
 * route back toward the camera to the island's edge, hullExit): the camera looks in between the layers from
 * over the water, where the least of the street layer stands in the way. Near-ties (within NEAR_M): the side
 * where the train runs left → right on screen.
 */
const NEAR_M = 150
export function sideYaw(g: RideGeometry): number {
  const n = g.n
  const off = TRAVEL.sideCam.yawOffsetDeg * DEG, map = CAMERA.yawDeg * DEG
  const dx = g.x[n - 1] - g.x[0], dz = g.z[n - 1] - g.z[0]
  const cand = [map + off, map - off].map(yaw => {
    // Back toward the camera = −forward = (sin yaw, cos yaw); screen right = (cos yaw, −sin yaw).
    const bx = Math.sin(yaw), bz = Math.cos(yaw)
    let sum = 0, k = 0
    for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 80))) { sum += hullExit(g.x[i], g.z[i], bx, bz); k++ }
    return { yaw, exit: k ? sum / k : 0, right: dx * Math.cos(yaw) - dz * Math.sin(yaw) }
  })
  const [a, b] = cand
  if (Math.abs(a.exit - b.exit) > NEAR_M) return a.exit < b.exit ? a.yaw : b.yaw
  return a.right >= b.right ? a.yaw : b.yaw
}

const _p = new THREE.Vector3()
const sideZoom = (v: Readonly<TripView>) => TRAVEL.sideCam.zoomFactor * v.fitZoom * (v.phone ? SIDE.phoneZoom : 1)
const closeZoom = (v: Readonly<TripView>) => TRAVEL.closeCam.zoomFactor * v.fitZoom * (v.phone ? CLOSE.phoneZoom : 1)

/** The side view with the train at arc length `at` of the ride polyline. */
export function sideCamera(c: TripCurves, at: number, v: Readonly<TripView>, out: CamParams): CamParams {
  const u = c.length > 0 ? Math.min(1, Math.max(0, at / c.length)) : 0
  c.track.getPointAt(u, _p)
  out.fx = _p.x; out.fy = 0; out.fz = _p.z
  out.ax = (SIDE.trainX - 0.5) * v.width
  out.ay = (SIDE.trainY - 0.5) * v.height
  out.zoom = sideZoom(v)
  out.pitch = TRAVEL.sideCam.pitchDeg * DEG
  out.yaw = c.yaw
  return out
}

/** The close street view over the destination station (the dive starts from here). */
export function closeCamera(g: RideGeometry, map: Readonly<CamParams>, v: Readonly<TripView>, out: CamParams): CamParams {
  out.fx = g.x[g.n - 1]; out.fy = 0; out.fz = g.z[g.n - 1]
  out.ax = v.vw / 2 - v.left - v.width / 2
  out.ay = v.vh / 2 - v.top - v.height / 2
  out.zoom = closeZoom(v)
  out.pitch = TRAVEL.closeCam.pitchDeg * DEG
  out.yaw = map.yaw
  return out
}

// ── The swoop: one bezier ───────────────────────────────────────────────────
const _a = { side: { fx: 0, fy: 0, fz: 0, ax: 0, ay: 0, zoom: 1, pitch: 0, yaw: 0 }, close: { fx: 0, fy: 0, fz: 0, ax: 0, ay: 0, zoom: 1, pitch: 0, yaw: 0 } }
const _curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3())
const _t0 = new THREE.Vector3(), _t1 = new THREE.Vector3(), _t = new THREE.Vector3(), _eye = new THREE.Vector3(), _dir = new THREE.Vector3()
const _f0 = new THREE.Vector3(), _f1 = new THREE.Vector3()

/** CameraRig's forward for (pitch, yaw): Euler(pitch, yaw, 0, "YXZ") applied to (0, 0, −1). */
function forward(pitch: number, yaw: number, out: THREE.Vector3): THREE.Vector3 {
  const cp = Math.cos(pitch)
  return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp)
}

/** The swoop at w (0 side … 1 close): eye on one quadratic bezier, target on a straight line. */
export function swoopCamera(side: Readonly<CamParams>, close: Readonly<CamParams>, w: number, out: CamParams): CamParams {
  if (w <= 0) { Object.assign(out, side); return out }
  if (w >= 1) { Object.assign(out, close); return out }
  _t0.set(side.fx, side.fy, side.fz)
  _t1.set(close.fx, close.fy, close.fz)
  // End eyes, and the control eye on the bisecting direction, pushed out so the bezier follows the arc.
  const dy = angleDelta(close.yaw, side.yaw)
  const midYaw = side.yaw + dy / 2, midPitch = (side.pitch + close.pitch) / 2
  const f0 = forward(side.pitch, side.yaw, _f0), f1 = forward(close.pitch, close.yaw, _f1)
  const half = Math.min(Math.acos(Math.max(-1, Math.min(1, f0.dot(f1)))) / 2, 80 * DEG)
  _curve.v0.copy(_t0).addScaledVector(f0, -EYE_M)
  _curve.v2.copy(_t1).addScaledVector(f1, -EYE_M)
  _curve.v1.copy(_t0).lerp(_t1, 0.5).addScaledVector(forward(midPitch, midYaw, _dir), -EYE_M / Math.cos(half))
  _curve.getPoint(w, _eye)
  _t.copy(_t0).lerp(_t1, w)
  _dir.copy(_t).sub(_eye).normalize()
  out.fx = _t.x; out.fy = _t.y; out.fz = _t.z
  out.pitch = Math.asin(Math.max(-1, Math.min(1, _dir.y)))
  // Unwrapped next to the side yaw, so later blends turn the short way the bezier took.
  out.yaw = side.yaw + angleDelta(Math.atan2(-_dir.x, -_dir.z), side.yaw)
  out.zoom = Math.exp(lerp(Math.log(side.zoom), Math.log(close.zoom), w))
  out.ax = lerp(side.ax, close.ax, w)
  out.ay = lerp(side.ay, close.ay, w)
  return out
}

/**
 * The trip camera this frame into f.cam: the side view at the train (SEPARATE, RIDE), the swoop (REJOIN).
 * Then the from-camera (map, a parked dive or an interrupted trip) → that camera by f.away, into `out`.
 */
export function tripCamera(g: RideGeometry, f: TripFrame, map: Readonly<CamParams>, from: Readonly<CamParams>,
  v: Readonly<TripView>, out: CamParams): CamParams {
  const c = tripCurves(g)
  if (f.swoop <= 0) sideCamera(c, f.head, v, f.cam)
  else {
    sideCamera(c, c.length, v, _a.side)
    closeCamera(g, map, v, _a.close)
    swoopCamera(_a.side, _a.close, f.swoop, f.cam)
  }
  return blendDive(from, f.cam, f.away, out)
}

