// Ride schedule (lane T2, docs/RIDE-RUN.md): the phase durations T4 puts on the ONE master
// timeline, and the map from a 0..1 `ride` progress to (leg, metres). Pure, no three.js.
//
//   descend   RIDE.descend (0.5 s), phones too.
//   moving    linear in TravelPath.lengthM between the shortest and longest of the 30 section pairs
//             (TravelIndex.range), clamped to [RIDE.rideMin, RIDE.rideMax], × RIDE.mobileScale on
//             phones (< TRANSITION.phoneBreakpointPx). Split across the legs by their lengthM.
//   transfers RIDE.transferPause (0.15 s) between consecutive legs, not scaled on phones.
//   ride      moving + transfers: the RIDE phase. T4 tweens `ride` 0 → 1 over `schedule.ride`
//             seconds with ease "none": the train's own speed profile (accelerate out of each stop,
//             brake into the next) is built into rideCursor(), so a global ease would only stretch
//             the transfer pauses.
import type { TravelPath } from "../types"
import { RIDE } from "../constants"
import type { TravelRange } from "./data"

export interface RideLegTiming {
  leg: number
  /** Seconds from the start of the RIDE phase (not counting the descend). */
  t0: number; t1: number
  /** The same window as `ride` progress fractions (0..1). */
  r0: number; r1: number
  lengthM: number
}
export interface RideTransferTiming {
  /** Leaves leg `from` (= to − 1) for leg `to`. */
  from: number; to: number
  t0: number; t1: number
  r0: number; r1: number
}
export interface RideSchedule {
  phone: boolean
  /** Seconds: the DESCEND phase. */
  descend: number
  /** Seconds: the whole RIDE phase (moving + transfer pauses). */
  ride: number
  /** Seconds: descend + ride. */
  total: number
  /** Seconds spent moving (the clamped, phone-scaled distance part). */
  moving: number
  transfers: number
  legs: RideLegTiming[]
  pauses: RideTransferTiming[]
}

