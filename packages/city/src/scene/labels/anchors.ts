// Where each landmark's marker sits (v1 part 5). Positions and heights come from LANDMARKS
// (data/landmarks.ts; part 3 corrects some coordinates there), projected with the shared
// projection. The marker sits on the roof: max(LANDMARKS heightM, the tallest city.bin box
// containing the point) × verticalScale, so it never ends up inside a building whose roof
// data is taller than the brief's height. heightM 0 (Times Square, "marker only") = street level.
import type { LandmarkDef } from "../../types"
import type { CityData } from "../../loaders"
import { CTY2_FIELD } from "../../workers/parse"
import { project } from "../../projection"
import { UNITS_PER_METRE } from "../../constants"
import { LANDMARK_LABELS, YOU_ARE_HERE_ID } from "./config"

export interface LabelSpec {
  id: string
  text: string
  tier: 1 | 2
  x: number         // scene units, street layer (L2) local
  z: number
  topM: number      // roof height in metres (0 = street level)
  pulse: boolean    // carries the "you are here" ring
}

export function labelSpecs(landmarks: readonly LandmarkDef[], city: CityData | null): LabelSpec[] {
  const byId = new Map(landmarks.map(l => [l.id, l]))
  const listed = new Set(LANDMARK_LABELS.map(l => l.id))
  const order = [
    ...LANDMARK_LABELS.flatMap(l => {
      const lm = byId.get(l.id)
      return lm ? [{ lm, text: l.text, tier: l.tier }] : []
    }),
    ...landmarks.filter(l => !listed.has(l.id)).map(lm => ({ lm, text: lm.name, tier: lm.tier })),
  ]
  return order.map(({ lm, text, tier }) => {
    const [x, z] = project(lm.lon, lm.lat)
    const ground = !(lm.heightM > 0)
    return {
      id: lm.id, text, tier, x, z,
      topM: ground ? 0 : Math.max(lm.heightM, city ? roofFor(city, lm, x, z) : 0),
      pulse: lm.id === YOU_ARE_HERE_ID,
    }
  })
}

/** Marker anchor (L2-local) for a spec at the given vertical scale. */
export function anchorY(spec: LabelSpec, verticalScale: number) {
  return spec.topM * verticalScale * UNITS_PER_METRE
}

// The loader worker already computed the roof under each LANDMARKS entry (CityData.derived,
// part 6): use it when this is the same landmark at the same point, else scan here.
function roofFor(city: CityData, lm: LandmarkDef, x: number, z: number) {
  const r = city.derived?.roofs[lm.id]
  return r && r.lat === lm.lat && r.lon === lm.lon ? r.roofM : roofAt(city, x, z)
}

// Tallest record whose oriented box contains (x, z), in metres; 0 if none. Same box test as
// stats.mjs (rotation.y = angle; world→local rotates by −angle).
export function roofAt(city: CityData, x: number, z: number) {
  const { count, stride, data } = city
  const F = CTY2_FIELD
  let best = 0
  for (let i = 0; i < count; i++) {
    const o = i * stride
    const dx = x - data[o + F.cx], dz = z - data[o + F.cz]
    if (Math.abs(dx) > 400 || Math.abs(dz) > 400) continue
    const a = data[o + F.angle], ca = Math.cos(a), sa = Math.sin(a)
    const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca
    if (Math.abs(lx) <= data[o + F.w] / 2 && Math.abs(lz) <= data[o + F.d] / 2) best = Math.max(best, data[o + F.h])
  }
  return best
}
