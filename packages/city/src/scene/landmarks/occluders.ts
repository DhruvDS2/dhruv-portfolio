// Crown glow occluders (C3). The glow source (CrownGlow.tsx) is drawn into its own small render
// target, with its own depth, so the canvas is never copied or re-opened mid-frame. What can hide a
// crown there: the landmark models themselves (drawn whole, unlit parts black) and any building
// whose roof is at least as high as the lowest glowing light, since the camera always looks down
// (pitch < 0): a line of sight only rises toward the camera, so an occluder must stand taller than
// the lit point it hides.
//
// These are the same city.bin boxes CityBuildings draws (T(cx, 0, cz) · R_y(angle) · S(w, h, d),
// the same rise), written in the landmark mesh's own vertex layout (position in real metres, aSite =
// origin, roof, rise delay; light slot 0 = black in the glow source), so they join the glow-source
// geometry and the whole source is ONE draw call. Records replaced by a model are skipped.
import type { CityData } from "../../loaders"
import type { LandmarkScene } from "./sites"
import { PART } from "./mesh"

const F_CX = 0, F_CZ = 1, F_W = 2, F_D = 3, F_ANGLE = 4, F_H = 5, F_DELAY = 6

/** Box faces (no bottom) over corners 0–3 at the base, 4–7 at the top. */
const FACES = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]

export interface OccluderArrays {
  position: Float32Array
  normal: Float32Array
  face: Float32Array
  site: Float32Array
  style: Float32Array
}

/** Every record with roof ≥ `minM`, as landmark-layout triangles (null if there are none). */
export function occluderArrays(city: CityData, scene: LandmarkScene, minM: number): OccluderArrays | null {
  const { count, data } = city
  const stride = count > 0 ? data.length / count : 8
  const pos: number[] = [], site: number[] = []
  for (let i = 0; i < count; i++) {
    const o = i * stride
    const h = data[o + F_H]
    if (h < minM || scene.hidden[i]) continue
    const cx = data[o + F_CX], cz = data[o + F_CZ], hw = data[o + F_W] / 2, hd = data[o + F_D] / 2
    const c = Math.cos(data[o + F_ANGLE]), s = Math.sin(data[o + F_ANGLE])
    // three's rotation.y = angle: local (x, z) → (x·c + z·s, −x·s + z·c), as in shaders/buildings.ts.
    const base = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c])
    for (const [a, b, cc, d] of FACES) for (const k of [a, b, cc, a, cc, d]) {
      pos.push(base[k % 4][0], k < 4 ? 0 : h, base[k % 4][1])
      site.push(cx, cz, h, data[o + F_DELAY])
    }
  }
  const n = pos.length / 3
  if (n === 0) return null
  const normal = new Float32Array(n * 3)
  for (let v = 0; v < n; v++) normal[v * 3 + 1] = 1 // unused: the glow source draws them black
  const style = new Float32Array(n * 2)
  for (let v = 0; v < n; v++) style[v * 2 + 1] = PART.body // model 0, slot 0: black, never lit
  return { position: new Float32Array(pos), normal, face: new Float32Array(n * 3), site: new Float32Array(site), style }
}
