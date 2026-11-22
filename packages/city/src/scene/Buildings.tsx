"use client"
import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import type { CityData } from "../loaders"
import { CAMERA, COLORS, INTRO, UNITS_PER_METRE, VERTICAL } from "../constants"
import { buildingsFragmentShader, buildingsVertexShader } from "./shaders/buildings"
import { createWindowUniforms, updateWindowUniforms } from "./shaders/windows"
import { landmarkScene } from "./landmarks/sites"

// CTY2 field order: cx, cz, w, d, angle, h, delay (+ optional extra fields later).
const F_CX = 0, F_CZ = 1, F_W = 2, F_D = 3, F_ANGLE = 4, F_H = 5, F_DELAY = 6

// A design token as a uniform holding its sRGB components (written to the screen as-is).
function srgb(hex: string) {
  return new THREE.Color(hex).convertLinearToSRGB()
}

// Height at percentile p (0..1) of the stored heights. Computed from the data at
// geometry build time, never hardcoded.
export function percentile(values: Float32Array, p: number) {
  if (values.length === 0) return 1
  const sorted = values.slice().sort()
  return sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))]
}
/** 255 for outer-borough records (CTY2 field 8 ≠ 1), 0 for Manhattan; all 0 for 7-field files.
 *  Shared with landmarks/LandmarkModels so both meshes light from Manhattan's grid and p90. */
export function outerMask(city: CityData): Uint8Array {
  const outer = new Uint8Array(city.count)
  if (city.borough) for (let i = 0; i < city.count; i++) outer[i] = city.borough[i] !== 1 ? 255 : 0
  return outer
}

// Side-light direction in world xz, derived from the data and the base camera yaw:
//  1. The dominant footprint orientation (area-weighted axial mean of the rotations,
//     mod 90°): the street grid. Manhattan's comes out near -28°.
//  2. Of a grid-aligned box's four side normals, `front` faces the camera most and
//     `side` is the other visible one.
//  3. The light sits halfway between `side` and the face opposite `front`, so the two
//     visible faces get opposite tones with margin: the big camera-facing front is the
//     darker sideB (tops stand out against it, as in the groma blocks) and the narrow
//     oblique face is sideA, a lighter rim that separates a tower from the facades
//     behind it. With the base yaw (-32°) nearly along Manhattan's avenues (~-28°),
//     that oblique face is thin at the default view.
export function sideLight(data: Float32Array, count: number, stride: number, outer?: Uint8Array) {
  let c = 0, s = 0
  for (let i = 0; i < count; i++) {
    if (outer?.[i]) continue // Manhattan's grid only (outer-borough scenery, v1 part 5)
    const o = i * stride
    const area = data[o + F_W] * data[o + F_D]
    const a = data[o + F_ANGLE]
    c += area * Math.cos(4 * a)
    s += area * Math.sin(4 * a)
  }
  const grid = Math.atan2(s, c) / 4
  const yaw = CAMERA.yawDeg * (Math.PI / 180)
  const toCamera = new THREE.Vector2(Math.sin(yaw), Math.cos(yaw))
  // rotation.y = t maps local +x to world (cos t, -sin t); k·90° covers all four sides.
  const normals = [0, 1, 2, 3].map(k => {
    const t = grid + (k * Math.PI) / 2
    return new THREE.Vector2(Math.cos(t), -Math.sin(t))
  })
  let f = 0
  for (let k = 1; k < 4; k++) if (normals[k].dot(toCamera) > normals[f].dot(toCamera)) f = k
  const left = normals[(f + 3) % 4], right = normals[(f + 1) % 4]
  const side = left.dot(toCamera) >= right.dot(toCamera) ? left : right
  return side.clone().sub(normals[f]).normalize()
}

