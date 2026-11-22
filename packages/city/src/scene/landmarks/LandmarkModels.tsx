"use client"
// Iconic landmark models (Lane B, B5): every hand-built model in ONE merged, non-indexed
// geometry and ONE ShaderMaterial, so all of them cost a single draw call. The instanced boxes
// they replace are collapsed by CityBuildings (aHidden, from the same cached landmarkScene()).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import type { CityData } from "../../loaders"
import { COLORS, INTRO, UNITS_PER_METRE, VERTICAL, WINDOWS } from "../../constants"
import { cityLight, manhattanP90 } from "../Buildings"
import { createWindowUniforms, updateWindowUniforms } from "../shaders/windows"
import { landmarkFragmentShader, landmarkVertexShader } from "./modelShader"
import { landmarkScene } from "./sites"
import { sceneState, whenIdle } from "./state"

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

function Models({ city, reducedMotion = false, verticalScale = VERTICAL.scaleDefault }: LandmarkModelsProps) {
  const meshRef = useRef<THREE.Mesh>(null)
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
      ...win,
    },
  }), [scene]) // eslint-disable-line react-hooks/exhaustive-deps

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
  return <mesh ref={meshRef} geometry={geometry} material={material} frustumCulled={false} visible={false} />
}
