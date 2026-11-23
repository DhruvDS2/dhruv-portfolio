"use client"
import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import type { CityData } from "../loaders"
import { CAMERA, INTRO, THEME, UNITS_PER_METRE, VERTICAL, ZONE_STYLE } from "../constants"
import { buildingsFragmentShader, buildingsVertexShader } from "./shaders/buildings"
import { NIGHT_TONES, createWindowUniforms, updateWindowUniforms } from "./shaders/windows"
import { fogUniforms } from "./shaders/fog"
import { buildTiles, TILE_FIELDS, type CityTiles } from "./tiles"
import { themeUniforms } from "../theme"
import { landmarkScene } from "./landmarks/sites"
import { sceneState, whenIdle } from "./landmarks/state"
import { zoneLevels, zoneScene } from "../zones/state"
import { zoneAt } from "../zones/data"
import { useDayBuildings } from "./day/buildingsDay" // R2-LOCAL (Lane I reconciles with R1's hook)
import { DAY_SWAP_AT, createDayBuildingsMaterial, onDayBuildingsFactory, type DayBuildingsMaterial } from "./dayBuildings"

// city.bin field order: cx, cz, w, d, angle, h, delay, borough (the shader reads all eight).
// Per-frame budget for the building → zone assignment (window boost on zone hover), checked every
// ZONE_CHUNK records. Lane C2: 4 ms per 1,024-record chunk overshot to ~11 ms a frame at 4× CPU
// (docs/gates/perf-city-final.md), so the slice is now 2 ms, checked every 128 records.
const ZONE_SLICE_MS = 2
const ZONE_CHUNK = 128
// Tiles (lane C2): below this zoom factor the whole city is on screen and draws as ONE mesh; from it
// on, one mesh per tile, culled by three against its bounding sphere (three.LOD / drei <Detailed>
// pick by camera distance, which never changes under this orthographic camera, so the switch is by
// zoom). Both draw the same records with the same program: the swap is pixel-identical.
export const TILE_ZOOM = 1.6
// Draw-call budget (RULES: < 50 in all): when the frustum touches more tiles than this (a low, side-on
// trip camera sees far down the island), the whole mesh is ONE call instead and culling wouldn't skip
// most of the city anyway. R1: 16 → 13, paying for the night's own draws (bloom 7, street glow, water + parks,
// park trees: +10 over C2's frame) so a trip stays under 50.
export const MAX_TILE_DRAWS = 13
const CULL_PAD_M = 40
const _frustum = new THREE.Frustum()
const _m = new THREE.Matrix4()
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

