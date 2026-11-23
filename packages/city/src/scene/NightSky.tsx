"use client"
// Night sky + horizon haze (REALISM RUN, lane R1; decision 77: the map camera becomes a perspective aerial, so the
// horizon is in frame). Like the night aerials: a blue-black sky, lighter toward the horizon, with the city's warm
// glow in a low band over it, and the distant city fading into that haze (SceneFog's colour follows the horizon).
//
// ONE draw (a full-screen triangle, opaque, drawn first: renderOrder −1000, no depth test or write, so everything
// else draws over it). Only for a perspective camera at night: an orthographic view has no horizon (every pixel
// looks the same way) and keeps the page background; by day the sky is R2's. 0 draw calls otherwise.
import { useEffect, useMemo } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { THEME } from "../constants"
import { getTheme, themeUniforms } from "../theme"
import { viewCamera } from "../view"

/** Tuning (R1). Display sRGB. */
export const NIGHT_SKY = {
  zenith: "#03050A",
  mid: "#070B14",
  horizon: "#151C29",   // also the night fog colour under a perspective camera
  glow: "#3A2C22",      // the city's light on the low haze
  glowWidth: 0.06,      // sin(elevation) over which the glow fades
  below: "#0A0E15",     // under the horizon, beyond the map
} as const

const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

const vertex = /* glsl */ `
  varying vec2 vNdc;
  void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }
`
const fragment = /* glsl */ `
  uniform mat4 uInvProj; uniform mat4 uCamWorld;
  uniform vec3 uZenith; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uBelow; uniform float uGlowW;
  varying vec2 vNdc;
  void main() {
    vec4 p = uInvProj * vec4(vNdc, 1.0, 1.0);
    vec3 dir = normalize((uCamWorld * vec4(p.xyz / p.w, 0.0)).xyz);
    float e = dir.y; // sin(elevation)
    vec3 c = e < 0.0 ? mix(uHorizon, uBelow, smoothstep(0.0, 0.08, -e))
                     : mix(mix(uHorizon, uMid, smoothstep(0.0, 0.18, e)), uZenith, smoothstep(0.18, 0.7, e));
    c += uGlow * exp(-abs(e) / uGlowW);
    gl_FragColor = vec4(c, 1.0);
  }
`

export function NightSky() {
  const scene = useThree(s => s.scene)
  const built = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment,
      uniforms: {
        uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
        uZenith: { value: srgb(NIGHT_SKY.zenith) }, uMid: { value: srgb(NIGHT_SKY.mid) }, uHorizon: { value: srgb(NIGHT_SKY.horizon) },
        uGlow: { value: srgb(NIGHT_SKY.glow) }, uBelow: { value: srgb(NIGHT_SKY.below) }, uGlowW: { value: NIGHT_SKY.glowWidth },
      },
      depthTest: false, depthWrite: false,
    })
    const mesh = new THREE.Mesh(geo, material)
    mesh.frustumCulled = false
    mesh.renderOrder = -1000
    mesh.raycast = () => {}
    mesh.name = "night-sky"
    mesh.visible = false
    return { mesh, material, geo }
  }, [])
  useEffect(() => () => { built.geo.dispose(); built.material.dispose() }, [built])

  const horizon = useMemo(() => new THREE.Color(NIGHT_SKY.horizon), [])
  useFrame((state) => {
    const camera = viewCamera() ?? state.camera // the drawing camera (view.ts, decision 78)
    const on = (camera as THREE.PerspectiveCamera).isPerspectiveCamera === true && themeUniforms.uDay.value < 0.5
    const was = built.mesh.visible
    built.mesh.visible = on
    if (on) {
      built.material.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse)
      built.material.uniforms.uCamWorld.value.copy(camera.matrixWorld)
      if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(horizon) // the city fades into the horizon haze
    } else if (was && scene.fog instanceof THREE.Fog) {
      scene.fog.color.set(THEME[getTheme()].haze) // back to SceneFog's theme colour
    }
  })

  return <primitive object={built.mesh} />
}
