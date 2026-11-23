"use client"
import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import type { CityData } from "../loaders"
import { CAMERA, COLORS, INTRO, UNITS_PER_METRE, VERTICAL, ZONE_STYLE } from "../constants"
import { buildingsFragmentShader, buildingsVertexShader } from "./shaders/buildings"
import { createWindowUniforms, updateWindowUniforms } from "./shaders/windows"
import { landmarkScene } from "./landmarks/sites"
import { sceneState } from "./landmarks/state"
import { zoneLevels, zoneScene } from "../zones/state"
import { zoneAt } from "../zones/data"

// city.bin field order: cx, cz, w, d, angle, h, delay, borough (the shader reads all eight).
const ZONE_SLICE_MS = 4 // per-frame budget for the building → zone assignment (window boost on zone hover)
const F_W = 2, F_D = 3, F_ANGLE = 4, F_H = 5

// A design token as a uniform holding its sRGB components (written to the screen as-is).
function srgb(hex: string) {
  return new THREE.Color(hex).convertLinearToSRGB()
}

// Manhattan's p90 roof (metres): CTY3's META when present (build-city.mjs, the same nearest-rank
// formula on the same Float32 values), else computed here. Shared with LandmarkModels.
export function manhattanP90(city: CityData): number {
  if (city.meta) return Math.max(city.meta.p90M, 1e-3)
  const { count, data } = city
  const stride = count > 0 ? data.length / count : 7
  const outer = outerMask(city)
  const h: number[] = []
  for (let i = 0; i < count; i++) if (!outer[i]) h.push(data[i * stride + F_H])
  return Math.max(percentile(Float32Array.from(h), 0.9), 1e-3)
}

/** sideLight() for a city: from CTY3's precomputed grid angle when present. Shared with LandmarkModels. */
export function cityLight(city: CityData) {
  if (city.meta) return lightFromGrid(city.meta.gridAngleManhattan)
  const stride = city.count > 0 ? city.data.length / city.count : 7
  return sideLight(city.data, city.count, stride, outerMask(city))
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
  return lightFromGrid(Math.atan2(s, c) / 4)
}

