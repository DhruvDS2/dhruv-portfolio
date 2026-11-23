// Crown glow occluders (C3). The glow source (CrownGlow.tsx) is drawn into its own small render
// target, with its own depth, BEFORE the city's frame, so the canvas is never copied or re-opened
// mid-frame. What can hide a crown there: the landmark models themselves (drawn whole, unlit parts
// black) and any building whose roof is at least as high as the lowest glowing light, since the
// camera always looks down (pitch < 0): a line of sight only rises toward the camera, so an
// occluder must stand taller than the lit point it hides.
//
// These are the same city.bin boxes CityBuildings draws (T(cx, 0, cz) · R_y(angle) · S(w, h, d),
// the same rise), as one merged mesh, black, depth only. Records replaced by a model are skipped.
import * as THREE from "three"
import type { CityData } from "../../loaders"
import type { LandmarkScene } from "./sites"

const F_CX = 0, F_CZ = 1, F_W = 2, F_D = 3, F_ANGLE = 4, F_H = 5, F_DELAY = 6

/** Box faces (no bottom) as [corner index…] over corners 0–3 at the base, 4–7 at the top. */
const FACES = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7]]

/** Merged occluder boxes for every record with roof ≥ `minM` (null if there are none). */
export function occluderGeometry(city: CityData, scene: LandmarkScene, minM: number): THREE.BufferGeometry | null {
  const { count, data } = city
  const stride = count > 0 ? data.length / count : 8
  const pos: number[] = [], rise: number[] = []
  for (let i = 0; i < count; i++) {
    const o = i * stride
    const h = data[o + F_H]
    if (h < minM || scene.hidden[i]) continue
    const cx = data[o + F_CX], cz = data[o + F_CZ], hw = data[o + F_W] / 2, hd = data[o + F_D] / 2
    const c = Math.cos(data[o + F_ANGLE]), s = Math.sin(data[o + F_ANGLE])
    // three's rotation.y = angle: local (x, z) → (x·c + z·s, −x·s + z·c), as in shaders/buildings.ts.
    const base = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c])
    const corner = (k: number) => [base[k % 4][0], k < 4 ? 0 : 1, base[k % 4][1]] // y: 0 base, 1 roof (× h in the shader)
    for (const [a, b, cc, d] of FACES) for (const k of [a, b, cc, a, cc, d]) {
      pos.push(...corner(k))
      rise.push(h, data[o + F_DELAY])
    }
  }
  if (pos.length === 0) return null
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute("aRise", new THREE.Float32BufferAttribute(rise, 2))
  return geo
}

/** Depth-only (black) occluder material on the landmark rise clock (shares uRise / uVScale). */
export function occluderMaterial(uniforms: { uRise: THREE.IUniform<number>; uVScale: THREE.IUniform<number> }) {
  return new THREE.ShaderMaterial({
    uniforms: { uRise: uniforms.uRise, uVScale: uniforms.uVScale },
    vertexShader: /* glsl */ `
      attribute vec2 aRise; // roof metres, rise delay (city.bin)
      uniform float uRise;
      uniform float uVScale;
      void main() {
        float progress = clamp((uRise - aRise.y * 0.6) / 0.4, 0.0, 1.0); // = CityBuildings' rise
        float eased = 1.0 - pow(1.0 - progress, 3.0);
        vec3 p = vec3(position.x, position.y * aRise.x * uVScale * eased, position.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }`,
    side: THREE.DoubleSide,
  })
}
