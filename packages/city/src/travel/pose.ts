// Ride pose (lane T2): RidePose { descend, ride } → camera, L2 opacity, line dimming, lead light.
// Pure maths, no three.js and no time of its own: the master timeline (T4) owns time and easing.
//
// The camera is the CameraRig's orthographic camera, described by CamParams (focus point, screen
// anchor, zoom, pitch, yaw). CameraRig computes its live map params every frame, then
// blendRideCamera(map, frame) → the params it applies. At descend = ride = 0 the frame is inactive
// and CameraRig applies its map params untouched: pose 0/0 IS the current map view.
//
//   DESCEND  (descend 0 → 1) the focus flies to the boarding platform (legs[0].points[0], snapped
//            to its ribbon) at street level, then drops through the station's amber entrance to L1;
//            zoom, pitch (→ RIDE.ridePitch) and yaw (→ the direction of travel) follow, staggered.
//            L2 fades to RIDE.l2Opacity, every line but the first leg's dims to RIDE.otherLines, the
//            origin entrance brightens, the lead light appears on the platform.
//   RIDE     (ride 0 → 1, descend 1) the camera rides with the lead light: the light at the framing
//            rect's centre, LIGHT_Y down it ("slightly behind and above"), looking along the smoothed
//            heading at RIDE.ridePitch. Transfers: the light fades out and in as the next train, the
//            camera glides across the walk, the active line crossfades.
import type { TravelPath } from "../types"
import { RIDE } from "../constants"
import type { RideCursor, RideSchedule } from "./schedule"
import { legSpeed, rideCursor } from "./schedule"
import { sampleRide, type RideGeometry, type RideSample } from "./geometry"

const DEG = Math.PI / 180

/** Ride framing (local to T2; candidates for RIDE in constants.ts, see docs/handoffs/t2-to-i.md). */
export const RIDE_VIEW = {
  spanM: 2600,        // desktop: metres of ground across the framing rect's width while riding
  spanMPhone: 1500,   // phones
  lightY: 0.62,       // the lead light sits this far down the framing rect
} as const

/** The orthographic camera, as CameraRig builds it (scene/CameraRig.tsx). */
export interface CamParams {
  fx: number; fy: number; fz: number   // focus: the world point drawn at the anchor
  ax: number; ay: number               // anchor: px from the canvas centre (+x right, +y down)
  zoom: number                         // ortho zoom, px per world unit
  pitch: number; yaw: number           // radians
}
export const camParams = (): CamParams => ({ fx: 0, fy: 0, fz: 0, ax: 0, ay: 0, zoom: 1, pitch: 0, yaw: 0 })

export interface FrameRectLike { x0: number; x1: number; y0: number; y1: number }
export interface RideView {
  width: number; height: number        // canvas, CSS px
  rect: FrameRectLike                  // CameraRig framingRect(width, height)
  phone: boolean
  gap: number                          // layer gap (L2's y)
}

export interface RideFrame {
  active: boolean
  descend: number; ride: number
  cursor: RideCursor | null
  /** Ride camera at the current ride position (the descend's target; exact at descend = 1). */
  cam: CamParams
  /** Street level, for the descend's drop. */
  gap: number
  /** L2 opacity: 1 … RIDE.l2Opacity. */
  l2: number
  /** Dim level of every line not riding now (1 … RIDE.otherLines). */
  others: number
  /** Ribbon rank(s) at full strength: `rankA`, crossfading to `rankB` by `mix` during a transfer. */
  rankA: number; rankB: number; mix: number
  /** Lead light: arc length on the ride polyline, opacity, speed (0..1 of peak), and its leg. */
  light: { s: number; alpha: number; speed: number; leg: number }
  /** Origin entrance brightening (0..1) during the drop. */
  entrance: number
}
export const rideFrame = (): RideFrame => ({
  active: false, descend: 0, ride: 0, cursor: null, cam: camParams(), gap: 0,
  l2: 1, others: 1, rankA: -1, rankB: -1, mix: 0,
  light: { s: 0, alpha: 0, speed: 0, leg: 0 }, entrance: 0,
})

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
/** smoothstep of d over [a, b]. */
export const ss = (a: number, b: number, d: number) => { const t = clamp01((d - a) / (b - a)); return t * t * (3 - 2 * t) }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** a − b wrapped into (−π, π]. */
export function angleDelta(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d <= -Math.PI) d += 2 * Math.PI
  return d
}
/** Camera yaw that looks along heading h (atan2(dz, dx)): CameraRig's forward is (−sin yaw, −cos yaw). */
export const yawForHeading = (h: number) => Math.atan2(-Math.cos(h), -Math.sin(h))

