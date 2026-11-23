"use client"
// Iconic landmark models (Lane B, B5): every hand-built model in ONE merged, non-indexed
// geometry and ONE ShaderMaterial, so all of them cost a single draw call. The instanced boxes
// they replace are collapsed by CityBuildings (aHidden, from the same cached landmarkScene()).
//
// C3 (city final run, decision 6): the crowns are lit inside that same draw (lights.ts,
// modelShader.ts), the body colours follow the theme (themeUniforms.uDay), and, unless
// ?landmarkGlow=0, two meshes on layer GLOW_LAYER only (never drawn by the city's own passes) feed
// CrownGlow's bloom on the four LANDMARK_GLOW crowns: this geometry again with the glow-source
// material, and the tall buildings that could hide a crown (occluders.ts).
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import type { CityData } from "../../loaders"
import { COLORS, INTRO, LANDMARK_GLOW, THEME, UNITS_PER_METRE, VERTICAL, WINDOWS } from "../../constants"
import { setTheme, themeUniforms } from "../../theme"
import { cityLight, manhattanP90 } from "../Buildings"
import { createWindowUniforms, updateWindowUniforms } from "../shaders/windows"
import { landmarkFragmentShader, landmarkVertexShader } from "./modelShader"
import { landmarkScene, type LandmarkScene } from "./sites"
import { sceneState, whenIdle } from "./state"
import { PART_STRIDE } from "./mesh"
import { GLOW_LAYER, GLOW_OCCLUDER_M, readGlowFlag } from "./lights"
import { occluderGeometry, occluderMaterial } from "./occluders"

// The bloom pass (and postprocessing with it) is its own chunk, fetched only when the glow is on.
const CrownGlow = lazy(() => import("./CrownGlow"))

const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

interface LandmarkModelsProps {
  city: CityData
  reducedMotion?: boolean
  verticalScale?: number
}

// PERF-RUN item 4 (part 6): the models are not needed for the first frames (the blocks they
// replace stand in for them until they are drawn, landmarks/state.ts), so they mount when the
// main thread is first idle after the scene appears, and compile their program off the main thread.
export function LandmarkModels(props: LandmarkModelsProps) {
  const [go, setGo] = useState(false)
  useEffect(() => whenIdle(() => setGo(true), 1000), [])
  return go ? <Models {...props} /> : null
}

/**
 * Per glow model, the box (L2 group space; y in REAL metres, scaled by the shader) around its
 * glowing lights: CrownGlow skips its passes while none of them is on screen.
 */
function glowBoxes(scene: LandmarkScene, glowIds: readonly string[]): THREE.Box3[] {
  const boxes = new Map<number, THREE.Box3>()
  const v = new THREE.Vector3()
  for (let i = 0; i < scene.style.length / 2; i++) {
    const model = scene.models[Math.round(scene.style[i * 2])]
    const slot = Math.floor(Math.round(scene.style[i * 2 + 1]) / PART_STRIDE)
    const light = slot > 0 ? model?.spec.lights?.[slot - 1] : undefined
    if (!model || !light || light.glow <= 0 || !glowIds.includes(model.id)) continue
    let b = boxes.get(model.index)
    if (!b) boxes.set(model.index, (b = new THREE.Box3()))
    b.expandByPoint(v.fromArray(scene.position, i * 3))
  }
  return [...boxes.values()]
}

