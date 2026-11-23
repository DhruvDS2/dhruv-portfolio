"use client"
// Night water + park ground (REALISM RUN, lane R1). ONE quad over the map, drawn from the two-channel signed-distance
// grid in parks.bin (scripts/data/parks.mjs): water = outside every borough's land (gthc-hcne, shoreline-clipped)
// or inside a lake (pjs3-c3z5), park = the green NYC Parks properties (enfh-gkve) in the scope. Land that is
// neither is discarded (the city draws there). Edges are anti-aliased from the distance (1 px), so a 15 m grid
// still gives crisp shores at every zoom.
//
// Water at night: dark blue-black, never pure black, with
//   - the city's light spilling onto it near the shore (fades over a few hundred metres from the land);
//   - soft reflections: last frame's night bloom (NightBloom.tsx bloomShared: the blurred bright lights) sampled
//     ABOVE the pixel on screen, along the screen direction of world up. A light at height h mirrors in calm
//     water at 2h below itself on screen, so the lights standing over the water reach down into it as soft
//     vertical streaks, broken by slow horizontal ripples (frozen under reduced motion). No extra pass, no
//     extra draw call; without the bloom (?bloom=0) only the spill remains.
// Park ground at night: a dark green, a little uneven (lawn vs. wood). Trees and lamps are Parks.tsx.
// Day: hidden (0 draw calls); the day ground (orthoimagery) is R2's.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { themeUniforms } from "../theme"
import { bloomShared } from "./NightBloom"
import { PARKS_URL, useParks } from "./Parks"

/** Tuning (R1). Colours display sRGB. */
export const WATER_LOOK = {
  deep: "#0A1018",        // JUDGE round 0: dark blue-grey, distinct from the page background
  shore: "#0E1620",
  spill: "#2A2219",       // warm city light on the water near the shore
  spillM: 120,            // its falloff from the shore (metres)
  reflect: 0.55,          // × the reflected bloom
  reflectStepPx: 10,      // CSS px between reflection taps (6 taps up the screen)
  park: ["#0F2A18", "#163A22"] as const, // JUDGE round 0
  alpha: 0.96,
  y: -1.5,                // between the grid plane (−2) and the land fill (−1)
} as const

const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

const vertex = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vXZ = position.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`
const fragment = /* glsl */ `
  uniform sampler2D tGrid;
  uniform vec4 uRect;        // x0, z0, width, height (metres)
  uniform vec2 uMax;         // water, park clamp (metres)
  uniform sampler2D tBloom;
  uniform float uHasBloom;
  uniform vec2 uViewport;    // drawing-buffer px
  uniform vec2 uUp;          // screen direction (px, normalized) of world up
  uniform float uStepPx;
  uniform float uTime;
  uniform float uDay;
  uniform vec3 uDeep; uniform vec3 uShore; uniform vec3 uSpill; uniform vec3 uPark0; uniform vec3 uPark1;
  uniform float uSpillM; uniform float uReflect; uniform float uAlpha; uniform float uFade;
  varying vec2 vXZ;
  float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    vec2 uv = (vXZ - uRect.xy) / uRect.zw;
    vec2 g = texture2D(tGrid, uv).rg * 255.0 - 128.0;
    float dw = g.x / 127.0 * uMax.x, dp = g.y / 127.0 * uMax.y;   // metres, + inside
    float aw = clamp(0.5 + dw / max(fwidth(dw), 1e-3), 0.0, 1.0);
    float ap = clamp(0.5 + dp / max(fwidth(dp), 1e-3), 0.0, 1.0);
    float edge = smoothstep(0.0, 0.05, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    float a = max(aw, ap) * edge * uAlpha * uFade * (1.0 - uDay);
    if (a <= 0.003) discard;

    // Park ground.
    vec3 park = mix(uPark0, uPark1, vnoise(vXZ / 90.0));

    // Water: deep → a little lighter near the shore, + the city's spill, + reflections.
    float d = max(dw, 0.0);
    vec3 water = mix(uShore, uDeep, smoothstep(0.0, 400.0, d));
    water += uSpill * exp(-d / uSpillM);
    if (uHasBloom > 0.5) {
      vec2 px = gl_FragCoord.xy;
      // Ripples: horizontal on screen, slow; they break the streaks into strokes.
      float rip = vnoise(vec2(px.x / (uViewport.x * 0.012), px.y / 3.0 + uTime * 0.35));
      vec2 stepUv = uUp * uStepPx / uViewport;
      vec2 suv = px / uViewport + stepUv * (rip - 0.5) * 0.6;
      vec3 r = vec3(0.0);
      r += 0.26 * texture2D(tBloom, suv + stepUv * 1.0).rgb;
      r += 0.22 * texture2D(tBloom, suv + stepUv * 2.0).rgb;
      r += 0.18 * texture2D(tBloom, suv + stepUv * 3.5).rgb;
      r += 0.14 * texture2D(tBloom, suv + stepUv * 5.0).rgb;
      r += 0.11 * texture2D(tBloom, suv + stepUv * 7.0).rgb;
      r += 0.09 * texture2D(tBloom, suv + stepUv * 9.5).rgb;
      water += r * uReflect * (0.55 + 0.9 * rip) * smoothstep(0.0, 12.0, d);
    }
    gl_FragColor = vec4(mix(park, water, aw * (1.0 - ap * (1.0 - aw))), a);
  }