/** Arc length on the ride polyline at a cursor. Transfers glide across the walk (smoothstep). */
export function cursorS(g: RideGeometry, c: RideCursor): number {
  const w = g.legs[c.leg]
  if (!w) return 0
  if (c.kind === "leg") return w.s0 + c.dist * (w.s1 - w.s0)
  const next = g.legs[c.leg + 1]
  return next ? lerp(w.s1, next.s0, ss(0, 1, c.u)) : w.s1
}

const _sample: RideSample = { x: 0, z: 0, heading: 0, lane: 0, tx: 1, tz: 0 }

/** The ride camera at arc length `at` (light at the anchor, looking along the smoothed heading). */
export function rideCamera(g: RideGeometry, at: number, view: RideView, out: CamParams): CamParams {
  const p = sampleRide(g, at, _sample)
  const r = view.rect
  out.fx = p.x; out.fy = 0; out.fz = p.z
  out.ax = (r.x0 + r.x1) / 2 - view.width / 2
  out.ay = r.y0 + RIDE_VIEW.lightY * (r.y1 - r.y0) - view.height / 2
  out.zoom = Math.max(1e-4, (r.x1 - r.x0) / (view.phone ? RIDE_VIEW.spanMPhone : RIDE_VIEW.spanM))
  out.pitch = RIDE.ridePitch * DEG
  out.yaw = yawForHeading(p.heading)
  return out
}

/** Evaluate a pose. `pose` 0/0 (or no path) → inactive: the map view, untouched. */
export function evalRide(path: TravelPath | null, g: RideGeometry | null, sched: RideSchedule | null,
  descend: number, ride: number, view: RideView, out: RideFrame): RideFrame {
  const d = clamp01(descend), r = clamp01(ride)
  out.descend = d; out.ride = r; out.gap = view.gap
  if (!path || !g || !sched || !g.n || (d <= 0 && r <= 0)) {
    out.active = false; out.cursor = null; out.l2 = 1; out.others = 1; out.rankA = out.rankB = -1; out.mix = 0
    out.light.alpha = 0; out.entrance = 0
    return out
  }
  out.active = true
  const c = rideCursor(sched, r, path)
  out.cursor = c
  const at = cursorS(g, c)
  rideCamera(g, at, view, out.cam)

  // Layers and lines: ramp in during the descend, held through the ride.
  out.l2 = lerp(1, RIDE.l2Opacity, ss(0.4, 1, d))
  out.others = lerp(1, RIDE.otherLines, ss(0.3, 1, d))
  const leg = g.legs[c.leg]
  out.rankA = leg ? leg.rank : -1
  if (c.kind === "transfer") {
    out.rankB = g.legs[c.leg + 1]?.rank ?? out.rankA
    out.mix = ss(0, 1, c.u)
  } else { out.rankB = out.rankA; out.mix = 0 }

  // Lead light: on the platform late in the descend; a transfer swaps trains (out, then in).
  const transferDip = c.kind === "transfer" ? Math.abs(Math.cos(Math.PI * c.u)) : 1
  out.light.s = at
  out.light.alpha = ss(0.65, 1, d) * transferDip
  out.light.speed = c.kind === "leg" ? legSpeed(c.u) : 0
  out.light.leg = c.kind === "transfer" && c.u > 0.5 ? c.leg + 1 : c.leg
  out.entrance = ss(0.02, 0.3, d) * (1 - ss(0.75, 1, d))
  return out
}

/**
 * Camera params for this frame: the map params blended toward the ride camera by the descend.
 * descend ≥ 1 → exactly the ride camera. The drop: focus to the platform at street level first
 * (screen-space, so the platform glides toward the anchor while the zoom grows), then down to L1.
 */
export function blendRideCamera(map: Readonly<CamParams>, f: Readonly<RideFrame>, out: CamParams): CamParams {
  const c = f.cam, d = f.descend
  if (!f.active) { Object.assign(out, map); return out }
  if (d >= 1) { Object.assign(out, c); return out }
  const wz = ss(0.1, 0.85, d)
  out.zoom = Math.exp(lerp(Math.log(map.zoom), Math.log(c.zoom), wz))
  // xz: the platform's screen offset from the anchor shrinks with w (and with the zoom growth).
  const w = ss(0, 0.6, d), k = (1 - w) * (map.zoom / out.zoom)
  out.fx = c.fx - (c.fx - map.fx) * k
  out.fz = c.fz - (c.fz - map.fz) * k
  // y: up to street level over the platform, then down through the entrance to the tracks.
  out.fy = lerp(lerp(map.fy, f.gap, ss(0, 0.45, d)), c.fy, ss(0.45, 1, d))
  out.pitch = lerp(map.pitch, c.pitch, ss(0.35, 1, d))
  out.yaw = map.yaw + angleDelta(c.yaw, map.yaw) * ss(0.15, 1, d)
  const wa = ss(0, 0.8, d)
  out.ax = lerp(map.ax, c.ax, wa)
  out.ay = lerp(map.ay, c.ay, wa)
  return out
}
