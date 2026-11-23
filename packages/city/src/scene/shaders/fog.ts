// Distance fog into the haze colour (city final run, decision 5; lane C2). three's own fog: ONE
// THREE.Fog on the scene, and three's fog chunks in the ShaderMaterials that opt in (no hand-rolled
// fog maths):
//
//   material:  new THREE.ShaderMaterial({ fog: true, uniforms: { ...fogUniforms(), … }, … })
//   vertex:    ${FOG_PARS_VERTEX} at the top, then after `vec4 mvPosition = modelViewMatrix * …;`
//              ${FOG_VERTEX}
//   fragment:  ${FOG_PARS_FRAGMENT} at the top, ${FOG_FRAGMENT} after gl_FragColor is written
//
// three's built-in materials (MeshBasicMaterial…) have `fog: true` by default and pick it up by
// themselves; ShaderMaterials default to `fog: false` and stay unfogged unless they opt in. Every
// colour here is written as sRGB straight to gl_FragColor (the city's convention), and three hands
// fogColor to the shaders in the output colour space (sRGB on the canvas), so the hex lands as is.
//
// The camera is orthographic: zooming changes the projection, not the distance, so a fixed near/far
// would fog the overview and never a close-up. Instead near/far follow the view every frame: they are
// set from the focus's view depth plus multiples of the depth span between the focus and the ground at
// the top edge of the screen (dTop). The bottom of the screen is never fogged, the top edge's ground
// is FOG.topAmount fogged, and anything deeper (towers behind it, the haze field beyond the scope) fades
// further, at every zoom and pitch (the ride's side view included).
// Colour: THEME[theme].haze, switched by onTheme (C5), the same tone Haze.tsx (C1) fades its field into.
import { useLayoutEffect } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { THEME } from "../../constants"
import { getTheme, onTheme } from "../../theme"

/** Tuning (lane C2): fog factor 0 at depth focus + near × dTop, 1 at focus + far × dTop. */
export const FOG = { near: 0.25, far: 2.6 } as const
/** Tuning (R1): perspective cameras: fog from near × to far × the camera's distance to its focus. */
export const FOG_PERSP = { near: 1.1, far: 4.5 } as const
// → the ground at the top edge of the screen is (1 − near) / (far − near) ≈ 32% fogged.

export const FOG_PARS_VERTEX = "#include <fog_pars_vertex>"
export const FOG_VERTEX = "#include <fog_vertex>"
export const FOG_PARS_FRAGMENT = "#include <fog_pars_fragment>"
export const FOG_FRAGMENT = "#include <fog_fragment>"

/** The fog uniforms three refreshes for `fog: true` materials (fogColor, fogNear, fogFar, fogDensity). */
export function fogUniforms() {
  return THREE.UniformsUtils.clone(THREE.UniformsLib.fog)
}

const _dir = new THREE.Vector3()
const _pos = new THREE.Vector3()
const _to = new THREE.Vector3()

/**
 * Mount once inside the Canvas, AFTER the CameraRig (useFrame order = mount order, so the fog reads
 * this frame's camera) and before the materials that compile with it (the fog is a program define:
 * setting it later would recompile every fog material on its next draw).
 */
export function SceneFog() {
  const scene = useThree(s => s.scene)
  const invalidate = useThree(s => s.invalidate)
  useLayoutEffect(() => {
    const fog = new THREE.Fog(THEME[getTheme()].haze, 1e8, 2e8)
    scene.fog = fog
    const off = onTheme(t => { fog.color.set(THEME[t].haze); invalidate() })
    return () => { off(); if (scene.fog === fog) scene.fog = null }
  }, [scene, invalidate])

  useFrame(({ camera }) => {
    const fog = scene.fog
    if (!(fog instanceof THREE.Fog)) return
    const o = camera as THREE.OrthographicCamera
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      // R1 (decision 77, perspective aerial): fog by view depth from the focus distance, so the city fades into
      // the horizon haze (NightSky.tsx at night) instead of ending at a hard edge.
      const f = camera.userData.focus
      _pos.setFromMatrixPosition(camera.matrixWorld)
      const d = f instanceof THREE.Vector3 ? _pos.distanceTo(f) : 3000
      fog.near = d * FOG_PERSP.near
      fog.far = d * FOG_PERSP.far
      return
    }
    if (!o.isOrthographicCamera) return
    camera.getWorldDirection(_dir)
    const sinP = Math.max(0.15, Math.abs(_dir.y))
    const cosP = Math.sqrt(1 - sinP * sinP)
    const hv = (o.top - o.bottom) / o.zoom
    const dTop = ((hv / 2) * cosP) / sinP
    const focus = camera.userData.focus
    _pos.setFromMatrixPosition(camera.matrixWorld)
    const depth = focus instanceof THREE.Vector3 ? _to.copy(focus).sub(_pos).dot(_dir) : 0
    fog.near = depth + FOG.near * dTop
    fog.far = depth + FOG.far * dTop
  })
  return null
}