/** Steps 2–3 of sideLight() for a known grid angle (radians). */
export function lightFromGrid(grid: number) {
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

// One instanced draw for every building: a single draw call (an InstancedBufferGeometry on a
// plain Mesh; the per-instance transform is the vertex shader's, from the record itself).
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
  const meshRef = useRef<THREE.Mesh>(null)
  const riseStart = useRef<number | null>(null)
  const time = useRef(0) // window flicker clock; held at 0 under reduced motion
  const win = useMemo(() => createWindowUniforms(), [])

  // No per-building JS (PERF-RUN item 1, part 6): city.bin's records ARE the instance buffer.
  // Two interleaved vec4 attributes read them in place (aBox = cx, cz, w, d; aMeta = angle, hM,
  // delay, borough) and the vertex shader places each box; the outer-borough flag comes from the
  // borough code in the shader. p90 and the light come precomputed (CTY3 META). The only array
  // built per building is the landmark mask, and the loader worker builds that (landmarks/sites.ts).
  const { geometry, p90, light } = useMemo(() => {
    const { count } = city
    const stride = count > 0 ? city.data.length / count : 8
    // Legacy 7-field files: pad to 8 with borough 1 (Manhattan), the meaning of a missing field.
    const data = stride >= 8 ? city.data : padTo8(city.data, count, stride)
    const box = new THREE.BoxGeometry(1, 1, 1)
    box.translate(0, 0.5, 0) // base at local y = 0, so scaling y grows the building upward
    const geo = new THREE.InstancedBufferGeometry()
    geo.index = box.index
    geo.setAttribute("position", box.getAttribute("position"))
    geo.setAttribute("normal", box.getAttribute("normal"))
    geo.instanceCount = count
    const records = new THREE.InstancedInterleavedBuffer(data, Math.max(8, stride))
    geo.setAttribute("aBox", new THREE.InterleavedBufferAttribute(records, 4, 0))
    geo.setAttribute("aMeta", new THREE.InterleavedBufferAttribute(records, 4, 4))
    // Boxes replaced by a hand-built landmark model (B5, landmarks/sites.ts): 255 → collapsed.
    geo.setAttribute("aHidden", new THREE.InstancedBufferAttribute(landmarkScene(city).hidden, 1, true))
    // ZONES index per building (255 = none), filled once the zone layer has zones.json (e-to-i #3).
    geo.setAttribute("aZone", new THREE.InstancedBufferAttribute(new Uint8Array(count).fill(255), 1))
    return { geometry: geo, p90: manhattanP90(city), light: cityLight(city) }
  }, [city])

  // Created once; every later change is a uniform write (no mesh rebuild).
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: buildingsVertexShader,
    fragmentShader: buildingsFragmentShader,
    uniforms: {
      uRise: { value: reducedMotion ? 1 : 0 },
      uHideReplaced: { value: 0 }, // 1 once LandmarkModels is on screen (landmarks/state.ts)
      uZoneLevel: { value: new Float32Array(6) }, // zones/state.ts zoneLevels(scene): hover/focus level per ZONES index
      uZoneBoost: { value: ZONE_STYLE.windowBoostHover },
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

  // Compile the program without blocking the main thread (KHR_parallel_shader_compile via
  // compileAsync), and draw the mesh only once it is ready (PERF-RUN, part 6). Without this the
  // first frame waited on the link synchronously (three's checkShaderErrors → getProgramInfoLog).
  const { gl, camera, scene } = useThree()
  const ready = useRef(false)
  const drawnFlag = useRef(false)
  const zoneFilled = useRef(false)
  const zoneFill = useRef<{ next: number; out: Uint8Array | null }>({ next: 0, out: null })
  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    let live = true
    ready.current = false
    mesh.visible = true // compile() only visits visible objects
    const done = gl.compileAsync(mesh, camera, scene)
    mesh.visible = false
    done.catch(() => {}).then(() => { if (live) { mesh.visible = true; ready.current = true } })
    return () => { live = false }
  }, [gl, camera, scene, geometry, material])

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

  // Rise intro: 0 → 1 over INTRO.riseMs, from the first frame the mesh is drawn, then holds at 1.
  useFrame(({ clock }) => {
    time.current = reducedMotion ? 0 : clock.elapsedTime // static lights under reduced motion
    const shared = sceneState(city)
    material.uniforms.uHideReplaced.value = shared.modelsShown ? 1 : 0
    // Zone hover/focus window boost (Lane E, e-to-i #3): the levels array is updated in place by
    // the zone layer; the per-building zone index arrives once zones.json has loaded.
    material.uniforms.uZoneLevel.value = zoneLevels(scene)
    // Same assignment as zones/state.ts buildingZones (zoneAt on each footprint centre), but sliced:
    // at most ZONE_SLICE_MS per frame, so the 43k point-in-polygon tests never form a long task.
    if (!zoneFilled.current) {
      const polys = zoneScene(scene).polys
      if (polys) {
        const f = zoneFill.current, { count, data } = city
        const stride = count > 0 ? data.length / count : 8
        f.out ??= new Uint8Array(count).fill(255)
        const t0 = performance.now()
        while (f.next < count && performance.now() - t0 < ZONE_SLICE_MS) {
          const end = Math.min(count, f.next + 1024)
          for (let i = f.next; i < end; i++) { const k = zoneAt(polys, data[i * stride], data[i * stride + 1]); if (k >= 0) f.out[i] = k }
          f.next = end
        }
        if (f.next >= count) {
          const attr = geometry.getAttribute("aZone") as THREE.InstancedBufferAttribute
          attr.copyArray(f.out); attr.needsUpdate = true; zoneFilled.current = true
        }
      }
    }
    // First frame with the buildings on screen: the page's loading poster can go (apps/web
    // components/fallback, PERF-RUN item 3).
    if (ready.current && !drawnFlag.current) {
      drawnFlag.current = true
      document.documentElement.setAttribute("data-city", "drawn")
    }
    const u = material.uniforms.uRise
    if (reducedMotion || u.value >= 1 || !ready.current) return
    if (riseStart.current === null) riseStart.current = shared.riseStart = clock.elapsedTime
    u.value = Math.min((clock.elapsedTime - riseStart.current) / (INTRO.riseMs / 1000), 1)
  })

  return <mesh ref={meshRef} geometry={geometry} material={material} frustumCulled={false} visible={false} />
}

// A 7-field (pre part 5) file as 8 fields, borough = 1.
function padTo8(data: Float32Array, count: number, stride: number) {
  const out = new Float32Array(count * 8)
  for (let i = 0; i < count; i++) {
    for (let f = 0; f < 7; f++) out[i * 8 + f] = data[i * stride + f]
    out[i * 8 + 7] = 1
  }
  return out
}