// One InstancedMesh for every building: a single draw call.
// Drawn height = stored height × verticalScale × UNITS_PER_METRE (contract §2.4: metres).
// Note: the instance matrices carry no height (y scale 1), so a future raycast against
// this mesh must scale by the same factor.
//
// Window lights (v1 part 2, shaders/windows.ts) are part of this shader: no extra draw
// call. Hook for part 5: the instanced `aOuter` attribute (0 = Manhattan, 1 = outer
// borough → WINDOWS.outerDensity). It is all zeros until city.bin carries a borough code.
export function CityBuildings({
  city,
  reducedMotion = false,
  verticalScale = VERTICAL.scaleDefault,
}: {
  city: CityData
  reducedMotion?: boolean
  verticalScale?: number
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const riseStart = useRef<number | null>(null)
  const time = useRef(0) // window flicker clock; held at 0 under reduced motion
  const win = useMemo(() => createWindowUniforms(), [])

  const { geometry, p90, light } = useMemo(() => {
    const { count, data } = city
    const stride = count > 0 ? data.length / count : 7
    const geo = new THREE.BoxGeometry(1, 1, 1)
    geo.translate(0, 0.5, 0) // base at local y = 0, so scaling y grows the building upward
    const height = new Float32Array(count)
    const delay = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      height[i] = data[i * stride + F_H]
      delay[i] = data[i * stride + F_DELAY]
    }
    geo.setAttribute("aHeight", new THREE.InstancedBufferAttribute(height, 1))
    geo.setAttribute("aDelay", new THREE.InstancedBufferAttribute(delay, 1))
    // Outer-borough flag (normalized u8 → 0..1 in the shader). Always bound, so the shader
    // never reads a stale generic attribute value. Part 5 sets 255 for outer boroughs.
    // Filled from CTY2 field 8 (city.borough, v1 part 5): any code ≠ 1 (Manhattan) is outer.
    const outer = outerMask(city)
    geo.setAttribute("aOuter", new THREE.InstancedBufferAttribute(outer, 1, true))
    // Boxes replaced by a hand-built landmark model (B5, landmarks/sites.ts): 255 → collapsed.
    geo.setAttribute("aHidden", new THREE.InstancedBufferAttribute(landmarkScene(city).hidden, 1, true))
    return {
      geometry: geo,
      // p90 and the light describe Manhattan only, so adding scenery doesn't shift its look.
      p90: Math.max(percentile(city.borough ? height.filter((_, i) => !outer[i]) : height, 0.9), 1e-3),
      light: sideLight(data, count, stride, outer),
    }
  }, [city])

  // Created once; every later change is a uniform write (no mesh rebuild).
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: buildingsVertexShader,
    fragmentShader: buildingsFragmentShader,
    uniforms: {
      uRise: { value: reducedMotion ? 1 : 0 },
      uVScale: { value: verticalScale * UNITS_PER_METRE },
      uP90: { value: p90 },
      uLightXZ: { value: light },
      uTop: { value: srgb(COLORS.top) },
      uTopTall: { value: srgb(COLORS.topTall) },
      uSideA: { value: srgb(COLORS.sideA) },
      uSideB: { value: srgb(COLORS.sideB) },
      ...win,
    },
  }), []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    material.uniforms.uP90.value = p90
    material.uniforms.uLightXZ.value = light
  }, [material, p90, light])

  useEffect(() => {
    material.uniforms.uVScale.value = Math.max(0, verticalScale) * UNITS_PER_METRE
  }, [material, verticalScale])

  // Reduced motion: no rise, buildings at full height immediately.
  useEffect(() => {
    if (reducedMotion) material.uniforms.uRise.value = 1
  }, [material, reducedMotion])

  useEffect(() => () => { geometry.dispose() }, [geometry])
  useEffect(() => () => { material.dispose() }, [material])

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const { count, data } = city
    const stride = count > 0 ? data.length / count : 7
    const dummy = new THREE.Object3D()
    for (let i = 0; i < count; i++) {
      const o = i * stride
      dummy.position.set(data[o + F_CX], 0, data[o + F_CZ])
      dummy.rotation.set(0, data[o + F_ANGLE], 0)
      dummy.scale.set(data[o + F_W], 1, data[o + F_D])
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.count = count
  }, [city, geometry])

  // Window uniforms right before the draw, so they match this frame's camera exactly
  // (the pixel snapping depends on it). Street level = the mesh's world y.
  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    mesh.onBeforeRender = (renderer, _scene, camera) => {
      updateWindowUniforms(win, renderer, camera, mesh.matrixWorld.elements[13], time.current)
    }
    return () => { mesh.onBeforeRender = () => {} }
  }, [win, city, geometry]) // new args → r3f rebuilds the mesh; re-attach

  // Rise intro: 0 → 1 over INTRO.riseMs, once on mount, then holds at 1.
  useFrame(({ clock }) => {
    time.current = reducedMotion ? 0 : clock.elapsedTime // static lights under reduced motion
    const u = material.uniforms.uRise
    if (reducedMotion || u.value >= 1) return
    if (riseStart.current === null) riseStart.current = clock.elapsedTime
    u.value = Math.min((clock.elapsedTime - riseStart.current) / (INTRO.riseMs / 1000), 1)
  })

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, city.count]}
      frustumCulled={false}
    />
  )
}