function Models({ city, reducedMotion = false, verticalScale = VERTICAL.scaleDefault }: LandmarkModelsProps) {
  const meshRef = useRef<THREE.Mesh>(null)
  const glowRef = useRef<THREE.Mesh>(null)
  const occRef = useRef<THREE.Mesh>(null)
  // ?landmarkGlow=0: crowns stay lit, no bloom (read once on mount).
  const [glowOn] = useState(() => readGlowFlag(LANDMARK_GLOW.param, LANDMARK_GLOW.defaultOn))
  const riseStart = useRef<number | null>(null)
  const time = useRef(0)
  const win = useMemo(() => createWindowUniforms(), [])
  const scene = useMemo(() => landmarkScene(city), [city])

  const { geometry, p90, light } = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.BufferAttribute(scene.position, 3))
    geo.setAttribute("normal", new THREE.BufferAttribute(scene.normal, 3))
    geo.setAttribute("aFace", new THREE.BufferAttribute(scene.face, 3))
    geo.setAttribute("aSite", new THREE.BufferAttribute(scene.site, 4))
    geo.setAttribute("aStyle", new THREE.BufferAttribute(scene.style, 2))
    // Same tone references as CityBuildings: Manhattan's p90 and street-grid light (part 5's
    // outer-borough scenery is left out of both), precomputed in CTY3's META since part 6.
    return { geometry: geo, p90: manhattanP90(city), light: cityLight(city) }
  }, [city, scene])

  // Dev: per-model triangle counts and the boxes each model replaced.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return
    console.info("[landmarks]", scene.models.map(m => `${m.id}: ${m.triangles} tris, ${m.match} #${m.record}, hides ${m.hidden.length}`).join("; "))
  }, [scene])

  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: landmarkVertexShader(),
    fragmentShader: landmarkFragmentShader(scene.models.map(m => m.spec)),
    uniforms: {
      uRise: { value: reducedMotion ? 1 : 0 },
      uVScale: { value: verticalScale * UNITS_PER_METRE },
      uP90: { value: p90 },
      uLightXZ: { value: light },
      uTop: { value: srgb(COLORS.top) },
      uTopTall: { value: srgb(COLORS.topTall) },
      uSideA: { value: srgb(COLORS.sideA) },
      uSideB: { value: srgb(COLORS.sideB) },
      uWarm: { value: srgb(WINDOWS.warm) },
      // Theme (C3 + C5's theme.ts): day colours, mixed by the shared uDay uniform (no re-render).
      uTopDay: { value: srgb(THEME.light.top) },
      uTopTallDay: { value: srgb(THEME.light.topTall) },
      uSideADay: { value: srgb(THEME.light.sideA) },
      uSideBDay: { value: srgb(THEME.light.sideB) },
      uDay: themeUniforms.uDay,
      ...win,
    },
  }), [scene]) // eslint-disable-line react-hooks/exhaustive-deps

  // Glow source (CrownGlow.tsx): this geometry with the LM_GLOW fragment shader and the SAME
  // uniform objects, plus the occluder boxes; both on GLOW_LAYER only, drawn in the glow pass alone.
  const glow = useMemo(() => {
    if (!glowOn) return null
    const glowIds: readonly string[] = LANDMARK_GLOW.ids
    const boxes = glowBoxes(scene, glowIds)
    if (boxes.length === 0) return null
    const mat = new THREE.ShaderMaterial({
      vertexShader: landmarkVertexShader(),
      fragmentShader: landmarkFragmentShader(scene.models.map(m => m.spec), { glow: scene.models.map(m => glowIds.includes(m.id)) }),
      uniforms: material.uniforms,
    })
    const occGeo = occluderGeometry(city, scene, GLOW_OCCLUDER_M)
    const occMat = occGeo ? occluderMaterial({ uRise: material.uniforms.uRise, uVScale: material.uniforms.uVScale }) : null
    return { mat, occGeo, occMat, boxes }
  }, [glowOn, scene, material, city])
  useEffect(() => () => { glow?.mat.dispose(); glow?.occGeo?.dispose(); glow?.occMat?.dispose() }, [glow])
  useLayoutEffect(() => {
    for (const m of [glowRef.current, occRef.current]) {
      if (!m) continue
      m.layers.set(GLOW_LAYER)
      m.raycast = () => {}
    }
  }, [glow])

  // Dev only: ?theme=light|dark sets the scene theme for captures (the same param C5's app reads;
  // Lane I: drop this once C5's theme wiring is merged, it then comes from CityProps.theme).
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return
    const t = new URLSearchParams(window.location.search).get("theme")
    if (t === "light" || t === "dark") setTheme(t)
  }, [])

  useEffect(() => {
    material.uniforms.uP90.value = p90
    material.uniforms.uLightXZ.value = light
  }, [material, p90, light])
  useEffect(() => {
    material.uniforms.uVScale.value = Math.max(0, verticalScale) * UNITS_PER_METRE
  }, [material, verticalScale])
  useEffect(() => {
    if (reducedMotion) material.uniforms.uRise.value = 1
  }, [material, reducedMotion])
  useEffect(() => () => { geometry.dispose() }, [geometry])
  useEffect(() => () => { material.dispose() }, [material])

  // Window uniforms right before the draw (pixel snapping needs this frame's camera).
  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    mesh.onBeforeRender = (renderer, _scene, camera) => {
      updateWindowUniforms(win, renderer, camera, mesh.matrixWorld.elements[13], time.current)
    }
    return () => { mesh.onBeforeRender = () => {} }
  }, [win, geometry, material])

  // Non-blocking compile, then draw and let CityBuildings drop the boxes it was standing in with.
  const { gl, camera, scene: root } = useThree()
  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    let live = true
    mesh.visible = true // compile() only visits visible objects
    const done = gl.compileAsync(mesh, camera, root)
    mesh.visible = false
    done.catch(() => {}).then(() => { if (live) { mesh.visible = true; sceneState(city).modelsShown = true } })
    return () => { live = false; sceneState(city).modelsShown = false }
  }, [gl, camera, root, geometry, material, city])

  // Rise intro: on CityBuildings' clock (landmarks/state.ts), so a late mount still rises with
  // the blocks around it; until the buildings start, hold at 0.
  useFrame(({ clock }) => {
    time.current = reducedMotion ? 0 : clock.elapsedTime
    const u = material.uniforms.uRise
    if (reducedMotion || u.value >= 1) return
    const start = sceneState(city).riseStart
    if (start === null) return
    riseStart.current = start
    u.value = Math.min((clock.elapsedTime - start) / (INTRO.riseMs / 1000), 1)
  })

  if (scene.models.length === 0) return null
  return (
    <>
      <mesh ref={meshRef} geometry={geometry} material={material} frustumCulled={false} visible={false}>
        {glow && <mesh ref={glowRef} geometry={geometry} material={glow.mat} frustumCulled={false} />}
        {glow?.occGeo && glow.occMat && <mesh ref={occRef} geometry={glow.occGeo} material={glow.occMat} frustumCulled={false} />}
      </mesh>
      {glow && <Suspense fallback={null}><CrownGlow source={glowRef} boxes={glow.boxes} verticalScale={material.uniforms.uVScale} /></Suspense>}
    </>
  )
}
