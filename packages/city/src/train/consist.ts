// The subway car and its consist (REALISM RUN lane R4): sizes, the arrival kinematics and where the doors
// are. Pure maths, no three.js (Train.tsx draws it; travel/platform.ts places the platform).
//
// Two real NYCT car families, picked by the route (GTFS route_id):
//   A Division (IRT: 1–7, S 42 St)  R142-like: 51 ft (15.54 m) × 8 ft 9 in (2.67 m), 3 door pairs a side
//   B Division (BMT / IND: the rest) R160-like: 60 ft (18.35 m) × 9 ft 9 in (2.97 m), 4 door pairs a side
// Door openings 50 in (1.27 m) × 76 in (1.93 m); car floor ≈ the platform edge, ~1.1 m above the rail top.
//
// Consist frame ("train-local"): the group sits on the track centre at the rail top with rotation.y =
// platform.heading (so its +X runs along the track and +Z faces the platform, R3's convention). The train
// travels along tau × X (tau = ±1). Along the travel direction u = tau × x, the lead car's nose is at u = 0
// and the cars trail behind it.
//
// Arrival: TrainPose.arrive (linear time from the master timeline) → the consist ARRIVE_M behind its stop at
// 0 and at the stop at 1, with a braking curve (1 − arrive)^BRAKE_EXP: near-constant deceleration that eases
// to zero at the stop (a jerk-limited stop, no snap). 1.9 s is ~5× faster than NYCT's 3 mph/s service
// braking, so the entry speed is cinematic (~20 m/s) while the shape of the stop is a real one.
export type CarFamily = "A" | "B"

export interface CarSpec {
  family: CarFamily
  model: string
  lengthM: number
  widthM: number
  /** Door-pair centres along the car, from its centre (+ = towards its cab end). */
  doors: readonly number[]
  /** The door of the LEAD car that stops at the viewpoint (index into doors). */
  stopDoor: number
}

export const CARS: Readonly<Record<CarFamily, CarSpec>> = {
  A: { family: "A", model: "R142", lengthM: 15.54, widthM: 2.67, doors: [-5.18, 0, 5.18], stopDoor: 1 },
  B: { family: "B", model: "R160", lengthM: 18.35, widthM: 2.97, doors: [-6.88, -2.29, 2.29, 6.88], stopDoor: 2 },
}

/** Heights above the rail top (m), shared by both families (tuning, R4). The car floor (the door sill) is the
 *  platform edge's height (R3's platforms.json railTopBelowFloorM, 1.05 m), so the sill meets the yellow edge. */
export const CAR_Y = {
  skirt: 0.47, floor: 1.05, windowLow: 1.87, windowHigh: 2.72, doorTop: 1.05 + 1.93, eave: 3.22, roof: 3.54,
  signLow: 2.82, signHigh: 3.1, ceiling: 3.1,
} as const

export const DOOR = { widthM: 1.27, slideM: 0.62 } as const

/** Cars per consist (instanced). Only the first two are ever in view from the platform. */
export const CONSIST_CARS = 4
/** Coupled gap between cars (m). */
export const CAR_GAP_M = 0.9
/** How far behind its stop the consist starts (m; out of the resting view, so it never pops in: the camera turns
 *  to the along view over the first 35% of the arrival), and the braking curve's exponent. */
export const ARRIVE_M = 36
export const BRAKE_EXP = 2.2

/** IRT routes are A Division; everything else is B Division. */
export function familyFor(routeId: string): CarFamily {
  return /^(1|2|3|4|5|6|6X|7|7X|GS|S)$/.test(routeId) ? "A" : "B"
}

/** The bullet's letter for a GTFS route_id (6X → 6, GS → S, FX → F). */
export const routeLetter = (routeId: string) => (routeId === "GS" ? "S" : routeId.replace(/X$/, ""))

/** Centre of car i along u (the lead car is 0). */
export const carCentreU = (spec: CarSpec, i: number) => -(spec.lengthM / 2 + i * (spec.lengthM + CAR_GAP_M))

/** u of the stop door (the lead car's stopDoor). */
export const stopDoorU = (spec: CarSpec) => carCentreU(spec, 0) + spec.doors[spec.stopDoor]!

/** Braking: 0 at the start (ARRIVE_M behind the stop), 1 at the stop; velocity → 0 smoothly. */
export function arriveOffset(arrive: number): number {
  const a = Math.min(1, Math.max(0, arrive))
  return -ARRIVE_M * Math.pow(1 - a, BRAKE_EXP)
}
/** Speed at `arrive` in m per unit of arrive (QA: monotone decreasing, 0 at 1). */
export const arriveSpeed = (arrive: number) => ARRIVE_M * BRAKE_EXP * Math.pow(1 - Math.min(1, Math.max(0, arrive)), BRAKE_EXP - 1)

/**
 * Train-local x of the consist origin (the lead nose) so that the stop door ends at train-local doorX,
 * `arrive` of the way in. The group itself is placed at the platform's track centre (Train.tsx).
 */
export function noseX(spec: CarSpec, tau: 1 | -1, doorX: number, arrive: number, stopU: number = stopDoorU(spec)): number {
  return doorX - tau * stopU + tau * arriveOffset(arrive)
}

/** Every door pair's u (centre, along the travel direction from the nose), nearest the nose first. */
export function doorUs(spec: CarSpec): number[] {
  const out: number[] = []
  for (let i = 0; i < CONSIST_CARS; i++) for (const d of spec.doors) out.push(carCentreU(spec, i) + d)
  return out.sort((a, b) => b - a)
}
