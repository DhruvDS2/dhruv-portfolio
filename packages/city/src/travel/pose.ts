// Trip pose (lane C4, docs/CITY-FINAL-RUN.md decision 4): TripPose { separate, ride, rejoin } → the
// layer split, the network, the route draw, the lead light and the camera weights. Pure maths, no
// three.js and no time of its own: the master timeline (apps/web/src/lib/travel.ts) owns time and
// easing. The camera itself is built from these numbers in travel/camera.ts (CameraRig, per frame).
//
//   SEPARATE (separate 0 → 1) the street layer lifts TRAVEL.liftFrac × the layer gap off the subway
//            slab; slab edges and the origin/destination shafts appear; the network fades in to
//            TRAVEL.networkOpacity; the camera eases from the map (or wherever it was) to the side view.
//   RIDE     (ride 0 → 1) the route draws itself to the train's position (rideCursor: T2's speed
//            profile and transfer pauses), a lead train light at the head; the camera tracks it.
//   REJOIN   (rejoin 0 → 1) the street layer lowers, the lines, shafts and edges fade out, the camera
//            follows ONE bezier to the close street view over the destination station.
//
//   `separate` is the overall weight away from the map: with rejoin = 1, separate 1 → 0 pulls the
//   close view back out to the map with no split (an interrupted trip going home). Pose 0/0/0 (and no
//   interrupted trip parked) is inactive: CameraRig applies its map view untouched.
import type { TravelPath } from "../types"
import { TRAVEL } from "../constants"
import type { RideCursor, TripSchedule } from "./schedule"
import { legSpeed, rideCursor } from "./schedule"
import type { RideGeometry } from "./geometry"

/** The dive's zoom reference (S1, dive.ts diveZoomFor): TRANSITION.diveZoom × a view this many metres wide. */
export const RIDE_VIEW = { spanM: 2600, spanMPhone: 1500 } as const

/** The orthographic camera, as CameraRig builds it (scene/CameraRig.tsx). */
export interface CamParams {
  fx: number; fy: number; fz: number   // focus: the world point drawn at the anchor
  ax: number; ay: number               // anchor: px from the canvas centre (+x right, +y down)
  zoom: number                         // ortho zoom, px per world unit
  pitch: number; yaw: number           // radians
}
export const camParams = (): CamParams => ({ fx: 0, fy: 0, fz: 0, ax: 0, ay: 0, zoom: 1, pitch: 0, yaw: 0 })

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
/** smoothstep of d over [a, b]. */
export const ss = (a: number, b: number, d: number) => { const t = clamp01((d - a) / (b - a)); return t * t * (3 - 2 * t) }
/** Linear window of d over [a, b] (for numbers the timeline has already eased). */
export const win = (a: number, b: number, d: number) => clamp01((d - a) / (b - a))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** a − b wrapped into (−π, π]. */
export function angleDelta(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d <= -Math.PI) d += 2 * Math.PI
  return d
}
/** Camera yaw that looks along heading h (atan2(dz, dx)): CameraRig's forward is (−sin yaw, −cos yaw). */
export const yawForHeading = (h: number) => Math.atan2(-Math.cos(h), -Math.sin(h))

/** Where the layers, lines and lights were when a new trip took over mid-trip (travel/TripLayer.tsx park). */
export interface TripFrom { lift: number; network: number; lines: number }
export const tripFrom = (): TripFrom => ({ lift: 0, network: 0, lines: 0 })

