// Platform runtime (lane R3): the one store behind CityApi.getPlatformRect and the active platform.
// Module state (one map per page, like theme.ts): the mounted platform scene registers the camera and canvas
// size it renders with every frame, so rects are measured in the camera that actually draws the platform
// (R4's stairs camera, or the dev route's static one). No React state per frame.
import { Vector3, type Camera } from "three"
import type { PlatformDef, PlatformsData, ScreenRect, SectionId } from "../types"
import { cornersToRect, regionCorners, type PlatformRegion } from "./layout"

export const PLATFORMS_URL = "/data/platforms.json"

interface Runtime {
  data: PlatformsData | null
  loading: Promise<PlatformsData | null> | null
  /** The platform to draw (R4's setPlatformPose / the dev route). null = none (0 draw calls). */
  active: SectionId | null
  /** Set by the mounted platform scene every frame it renders. */
  camera: Camera | null
  size: { width: number; height: number; left: number; top: number }
  /** True once the active platform's geometry is on the GPU (its scene rendered a frame). */
  drawn: boolean
}
const rt: Runtime = { data: null, loading: null, active: null, camera: null, size: { width: 1, height: 1, left: 0, top: 0 }, drawn: false }
const listeners = new Set<() => void>()

export function loadPlatforms(url = PLATFORMS_URL): Promise<PlatformsData | null> {
  if (rt.data) return Promise.resolve(rt.data)
  rt.loading ??= fetch(url)
    .then(r => (r.ok ? (r.json() as Promise<PlatformsData>) : null))
    .then(d => { rt.data = d; for (const fn of listeners) fn(); return d })
    .catch(() => null)
  return rt.loading
}

export function getPlatformDef(id: SectionId): PlatformDef | null {
  return rt.data?.platforms.find(p => p.id === id) ?? null
}

/** Draw `id`'s platform (null: none). R4 calls this when its camera starts down the stairs; the Exit move clears it. */
export function setActivePlatform(id: SectionId | null): void {
  if (rt.active === id) return
  rt.active = id
  rt.drawn = false
  for (const fn of listeners) fn()
}
export function getActivePlatform(): SectionId | null { return rt.active }
export function onPlatformChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Called by the platform scene each frame it draws. */
export function registerPlatformView(camera: Camera, size: Runtime["size"]): void {
  rt.camera = camera
  rt.size = size
  rt.drawn = true
}
export function clearPlatformView(camera: Camera): void {
  if (rt.camera === camera) { rt.camera = null; rt.drawn = false }
}

const v = new Vector3()
const project = (cam: Camera) => (p: [number, number, number]): [number, number, number] | null => {
  v.set(p[0], p[1], p[2])
  // Behind the camera: no rect (a perspective projection would mirror it).
  const local = v.clone().applyMatrix4(cam.matrixWorldInverse)
  if (local.z > -0.05) return null
  v.project(cam)
  return [v.x, v.y, v.z]
}

/** CityApi.getPlatformRect: the region's screen rect (viewport CSS px) in the camera that draws `id`'s platform,
 *  or null when that platform isn't the one on screen. */
export function platformRect(id: SectionId, region: PlatformRegion): ScreenRect | null {
  if (rt.active !== id || !rt.drawn || !rt.camera) return null
  const def = getPlatformDef(id)
  if (!def) return null
  const aspect = rt.size.width / Math.max(1, rt.size.height)
  return cornersToRect(regionCorners(def, region, aspect), project(rt.camera), rt.size)
}