// The buildings: city.bin's records ARE the instance buffers (no per-building JS on the main thread,
// PERF-RUN item 1). Two interleaved vec4 attributes read them in place (aBox = cx, cz, w, d; aMeta =
// angle, hM, delay, borough) and the vertex shader places each box. Drawn height = stored height ×
// verticalScale × UNITS_PER_METRE (contract §2.4: metres). The instance matrices carry no height, so a
// future raycast against these meshes must scale by the same factor.
//
// Tiles (lane C2, decision 5): the records are grouped into ~1.5 km tiles on the street grid
// (scene/tiles.ts, in the loader worker) and drawn either as ONE mesh over all of them (the overview,
// below TILE_ZOOM, or more than MAX_TILE_DRAWS tiles in view: 1 draw call) or as one
// InstancedBufferGeometry mesh per tile in the frustum (box test + three's sphere culling on real
// bounds: a zoomed-in view skips the tiles off screen). Far tiles of a close-up
// (beyond the window fade, inside the fog) draw with the same program compiled without the window
// shader (FAR_TILE). Window lights (shaders/windows.ts) are part of the shader: no extra draw call.
export function CityBuildings({
  city,
  reducedMotion = false,
  verticalScale = VERTICAL.scaleDefault,
}: {
  city: CityData
  reducedMotion?: boolean
  verticalScale?: number
}) {
  const groupRef = useRef<THREE.Group>(null)
  const riseStart = useRef<number | null>(null)
  const time = useRef(0) // window flicker clock; held at 0 under reduced motion
  const win = useMemo(() => createWindowUniforms(), [])
  const tiles = useMemo<CityTiles>(() => city.derived?.tiles ?? buildTiles(city), [city])

  // Instance attributes in tile order: the records (tiles.data), the landmark mask (aHidden, 255 =
  // replaced by a hand-built model, B5) and the zone index per building (aZone, 255 = none, filled
  // once zones.json is in). One mesh over everything + one per tile, all views of the same arrays.
  const built = useMemo(() => {
    const { count, data, order } = tiles
    const hiddenSrc = landmarkScene(city).hidden
    const hidden = new Uint8Array(count)
    for (let j = 0; j < count; j++) hidden[j] = hiddenSrc[order[j]]
    const zone = new Uint8Array(count).fill(255)
    const box = new THREE.BoxGeometry(1, 1, 1)
    box.translate(0, 0.5, 0) // base at local y = 0, so scaling y grows the building upward
    const zoneAttrs: THREE.InstancedBufferAttribute[] = []
    const geometry = (start: number, n: number) => {
      const geo = new THREE.InstancedBufferGeometry()
      geo.index = box.index
      geo.setAttribute("position", box.getAttribute("position"))
      geo.setAttribute("normal", box.getAttribute("normal"))
      geo.instanceCount = n
      const records = new THREE.InstancedInterleavedBuffer(data.subarray(start * 8, (start + n) * 8), 8)
      geo.setAttribute("aBox", new THREE.InterleavedBufferAttribute(records, 4, 0))
      geo.setAttribute("aMeta", new THREE.InterleavedBufferAttribute(records, 4, 4))
      geo.setAttribute("aHidden", new THREE.InstancedBufferAttribute(hidden.subarray(start, start + n), 1, true))
      const z = new THREE.InstancedBufferAttribute(zone.subarray(start, start + n), 1)
      geo.setAttribute("aZone", z)
      zoneAttrs.push(z)
      return geo
    }
    const whole = new THREE.Mesh(geometry(0, count))
    whole.frustumCulled = false // the overview: everything is on screen
    whole.visible = false
    const parts: { mesh: THREE.Mesh; cx: number; cz: number; r: number; hM: number; box: THREE.Box3; world: THREE.Box3; inView: boolean }[] = []
    for (let k = 0; k < tiles.tiles.length; k += TILE_FIELDS) {
      const t = tiles.tiles
      const mesh = new THREE.Mesh(geometry(t[k], t[k + 1]))
      mesh.visible = false
      mesh.matrixAutoUpdate = false
      const [x0, x1, z0, z1, hM] = [t[k + 2], t[k + 3], t[k + 4], t[k + 5], t[k + 6]]
      const box = new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, 1, z1))
      parts.push({ mesh, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2, hM, box, world: new THREE.Box3(), inView: false })
    }
    whole.matrixAutoUpdate = false
    const dispose = () => {
      whole.geometry.dispose()
      for (const p of parts) p.mesh.geometry.dispose()
      box.dispose()
    }
    return { whole, parts, zone, zoneAttrs, dispose, p90: manhattanP90(city), light: cityLight(city) }
  }, [city, tiles])
  const { whole, parts, p90, light } = built

  // Created once; every later change is a uniform write (no mesh rebuild). One uniforms object shared by
  // the full and the far-tile programs.
  const { material, farMaterial } = useMemo(() => {
    const pair = (k: "roof" | "topTall" | "sideA" | "sideB") => [srgb(NIGHT_TONES[k]), srgb(THEME.light[k])] // night: R1's tones
    const uniforms = {
      ...fogUniforms(),
      uDay: themeUniforms.uDay, // shared with every themed material (C5)
      uRise: { value: reducedMotion ? 1 : 0 },
      uHideReplaced: { value: 0 }, // 1 once LandmarkModels is on screen (landmarks/state.ts)
      uZoneLevel: { value: new Float32Array(6) }, // zones/state.ts zoneLevels(scene): hover/focus level per ZONES index
      uZoneBoost: { value: ZONE_STYLE.windowBoostHover },
      uVScale: { value: verticalScale * UNITS_PER_METRE },
      uP90: { value: p90 },
      uLightXZ: { value: light },
      uRoof: { value: pair("roof") },
      uTopTall: { value: pair("topTall") },
      uSideA: { value: pair("sideA") },
      uSideB: { value: pair("sideB") },
      ...win,
    }
    const make = (far: boolean) => new THREE.ShaderMaterial({
      vertexShader: buildingsVertexShader,
      fragmentShader: buildingsFragmentShader,
      uniforms,
      defines: far ? { FAR_TILE: "" } : {},
      fog: true,
    })
    return { material: make(false), farMaterial: make(true) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const u = material.uniforms

  useEffect(() => {
    u.uP90.value = p90
    u.uLightXZ.value = light
  }, [u, p90, light])

  // Tile bounds (local coordinates: the footprints' box, up to the tallest roof at the current
  // vertical scale), set before the first frame (three would otherwise compute them from the unit box).
  // Each tile is tested against the camera frustum by its BOX every frame (three's Frustum.intersectsBox:
  // a tall tower makes a tile's bounding sphere far larger than the tile, and Mesh culling only uses
  // the sphere), and three's own sphere culling stays on behind it.
  useLayoutEffect(() => {
    const vs = Math.max(0, verticalScale) * UNITS_PER_METRE
    u.uVScale.value = vs
    for (const p of parts) {
      p.box.max.y = Math.max(1, p.hM * vs)
      const g = p.mesh.geometry
      g.boundingBox = p.box.clone()
      g.boundingSphere = p.box.getBoundingSphere(new THREE.Sphere())
    }
  }, [u, parts, verticalScale])

  // Reduced motion: no rise, buildings at full height immediately.
  useEffect(() => {
    if (reducedMotion) u.uRise.value = 1
  }, [u, reducedMotion])

  useEffect(() => () => built.dispose(), [built])
  useEffect(() => () => { material.dispose(); farMaterial.dispose() }, [material, farMaterial])

  // Day/night split (decision 70): R2's day PBR material (scene/day/*, registered through dayBuildings.ts)
  // draws these same meshes while uDay ≥ DAY_SWAP_AT; the night material (this file's shaders) otherwise.
  // Created lazily the first time the theme is day, compiled off the main thread, then swapped in; until
  // then (and with nothing registered) the night material keeps drawing with its THEME.light tones.
  const day = useRef<{ mat: DayBuildingsMaterial | null; tried: boolean; ready: boolean }>({ mat: null, tried: false, ready: false })
  useEffect(() => onDayBuildingsFactory(() => {
    const d = day.current
    d.mat?.dispose?.()
    day.current = { mat: null, tried: false, ready: false }
  }), [])
  useEffect(() => () => { day.current.mat?.dispose?.(); day.current = { mat: null, tried: false, ready: false } }, [material])

  // Compile without blocking the main thread (KHR_parallel_shader_compile via compileAsync), and draw
  // only once ready (PERF-RUN, part 6). Without this the first frame waited on the link synchronously
  // (three's checkShaderErrors → getProgramInfoLog). The far-tile program is only needed zoomed in, so it
  // compiles the first time the view zooms into tiles (never on a visit that stays at the overview);
  // until it's ready far tiles use the full program (same pixels, more work).
  const { gl, camera, scene } = useThree()
  const ready = useRef(false)
  const farReady = useRef(false)
  const farStarted = useRef(false)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const drawnFlag = useRef(false)
  const zoneFilled = useRef(false)
  const zoneFill = useRef({ next: 0 })
  useLayoutEffect(() => {
    const group = groupRef.current
    if (!group || !parts.length) return
    let live = true
    ready.current = false
    whole.material = material
    for (const p of parts) { p.mesh.material = material; p.mesh.visible = false }
    // compile() only visits visible objects: the whole mesh (the full program).
    whole.visible = true
    const done = gl.compileAsync(whole, camera, scene)
    whole.visible = false
    farReady.current = false
    farStarted.current = false
    done.catch(() => {}).then(() => { if (live) ready.current = true })
    return () => { live = false }
  }, [gl, camera, scene, whole, parts, material, farMaterial])

  // The far program, compiled off the main thread at the first idle moment after the view first zooms in.
  const startFar = () => {
    farStarted.current = true
    whenIdle(() => {
      const t = parts[0]?.mesh
      if (!t || !alive.current) return
      const shown = t.visible
      t.material = farMaterial
      t.visible = true
      const far = gl.compileAsync(t, camera, scene)
      t.visible = shown
      t.material = material
      far.catch(() => {}).then(() => { if (alive.current) farReady.current = true })
    }, 1000)
  }

  // The day material for this frame (null = the night material draws): see `day` above.
  const dayMaterial = (): DayBuildingsMaterial | null => {
    if (themeUniforms.uDay.value < DAY_SWAP_AT) return null
    const d = day.current
    if (!d.tried) {
      d.tried = true
      d.mat = createDayBuildingsMaterial({ city, uniforms: u, vertexShader: buildingsVertexShader })
      if (d.mat) {
        const shown = whole.visible, was = whole.material
        whole.material = d.mat.material
        whole.visible = true
        const done = gl.compileAsync(whole, camera, scene)
        whole.material = was
        whole.visible = shown
        const mine = d
        done.catch(() => {}).then(() => { if (alive.current && day.current === mine) mine.ready = true })
      }
    }
    return d.ready ? d.mat : null
  }
  const dressForDay = (mesh: THREE.Mesh, dm: DayBuildingsMaterial | null) => {
    mesh.castShadow = !!dm?.castShadow
    mesh.receiveShadow = !!dm?.receiveShadow
    mesh.customDepthMaterial = dm?.depthMaterial
  }

  // Window uniforms right before each draw, so they match this frame's camera exactly (the pixel
  // snapping depends on it). Street level = the mesh's world y.
  useLayoutEffect(() => {
    const before = (mesh: THREE.Mesh) => (renderer: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) =>
      updateWindowUniforms(win, renderer, cam, mesh.matrixWorld.elements[13], time.current)
    whole.onBeforeRender = before(whole)
    for (const p of parts) p.mesh.onBeforeRender = before(p.mesh)
    return () => {
      whole.onBeforeRender = () => {}
      for (const p of parts) p.mesh.onBeforeRender = () => {}
    }
  }, [win, whole, parts])

  // Rise intro: 0 → 1 over INTRO.riseMs, from the first frame the buildings are drawn, then holds at 1.
  useFrame(({ clock, camera }) => {
    time.current = reducedMotion ? 0 : clock.elapsedTime // static lights under reduced motion
    const shared = sceneState(city)
    u.uHideReplaced.value = shared.modelsShown ? 1 : 0
    // Zone hover/focus window boost (Lane E, e-to-i #3): the levels array is updated in place by
    // the zone layer; the per-building zone index arrives once zones.json has loaded.
    u.uZoneLevel.value = zoneLevels(scene)
    // Same assignment as zones/state.ts buildingZones (zoneAt on each footprint centre), but sliced,
    // so the point-in-polygon tests never form a long task.
    if (!zoneFilled.current) {
      const polys = zoneScene(scene).polys
      if (polys) {
        const f = zoneFill.current, { count, data } = tiles, out = built.zone
        const t0 = performance.now()
        while (f.next < count && performance.now() - t0 < ZONE_SLICE_MS) {
          const end = Math.min(count, f.next + ZONE_CHUNK)
          for (let i = f.next; i < end; i++) { const k = zoneAt(polys, data[i * 8], data[i * 8 + 1]); out[i] = k >= 0 ? k : 255 }
          f.next = end
        }
        if (f.next >= count) {
          for (const a of built.zoneAttrs) a.needsUpdate = true
          zoneFilled.current = true
        }
      }
    }

    // Overview: the one whole mesh. Zoomed in: the tiles in the frustum (box test, then three's own
    // sphere culling); a tile all of whose buildings lie beyond the window fade (uWinFar, last frame's)
    // takes the far program. More than MAX_TILE_DRAWS tiles in view → the whole mesh again.
    if (ready.current) {
      const zf = typeof camera.userData.zoomFactor === "number" ? camera.userData.zoomFactor : 1
      let tiled = zf >= TILE_ZOOM
      let inView = 0
      if (tiled) {
        camera.updateMatrixWorld() // this frame's pose (the rig moved it in its useFrame)
        _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
        for (const p of parts) {
          // The layer's matrixWorld is last frame's (a lift moves it): CULL_PAD_M covers that much motion.
          p.inView = _frustum.intersectsBox(p.world.copy(p.box).applyMatrix4(p.mesh.matrixWorld).expandByScalar(CULL_PAD_M))
          if (p.inView) inView++
        }
        if (inView > MAX_TILE_DRAWS) tiled = false
        if (tiled && !farStarted.current) startFar()
      }
      whole.visible = !tiled
      const fx = win.uWinFocusXZ.value.x, fz = win.uWinFocusXZ.value.y
      const farM = win.uWinFar.value.y * UNITS_PER_METRE
      const dm = dayMaterial()
      whole.material = dm ? dm.material : material
      dressForDay(whole, dm)
      for (const p of parts) {
        p.mesh.visible = tiled && p.inView
        if (!p.mesh.visible) continue
        p.mesh.material = dm ? dm.material : farReady.current && Math.hypot(p.cx - fx, p.cz - fz) - p.r > farM ? farMaterial : material
        dressForDay(p.mesh, dm)
      }
    }

    // First frame with the buildings on screen: the page's loading poster can go (apps/web
    // components/fallback, PERF-RUN item 3).
    if (ready.current && !drawnFlag.current) {
      drawnFlag.current = true
      document.documentElement.setAttribute("data-city", "drawn")
    }
    const r = u.uRise
    if (reducedMotion || r.value >= 1 || !ready.current) return
    if (riseStart.current === null) riseStart.current = shared.riseStart = clock.elapsedTime
    r.value = Math.min((clock.elapsedTime - riseStart.current) / (INTRO.riseMs / 1000), 1)
  })

  // R2-LOCAL (Lane I reconciles with R1's hook): by day, the day PBR material + the shadow caster (after the useFrame above).
  useDayBuildings({ city, tiles, whole, parts: useMemo(() => parts.map(p => p.mesh), [parts]), uniforms: u })

  return (
    <group ref={groupRef}>
      <primitive object={whole} />
      {parts.map((p, i) => <primitive key={i} object={p.mesh} />)}
    </group>
  )
}