export interface TripFrame {
  active: boolean
  separate: number; ride: number; rejoin: number
  /** At the destination with the layers rejoined (rejoin = 1): the dive latches `cam`'s focus (S1). */
  arrived: boolean
  cursor: RideCursor | null
  /** Arc length on the ride polyline (geometry.ts) the route is drawn to: the lead light's front. */
  head: number
  /** The street layer's lift above its rest position, world units. */
  lift: number
  /** Network (ribbons + ambient trains) opacity: 0 … TRAVEL.networkOpacity. */
  network: number
  /** The drawn route's opacity (0..1). */
  route: number
  /** Slab edges + origin/destination shafts (0..1); the street layer's plane fill fades by the same amount. */
  lines: number
  /** Lead light: opacity, speed (0..1 of peak, for nothing but QA), and its leg (colour). */
  light: { alpha: number; speed: number; leg: number }
  /** Camera weights: `away` 0 → the from-camera (map / parked), 1 → the trip camera; `swoop` 0 side → 1 close. */
  away: number
  swoop: number
  /** The trip camera this frame (CameraRig fills it, travel/camera.ts): side view, swoop, close view. */
  cam: CamParams
}
export const tripFrame = (): TripFrame => ({
  active: false, separate: 0, ride: 0, rejoin: 0, arrived: false, cursor: null, head: 0,
  lift: 0, network: 0, route: 0, lines: 0, light: { alpha: 0, speed: 0, leg: 0 }, away: 0, swoop: 0, cam: camParams(),
})

const EPS = 1e-6
const lerpS = (a: number, b: number, t: number) => a + (b - a) * t

/** Arc length on the ride polyline at a cursor. Transfers glide across the walk bridge. */
export function cursorS(g: RideGeometry, c: RideCursor): number {
  const w = g.legs[c.leg]
  if (!w) return 0
  if (c.kind === "leg") return w.s0 + c.dist * (w.s1 - w.s0)
  const next = g.legs[c.leg + 1]
  return next ? lerpS(w.s1, next.s0, ss(0, 1, c.u)) : w.s1
}

/**
 * Evaluate a pose into `out` (everything but `out.cam`, which needs the live map view: travel/camera.ts).
 * `lift` = the full lift (TRAVEL.liftFrac × the layer gap); `from` = an interrupted trip's state, or null.
 */
export function evalTrip(path: TravelPath | null, g: RideGeometry | null, sched: Pick<TripSchedule, "legs" | "pauses"> | null,
  pose: { separate: number; ride: number; rejoin: number }, lift: number, from: Readonly<TripFrom> | null, parked: boolean,
  out: TripFrame): TripFrame {
  const s = clamp01(pose.separate), r = clamp01(pose.ride), j = clamp01(pose.rejoin)
  out.separate = s; out.ride = r; out.rejoin = j
  if (!path || !g || !sched || !g.n || (s <= 0 && r <= 0 && j <= 0 && !parked)) {
    out.active = false; out.arrived = false; out.cursor = null; out.head = 0
    out.lift = 0; out.network = 0; out.route = 0; out.lines = 0
    out.light.alpha = 0; out.light.speed = 0; out.light.leg = 0
    out.away = 0; out.swoop = 0
    return out
  }
  out.active = true
  out.arrived = j >= 1 - EPS
  const c = rideCursor(sched, r, path)
  out.cursor = c
  out.head = r > 0 ? cursorS(g, c) : 0
  const f = from ?? { lift: 0, network: 0, lines: 0 }

  // SEPARATE in, REJOIN out (the timeline has eased both: windows here are linear).
  const back = (a: number, b: number) => 1 - win(a, b, j)
  out.lift = lerp(f.lift, lift, win(0.05, 0.9, s)) * back(0, 0.8)
  out.network = lerp(f.network, TRAVEL.networkOpacity, win(0.3, 1, s)) * back(0, 0.55)
  out.lines = lerp(f.lines, 1, win(0.15, 0.7, s)) * back(0, 0.5)
  out.route = (out.head > 0 ? 1 : 0) * win(0.6, 1, s) * back(0.15, 0.65)

  // Lead light: on the platform as the split completes; a transfer swaps trains (out, then in).
  const dip = c.kind === "transfer" ? Math.abs(Math.cos(Math.PI * c.u)) : 1
  out.light.alpha = win(0.75, 1, s) * back(0, 0.3) * dip
  out.light.speed = c.kind === "leg" ? legSpeed(c.u) : 0
  out.light.leg = c.kind === "transfer" && c.u > 0.5 ? c.leg + 1 : c.leg

  out.away = s
  out.swoop = j
  return out
}
