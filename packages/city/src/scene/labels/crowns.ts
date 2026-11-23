// Lit landmark crowns on screen (REALISM RUN, lane R1): obstacles for the map UI, so no label or zone slab sits on
// a lit crown (C3's open issue: the About slab over the Empire State's crown at the desktop overview).
//
// LandmarkModels publishes, every frame, the canvas box (CSS px, y DOWN, like the zone slabs' boxes in
// zones/state.ts) of each lit landmark's lights (ModelSpec.lights: crowns, spires, lit tops) with a small pad.
// Readers (no three.js needed):
//   import { crownObstacles } from "../scene/labels/crowns"
//   for (const b of crownObstacles(scene)) if (hit(slabBox, b, 0)) return false   // zones/state.ts fits()
// REQUESTED (docs/handoffs/r1-to-i.md): that one line in zones/state.ts `fits()` (Lane E's file).
export type CrownBox = [x0: number, y0: number, x1: number, y1: number]

const stores = new WeakMap<object, CrownBox[]>()

/** The crowns' boxes this frame (empty until the landmark models are on screen). */
export function crownObstacles(scene: object): readonly CrownBox[] {
  return stores.get(scene) ?? []
}

/** LandmarkModels: replace this frame's boxes (the array is reused). */
export function crownStore(scene: object): CrownBox[] {
  let s = stores.get(scene)
  if (!s) stores.set(scene, (s = []))
  return s
}

/** Pad (CSS px) around each crown box. */
export const CROWN_PAD_PX = 4
