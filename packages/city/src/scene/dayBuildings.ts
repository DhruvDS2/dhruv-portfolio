// Day/night material split for the buildings (REALISM RUN decision 70; R1 owns this hook, R2 the day look).
//
// R1 owns the NIGHT building material (shaders/buildings.ts + windows.ts) and Buildings.tsx. Lane R2 owns a
// separate DAY PBR material in scene/day/*. Buildings.tsx swaps its meshes to that material while the theme
// is day (themeUniforms.uDay ≥ DAY_SWAP_AT) and back to the night material otherwise, with no rebuild:
// the instanced geometry (aBox, aMeta, aHidden, aZone, tiles) stays the same.
//
// How R2 plugs in (no file shared with R1, so no merge conflict):
//   // scene/day/buildings.ts (R2)
//   import { registerDayBuildingsMaterial } from "../dayBuildings"
//   registerDayBuildingsMaterial(ctx => ({ material: myPbrMaterial(ctx), depthMaterial, castShadow: true, receiveShadow: true }))
//   … imported (for its side effect) by any module R2 mounts from City.tsx (its own mount line).
// Until something registers, createDayBuildingsMaterial() returns null and the night material keeps drawing
// by day too (with its THEME.light tones, exactly as before the split).
//
// The context hands R2 everything needed to place the boxes the same way the night shader does: the
// shared uniforms object (uRise, uVScale, uHideReplaced, uP90, uLightXZ, uDay, fog …; the SAME objects, so
// the rise, the vertical scale and the landmark hiding stay in sync) and the night vertex shader as a
// reference for the placement maths (T(cx, 0, cz) · R_y(angle) · S(w, h·vs·rise, d), from aBox / aMeta).
import type * as THREE from "three"
import type { CityData } from "../loaders"

/** uDay at and above which the day material (if any) draws. The theme switch is instant (0 ↔ 1). */
export const DAY_SWAP_AT = 0.5

export interface DayBuildingsContext {
  city: CityData
  /** The night material's uniforms (shared objects; read them, don't replace them). */
  uniforms: Record<string, THREE.IUniform>
  /** The night vertex shader (scene/shaders/buildings.ts): the placement reference. */
  vertexShader: string
}

export interface DayBuildingsMaterial {
  material: THREE.Material
  /** Shadow-map depth material with the same placement (mesh.customDepthMaterial), if it casts shadows. */
  depthMaterial?: THREE.Material
  castShadow?: boolean
  receiveShadow?: boolean
  dispose?: () => void
}

export type DayBuildingsFactory = (ctx: DayBuildingsContext) => DayBuildingsMaterial | null

let factory: DayBuildingsFactory | null = null
const listeners = new Set<() => void>()

/** R2: register the day material factory (call once, at module load of scene/day/*). */
export function registerDayBuildingsMaterial(f: DayBuildingsFactory | null): void {
  factory = f
  for (const fn of listeners) fn()
}

/** The day material for these buildings, or null (no day material registered yet: keep the night one). */
export function createDayBuildingsMaterial(ctx: DayBuildingsContext): DayBuildingsMaterial | null {
  return factory ? factory(ctx) : null
}

/** Buildings.tsx: re-check when a factory registers after the buildings mounted. */
export function onDayBuildingsFactory(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