export interface RideScheduleOptions {
  phone?: boolean
  /** Shortest / longest of the 30 pairs: TravelIndex.range (loadTravel()). */
  range: TravelRange
  /** Default true: the camera maps `ride` with this schedule from now on (scheduleFor). */
  remember?: boolean
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

/** Seconds of movement for a trip of `lengthM` (before the phone scale). */
export function movingSeconds(lengthM: number, range: TravelRange): number {
  const span = range.maxM - range.minM
  const t = span > 0 ? (lengthM - range.minM) / span : 0
  return clamp(RIDE.rideMin + t * (RIDE.rideMax - RIDE.rideMin), RIDE.rideMin, RIDE.rideMax)
}

// The last schedule computed for each path, so the camera maps `ride` with exactly the numbers the
// timeline was built from (same phone flag), even if its own viewport test would disagree.
const lastSchedule = new WeakMap<TravelPath, RideSchedule>()
export function scheduleFor(path: TravelPath): RideSchedule | undefined {
  return lastSchedule.get(path)
}

export function rideSchedule(path: TravelPath, opts: RideScheduleOptions): RideSchedule {
  const phone = !!opts.phone
  const moving = movingSeconds(path.lengthM, opts.range) * (phone ? RIDE.mobileScale : 1)
  const transfers = Math.max(0, path.legs.length - 1)
  const ride = moving + transfers * RIDE.transferPause
  const totalM = path.legs.reduce((a, l) => a + l.lengthM, 0) || 1
  const legs: RideLegTiming[] = []
  const pauses: RideTransferTiming[] = []
  let t = 0
  path.legs.forEach((l, i) => {
    if (i > 0) {
      pauses.push({ from: i - 1, to: i, t0: t, t1: t + RIDE.transferPause, r0: 0, r1: 0 })
      t += RIDE.transferPause
    }
    const dt = (moving * l.lengthM) / totalM
    legs.push({ leg: i, t0: t, t1: t + dt, r0: 0, r1: 0, lengthM: l.lengthM })
    t += dt
  })
  const frac = (s: number) => (ride > 0 ? s / ride : 0)
  for (const w of [...legs, ...pauses]) { w.r0 = frac(w.t0); w.r1 = frac(w.t1) }
  if (legs.length) legs[legs.length - 1].r1 = 1 // no float gap at the very end
  const out: RideSchedule = { phone, descend: RIDE.descend, ride, total: RIDE.descend + ride, moving, transfers, legs, pauses }
  if (opts.remember !== false) lastSchedule.set(path, out)
  return out
}

// ── ride progress → where the train is ───────────────────────────────────────

/** Share of a leg's time spent accelerating (and, at the other end, braking): a trapezoid speed profile. */
export const ACCEL_SHARE = 0.25
const VMAX = 1 / (1 - ACCEL_SHARE) // peak speed / average speed

/** Distance fraction (0..1) of a leg after time fraction u. Starts and ends at rest. */
export function legProfile(u: number): number {
  const a = ACCEL_SHARE
  u = clamp(u, 0, 1)
  if (u < a) return (0.5 * VMAX * u * u) / a
  if (u > 1 - a) return 1 - (0.5 * VMAX * (1 - u) * (1 - u)) / a
  return 0.5 * VMAX * a + VMAX * (u - a)
}
/** Speed at time fraction u, as a share of the leg's peak speed (0..1). */
export function legSpeed(u: number): number {
  const a = ACCEL_SHARE
  u = clamp(u, 0, 1)
  return u < a ? u / a : u > 1 - a ? (1 - u) / a : 1
}

export interface RideCursor {
  /** "leg": riding leg `leg`; "transfer": between leg `leg` and leg `leg + 1`. */
  kind: "leg" | "transfer"
  leg: number
  /** Time fraction inside the leg or the transfer (0..1). */
  u: number
  /** Leg: distance fraction along it (legProfile(u)); transfer: 1 (still at the end of `leg`). */
  dist: number
  /** Real metres along the leg (dist × TravelLeg.lengthM), comparable with TravelLeg.stationM. */
  legM: number
}

/** Where the train is at ride progress `ride` (0..1). */
export function rideCursor(s: RideSchedule, ride: number, path?: TravelPath): RideCursor {
  const r = clamp(ride, 0, 1)
  for (const p of s.pauses) {
    if (r > p.r0 && r < p.r1) {
      const lenM = path?.legs[p.from].lengthM ?? s.legs[p.from].lengthM
      return { kind: "transfer", leg: p.from, u: (r - p.r0) / (p.r1 - p.r0), dist: 1, legM: lenM }
    }
  }
  let k = 0
  while (k < s.legs.length - 1 && r >= s.legs[k].r1) k++
  const w = s.legs[k]
  const u = w.r1 > w.r0 ? clamp((r - w.r0) / (w.r1 - w.r0), 0, 1) : r >= w.r1 ? 1 : 0
  const dist = legProfile(u)
  return { kind: "leg", leg: k, u, dist, legM: dist * w.lengthM }
}

/**
 * The next stop at ride progress `ride` (for the HUD, T3): the first station on the current leg
 * strictly ahead of the train, or the next leg's first stop during a transfer. null at the end.
 */
export function nextStop(s: RideSchedule, path: TravelPath, ride: number): { leg: number; index: number; name: string } | null {
  const c = rideCursor(s, ride, path)
  if (c.kind === "transfer") {
    const l = path.legs[c.leg + 1]
    return l ? { leg: c.leg + 1, index: 0, name: l.stationNames[0] } : null
  }
  const l = path.legs[c.leg]
  for (let i = 0; i < l.stationM.length; i++) if (l.stationM[i] > c.legM + 0.5) return { leg: c.leg, index: i, name: l.stationNames[i] }
  return c.leg + 1 < path.legs.length ? { leg: c.leg + 1, index: 0, name: path.legs[c.leg + 1].stationNames[0] } : null
}
