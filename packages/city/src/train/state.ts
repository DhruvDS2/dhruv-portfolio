// The train's state (REALISM RUN lane R4): CityApi.setTrainPose(id, { arrive, doors }) and the sign. Refs
// only: the master timeline writes, Train.tsx reads per frame. Pose 0/0 = no train (0 draw calls).
import type { ScreenRect, SectionId, TrainPose } from "../types"
import { CAR_Y, CARS, DOOR, doorUs, familyFor, noseX, type CarSpec } from "./consist"
import { platformRectOf, toWorld, type PlatformGeo, type PlatformState } from "../travel/platform"
import { platformEstablishingView, stairFootLocal } from "../platform/layout"

export interface TrainSign { routeId: string; color: string; destination: string }

export interface TrainState {
  id: SectionId | null
  arrive: number
  doors: number
  sign: TrainSign | null
  /** Bumped when the sign changes (Train.tsx re-renders its text only then). */
  version: number
  listeners: Set<() => void>
  invalidate: (() => void) | null
}

export const createTrainState = (): TrainState => ({
  id: null, arrive: 0, doors: 0, sign: null, version: 0, listeners: new Set(), invalidate: null,
})

const finite01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

export function setTrainPose(s: TrainState, id: SectionId, pose: Readonly<TrainPose>) {
  s.arrive = finite01(pose.arrive)
  s.doors = finite01(pose.doors)
  s.id = s.arrive > 0 || s.doors > 0 ? id : null
  s.invalidate?.()
}

export function setTrainSign(s: TrainState, sign: TrainSign | null) {
  const same = s.sign && sign && s.sign.routeId === sign.routeId && s.sign.color === sign.color && s.sign.destination === sign.destination
  if (same || (!s.sign && !sign)) return
  s.sign = sign ? { ...sign } : null
  s.version++
  for (const fn of s.listeners) fn()
  s.invalidate?.()
}

/** The car family for the current sign (A Division R142 / B Division R160). */
export const specFor = (s: TrainState): CarSpec => CARS[familyFor(s.sign?.routeId ?? "1")]

/** Where the train stops on platform g: platform-local x of the stop door, the travel direction, the car face z.
 *  The stop door sits where the centre of lane R3's along view (platformEstablishingView: the platform photo's
 *  3/4 view down the platform, the camera's framing during the train) meets the car side, so the doorway grows
 *  from the middle of the frame on desktop and phone alike. The train comes from the end that view looks down
 *  (away from the stairs, R3's foot.dir) and runs the other way, its cab towards the camera. */
export function trainStop(g: PlatformGeo, spec: CarSpec) {
  const face = g.trackZ + spec.widthM / 2
  const tau = (-(stairFootLocal(g.def).dir || g.sigma)) as 1 | -1
  const v = platformEstablishingView(g.def, 1.6)
  const loc = (p: readonly number[]) => {
    const dx = p[0]! - g.origin[0], dz = p[2]! - g.origin[2]
    return { x: dx * g.ex[0] + dz * g.ex[1], z: dx * g.ez[0] + dz * g.ez[1] }
  }
  const a = loc(v.position), b = loc(v.target)
  const t = Math.abs(b.z - a.z) > 1e-6 ? (face - a.z) / (b.z - a.z) : 0
  const doorX = a.x + (b.x - a.x) * t
  // The door that stops there: the first one far enough back that the cab has passed the camera (the car side
  // then runs from the frame's edge to the vanishing point: the platform photo's composition, ~40% of the frame).
  const ahead = (doorX - a.x) * -tau // the camera → door distance along the platform
  const stopU = doorUs(spec).find(u => -u >= ahead + PASS_M) ?? doorUs(spec)[doorUs(spec).length - 1]!
  return { doorX, tau, face, stopU }
}
/** How far the stopped cab stands past the camera (m). */
const PASS_M = 2.5

/** Platform-local x of the lead nose for `arrive` (see consist.ts noseX). */
export function trainNoseX(g: PlatformGeo, spec: CarSpec, arrive: number) {
  const st = trainStop(g, spec)
  return noseX(spec, st.tau, st.doorX, arrive, st.stopU)
}

/**
 * The stop door's opening on screen (viewport CSS px) through the platform camera: where the next platform
 * grows from (lib/travel.ts doorway). null unless the train is at `id` and the platform camera is live.
 */
export function trainDoorRect(t: TrainState, p: PlatformState, id: SectionId): ScreenRect | null {
  const g = p.geo.get(id)
  if (!g || t.id !== id || !p.active || p.id !== id) return null
  const spec = specFor(t)
  const st = trainStop(g, spec)
  const x = trainNoseX(g, spec, t.arrive) + st.tau * st.stopU
  const rail = g.railY - g.origin[1]
  const hd = DOOR.widthM / 2
  const pts: [number, number, number][] = []
  for (const dx of [-hd, hd]) for (const y of [CAR_Y.floor, CAR_Y.doorTop]) pts.push(toWorld(g, x + dx, rail + y, st.face))
  return platformRectOf(p, pts)
}
