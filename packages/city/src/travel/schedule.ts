// Trip schedule (lane C4, docs/CITY-FINAL-RUN.md decision 4; built on T2's ride schedule): the
// segment durations the app puts on the ONE master timeline, and the map from a 0..1 `ride` progress
// to (leg, metres). Pure, no three.js.
//
//   separate  TRAVEL.separate (1.1 s): the city lifts off the subway slab, the camera eases to the side.
//   ride      linear in TravelPath.lengthM between the shortest and longest of the 30 section pairs
//             (TravelIndex.range), clamped to [TRAVEL.rideMin, TRAVEL.rideMax], × TRAVEL.phoneScale on
//             phones (< TRANSITION.phoneBreakpointPx). The transfer pauses (RIDE.transferPause each,
//             never more than a quarter of the ride in all) are carved out of it, the rest is split
//             across the legs by their lengthM. The app tweens `ride` 0 → 1 with ease "none": the
//             train's speed profile (accelerate out of each stop, brake into the next) is in rideCursor().
//   rejoin    TRAVEL.rejoin (1.4 s): the city lowers, the camera swoops to the destination's street.
import type { TravelPath } from "../types"
import { RIDE, TRAVEL } from "../constants"
import type { TravelRange } from "./data"

export interface RideLegTiming {
  leg: number
  /** Seconds from the start of the RIDE segment. */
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
export interface TripSchedule {
  phone: boolean
  /** Seconds: the SEPARATE segment. */
  separate: number
  /** Seconds: the whole RIDE segment (moving + transfer pauses). */
  ride: number
  /** Seconds: the REJOIN + SWOOP segment. */
  rejoin: number
  /** Seconds: separate + ride + rejoin. */
  total: number
  /** Seconds spent moving (the ride minus the pauses). */
  moving: number
  transfers: number
  /** Seconds per transfer pause. */
  pause: number
  legs: RideLegTiming[]
  pauses: RideTransferTiming[]
}

export interface TripScheduleOptions {
  phone?: boolean
  /** Shortest / longest of the 30 pairs: TravelIndex.range (loadTravel()). */
  range: TravelRange
  /** Default true: the scene maps `ride` with this schedule from now on (scheduleFor). */
  remember?: boolean
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
/** At most this share of the ride is transfer pauses. */
const MAX_PAUSE_SHARE = 0.25

/** Seconds of RIDE for a trip of `lengthM` (before the phone scale). */
export function rideSeconds(lengthM: number, range: TravelRange): number {
  const span = range.maxM - range.minM
  const t = span > 0 ? (lengthM - range.minM) / span : 0
  return clamp(TRAVEL.rideMin + t * (TRAVEL.rideMax - TRAVEL.rideMin), TRAVEL.rideMin, TRAVEL.rideMax)
}

// The last schedule computed for each path, so the scene maps `ride` with exactly the numbers the
// timeline was built from (same phone flag), even if its own viewport test would disagree.
const lastSchedule = new WeakMap<TravelPath, TripSchedule>()
export function scheduleFor(path: TravelPath): TripSchedule | undefined {
  return lastSchedule.get(path)
}

export function tripSchedule(path: TravelPath, opts: TripScheduleOptions): TripSchedule {
  const phone = !!opts.phone
  const ride = rideSeconds(path.lengthM, opts.range) * (phone ? TRAVEL.phoneScale : 1)
  const transfers = Math.max(0, path.legs.length - 1)
  const pause = transfers ? Math.min(RIDE.transferPause, (MAX_PAUSE_SHARE * ride) / transfers) : 0
  const moving = ride - transfers * pause
  const totalM = path.legs.reduce((a, l) => a + l.lengthM, 0) || 1
  const legs: RideLegTiming[] = []
  const pauses: RideTransferTiming[] = []
  let t = 0
  path.legs.forEach((l, i) => {
    if (i > 0) {
      pauses.push({ from: i - 1, to: i, t0: t, t1: t + pause, r0: 0, r1: 0 })
      t += pause
    }
    const dt = (moving * l.lengthM) / totalM
    legs.push({ leg: i, t0: t, t1: t + dt, r0: 0, r1: 0, lengthM: l.lengthM })
    t += dt
  })
  const frac = (s: number) => (ride > 0 ? s / ride : 0)
  for (const w of [...legs, ...pauses]) { w.r0 = frac(w.t0); w.r1 = frac(w.t1) }
  if (legs.length) legs[legs.length - 1].r1 = 1 // no float gap at the very end
  const out: TripSchedule = {
    phone, separate: TRAVEL.separate, ride, rejoin: TRAVEL.rejoin, total: TRAVEL.separate + ride + TRAVEL.rejoin,
    moving, transfers, pause, legs, pauses,
  }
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
export function rideCursor(s: Pick<TripSchedule, "legs" | "pauses">, ride: number, path?: TravelPath): RideCursor {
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
 * The next stop at ride progress `ride`: the first station on the current leg strictly ahead of the
 * train, or the next leg's first stop during a transfer. null at the end.
 */
export function nextStop(s: Pick<TripSchedule, "legs" | "pauses">, path: TravelPath, ride: number): { leg: number; index: number; name: string } | null {
  const c = rideCursor(s, ride, path)
  if (c.kind === "transfer") {
    const l = path.legs[c.leg + 1]
    return l ? { leg: c.leg + 1, index: 0, name: l.stationNames[0] } : null
  }
  const l = path.legs[c.leg]
  for (let i = 0; i < l.stationM.length; i++) if (l.stationM[i] > c.legM + 0.5) return { leg: c.leg, index: i, name: l.stationNames[i] }
  return c.leg + 1 < path.legs.length ? { leg: c.leg + 1, index: 0, name: path.legs[c.leg + 1].stationNames[0] } : null
}