`

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _size = new THREE.Vector2()

/** `fade`: the street layer's plane fade during a trip (C4's TripState.planeFade, shared object): the slab below
 *  shows through the lifted layer, as it does through GridPlane. */
export function Water({ url = PARKS_URL, reducedMotion = false, fade }: { url?: string; reducedMotion?: boolean; fade?: { value: number } }) {
  const data = useParks(url)
  const built = useMemo(() => {
    if (!data) return null
    const { w, h, x0, z0, cell, waterMax, parkMax } = data.grid
    const tex = new THREE.DataTexture(data.grid.data, w, h, THREE.RGFormat, THREE.UnsignedByteType)
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearFilter
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
    tex.unpackAlignment = 2
    tex.needsUpdate = true
    const W = w * cell, H = h * cell
    const geo = new THREE.PlaneGeometry(W, H)
    geo.rotateX(-Math.PI / 2)
    geo.translate(x0 + W / 2, 0, z0 + H / 2)
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment,
      uniforms: {
        tGrid: { value: tex },
        uRect: { value: new THREE.Vector4(x0, z0, W, H) },
        uMax: { value: new THREE.Vector2(waterMax, parkMax) },
        tBloom: { value: null as THREE.Texture | null },
        uHasBloom: { value: 0 },
        uViewport: { value: new THREE.Vector2(1, 1) },
        uUp: { value: new THREE.Vector2(0, 1) },
        uStepPx: { value: WATER_LOOK.reflectStepPx },
        uTime: { value: 0 },
        uDay: themeUniforms.uDay,
        uDeep: { value: srgb(WATER_LOOK.deep) }, uShore: { value: srgb(WATER_LOOK.shore) }, uSpill: { value: srgb(WATER_LOOK.spill) },
        uPark0: { value: srgb(WATER_LOOK.park[0]) }, uPark1: { value: srgb(WATER_LOOK.park[1]) },
        uSpillM: { value: WATER_LOOK.spillM }, uReflect: { value: WATER_LOOK.reflect }, uAlpha: { value: WATER_LOOK.alpha },
        uFade: fade ?? { value: 1 },
      },
      transparent: true, depthWrite: false,
    })
    const mesh = new THREE.Mesh(geo, material)
    mesh.position.y = WATER_LOOK.y
    mesh.renderOrder = -4.5 // after the street layer's grid (−6/−5), before the land fill (−4)
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    mesh.name = "night-water-parks"
    mesh.visible = false
    return { mesh, material, geo, tex }
  }, [data, fade])
  useEffect(() => () => { built?.geo.dispose(); built?.material.dispose(); built?.tex.dispose() }, [built])

  const { gl, camera, scene } = useThree()
  const ready = useRef(false)
  useLayoutEffect(() => {
    if (!built) return
    let live = true
    built.mesh.visible = true
    const done = gl.compileAsync(built.mesh, camera, scene)
    built.mesh.visible = false
    done.catch(() => {}).then(() => { if (live) ready.current = true })
    return () => { live = false }
  }, [built, gl, camera, scene])

  useLayoutEffect(() => {
    if (!built) return
    const u = built.material.uniforms
    built.mesh.onBeforeRender = (renderer, _s, cam) => {
      renderer.getDrawingBufferSize(_size)
      u.uViewport.value.copy(_size)
      u.uStepPx.value = WATER_LOOK.reflectStepPx * renderer.getPixelRatio()
      // Screen direction of world up at the view's focus (orthographic: the same everywhere).
      const f = cam.userData.focus instanceof THREE.Vector3 ? cam.userData.focus : _a.set(0, 0, 0)
      _a.copy(f).project(cam); _b.copy(f).setY(f.y + 100).project(cam)
      const dx = (_b.x - _a.x) * _size.x, dy = (_b.y - _a.y) * _size.y, l = Math.hypot(dx, dy)
      if (l > 1e-6) u.uUp.value.set(dx / l, dy / l)
      u.tBloom.value = bloomShared.texture
      u.uHasBloom.value = bloomShared.texture ? 1 : 0
    }
    return () => { built.mesh.onBeforeRender = () => {} }
  }, [built])

  useFrame(({ clock }) => {
    if (!built || !ready.current) return
    built.mesh.visible = themeUniforms.uDay.value < 0.5
    built.material.uniforms.uTime.value = reducedMotion ? 0 : clock.elapsedTime
  })

  return built ? <primitive object={built.mesh} /> : null
}
