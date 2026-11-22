"use client"
// Iconic landmark models (Lane B, B5): every hand-built model in ONE merged, non-indexed
// geometry and ONE ShaderMaterial, so all of them cost a single draw call. The instanced boxes
// they replace are collapsed by CityBuildings (aHidden, from the same cached landmarkScene()).
import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import type { CityData } from "../../loaders"
import { COLORS, INTRO, UNITS_PER_METRE, VERTICAL, WINDOWS } from "../../constants"
import { outerMask, percentile, sideLight } from "../Buildings"
import { createWindowUniforms, updateWindowUniforms } from "../shaders/windows"
import { landmarkFragmentShader, landmarkVertexShader } from "./modelShader"
import { landmarkScene } from "./sites"

const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

export function LandmarkModels({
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
    // outer-borough scenery is left out of both, exactly as Buildings.tsx does).
    const { count, stride, data } = city
    const outer = outerMask(city)
    const heights: number[] = []
    for (let i = 0; i < count; i++) if (!outer[i]) heights.push(data[i * stride + 5])
    return {
      geometry: geo,
      p90: Math.max(percentile(Float32Array.from(heights), 0.9), 1e-3),
      light: sideLight(data, count, stride, outer),
    }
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

  // Rise intro: the same timing as CityBuildings (INTRO.riseMs, from mount).
  useFrame(({ clock }) => {
    time.current = reducedMotion ? 0 : clock.elapsedTime
    const u = material.uniforms.uRise
    if (reducedMotion || u.value >= 1) return
    if (riseStart.current === null) riseStart.current = clock.elapsedTime
    u.value = Math.min((clock.elapsedTime - riseStart.current) / (INTRO.riseMs / 1000), 1)
  })

  if (scene.models.length === 0) return null
  return <mesh ref={meshRef} geometry={geometry} material={material} frustumCulled={false} />
}
