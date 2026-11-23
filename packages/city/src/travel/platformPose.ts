// The map ↔ platform pose, the pure half (REALISM RUN lane R4; no three.js, so the app's eager travel module
// can import it). The camera itself is travel/platform.ts.
import type { PlatformPose, ScreenRect, SectionId } from "../types"
import { NAV } from "../constants"

/** The master's ease for the map ↔ platform moves (cubic-bezier): a sine-like in-out, peak speed ~1.6× the
 *  mean, so the entrance and the stairs are seen (S2's .76/.24 ran them past at 3× the mean). Tuning (R4). */
export const PLATFORM_EASE_BEZIER = [0.37, 0, 0.63, 1] as const

/** Where the dive ends on the one camera path s ∈ [0, 1]: NAV.toPlatform.dive / (dive + stairs). */
export const SPLIT = NAV.toPlatform.dive / (NAV.toPlatform.dive + NAV.toPlatform.stairs)
const finite01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
/** The path parameter of a pose: s = dive × SPLIT + stairs × (1 − SPLIT). */
export const pathS = (dive: number, stairs: number) => finite01(dive) * SPLIT + finite01(stairs) * (1 - SPLIT)
/** The inverse: the pose for a path parameter (the app eases s once over both phases, then splits it). */
export function poseAt(s: number, out: PlatformPose = { dive: 0, stairs: 0 }): PlatformPose {
  out.dive = finite01(s / SPLIT)
  out.stairs = finite01((s - SPLIT) / (1 - SPLIT))
  return out
}

/** Extras not in the frozen CityApi yet (docs/handoffs/r4-to-i.md asks Lane I to freeze them). */
export interface CityPlatformExtras {
  /** The doorway: `id`'s platform view inside `rect` (viewport CSS px) over the current one; null ends it. */
  setPlatformClip(id: SectionId | null, rect: ScreenRect | null): void
  /** The open door of the train standing at `id`'s platform, on screen (viewport CSS px); null if none. */
  getTrainDoorRect(id: SectionId): ScreenRect | null
  /** The train's signs: route bullet + destination (GTFS), set before the train arrives. */
  setTrainSign(sign: { routeId: string; color: string; destination: string } | null): void
  /** Where the map ↔ platform camera data came from: "file" (platforms.json), "stub", or null (not yet). */
  platformSource(): "file" | "stub" | null
  /** QA: the platform camera and the train as the scene last drew them. */
  platformStatus(): PlatformStatus
}
export interface PlatformStatus {
  id: SectionId | null; dive: number; stairs: number
  /** Drawn through the platform camera this frame; the eye is below the street. */
  active: boolean; underground: boolean
  eye: [number, number, number] | null
  inset: SectionId | null
  /** The camera the last frame was drawn with: look point, visible height at it (m), angles (rad), vertical fov
   *  (rad; 0 = the orthographic map), the move's perceived progress u and spline parameter s. */
  cam: { lx: number; ly: number; lz: number; h: number; pitch: number; yaw: number; fov: number; u: number; s: number }
  train: { id: SectionId | null; arrive: number; doors: number; routeId: string | null; destination: string | null }
}
export function hasPlatformExtras<T extends object>(api: T | null | undefined): api is T & CityPlatformExtras {
  return !!api && typeof (api as Partial<CityPlatformExtras>).setPlatformClip === "function"
}
