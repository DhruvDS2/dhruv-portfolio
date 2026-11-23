"use client"
// The haze beyond the scope edge (city final run, decision 1; lane C1): a soft, out-of-focus
// suggestion of more city north of 110th St and across the East River, never interactive.
//
// Data: public/data/haze.bin (HAZ1, scripts/data/haze.mjs): ~6,000 REAL footprints the scope drops
// (Manhattan north of 110th + the other islands, the outer-borough towers), each with its oriented
// box, roof height and distance from the scope edge. Nothing is invented or jittered.
//
// Two draw calls, both plain three.js objects with a small ShaderMaterial (decision: proven
// primitives, no custom renderer):
//   1. silhouettes  one InstancedMesh of unit boxes (the real footprint, height capped at SIL_CAP_M),
//                   flat haze-coloured faces at very low alpha;
//   2. lights       one Points: a tiny, pixel-sharp (square, integer device px, no falloff, no halo)
//                   dim window light per footprint, at a seeded height inside its silhouette.
// Both fade with the precomputed distance from the scope edge (self-contained, so it reads right
// before lane C2's global fog lands) and include three's fog chunks (fog: true), so that fog applies
// on top once the scene has one. Theme: themeUniforms.uDay (0 night / 1 day): by day fewer, dimmer
// lights and lighter silhouettes (THEME.light). depthWrite off, raycast off, frustum culling off (the
// field always spans the view). No per-frame work: every input is a uniform.
import { useEffect, useMemo, useState } from "react"
import { useThree } from "@react-three/fiber"
import * as THREE from "three"
import { SCOPE, UNITS_PER_METRE, VERTICAL, WINDOWS } from "../constants"
import { palette, themeUniforms } from "../theme"

/** haze.bin sits next to bounds.json (SCOPE.boundsUrl). */
export const HAZE_URL = SCOPE.boundsUrl.replace(/[^/]*$/, "haze.bin")

// Tuning (C1). Distances are metres.
const FADE_M = 5000          // alpha and colour reach the haze tone by here (smoothstep from the edge)
const SIL_CAP_M = 20         // silhouettes are capped low: a real 20 m (≈ 6 floors) at most (36 m stacked into a wall north of 110th)
const SIL_MIN_M = 3
const SIL_ALPHA = 0.4        // × SCOPE.haze.maxOpacity at the edge (0.14)
const LIGHT_CSS_PX = 1.5     // → round(× dpr) device px, never under 1
const DAY_LIGHT_SHARE = 0.15 // share of lights still on by day
const DAY_LIGHT_DIM = 0.6    // their alpha × this by day
// R1 (REALISM RUN): at night the far shores read as a carpet of lights in the reference aerials: × this alpha
// (0.35 → ~0.84) and a brighter range than the facade windows' old one.
const NIGHT_LIGHT_K = 2.4
const NIGHT_BRIGHT = [0.72, 1.0] as const

export interface HazeData {
  count: number
  x: Int16Array; z: Int16Array        // oriented-box centre, metres
  hDm: Uint16Array; edgeM: Uint16Array // roof height (dm), distance from the scope edge (m)
  w: Uint8Array; d: Uint8Array; angle: Uint8Array; borough: Uint8Array
}

/** HAZ1 → typed views (no copy). null if the buffer isn't a HAZ1 file. */
export function parseHaze(buf: ArrayBuffer): HazeData | null {
  if (buf.byteLength < 12) return null
  const head = new DataView(buf)
  if (String.fromCharCode(head.getUint8(0), head.getUint8(1), head.getUint8(2), head.getUint8(3)) !== "HAZ1") return null
  const n = head.getUint32(4, true)
  if (buf.byteLength !== 12 + 12 * n) return null
  return {
    count: n,
    x: new Int16Array(buf, 12, n), z: new Int16Array(buf, 12 + 2 * n, n),
    hDm: new Uint16Array(buf, 12 + 4 * n, n), edgeM: new Uint16Array(buf, 12 + 6 * n, n),
    w: new Uint8Array(buf, 12 + 8 * n, n), d: new Uint8Array(buf, 12 + 9 * n, n),
    angle: new Uint8Array(buf, 12 + 10 * n, n), borough: new Uint8Array(buf, 12 + 11 * n, n),
  }
}

const cache = new Map<string, Promise<HazeData | null>>()
/** haze.bin, fetched once per URL; null on any failure (the city renders without it). */
export function loadHaze(url: string): Promise<HazeData | null> {
  let p = cache.get(url)
  if (!p) {
    p = fetch(url).then(r => (r.ok ? r.arrayBuffer() : null)).then(b => (b ? parseHaze(b) : null)).catch(() => null)
    cache.set(url, p)
  }
  return p
}

// Integer hash → [0, 1), three independent seeds per point (deterministic: same field every load).
function hash01(i: number, k: number): number {
  let h = (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca77)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB() // sRGB straight to gl_FragColor, as the buildings do

const silVertex = /* glsl */ `
  attribute float aEdge;
  uniform float uVScale;
  varying float vEdge;
  varying float vTop;
  #include <fog_pars_vertex>
  void main() {
    vec4 w = instanceMatrix * vec4(position, 1.0);
    w.y *= uVScale;
    vec4 mvPosition = modelViewMatrix * w;
    gl_Position = projectionMatrix * mvPosition;
    vEdge = aEdge;
    vTop = step(0.5, normal.y);
    #include <fog_vertex>
  }
`
const silFragment = /* glsl */ `
  uniform vec3 uSilDark; uniform vec3 uSilLight; uniform vec3 uHazeDark; uniform vec3 uHazeLight;
  uniform float uDay; uniform float uOpacity; uniform float uFadeM;
  varying float vEdge;
  varying float vTop;
  #include <fog_pars_fragment>
  void main() {
    float f = 1.0 - smoothstep(0.0, uFadeM, vEdge);
    vec3 sil = mix(uSilDark, uSilLight, uDay);
    vec3 haze = mix(uHazeDark, uHazeLight, uDay);
    vec3 c = mix(haze, sil, f);
    c = mix(c, min(c * 1.15 + 0.01, vec3(1.0)), vTop * (1.0 - uDay)); // night: roofs a touch lighter
    gl_FragColor = vec4(c, uOpacity * f);
    #include <fog_fragment>
  }
`
const lightVertex = /* glsl */ `
  attribute float aEdge;
  attribute vec3 aSeed;     // on/off, warm/cool, brightness
  uniform float uVScale; uniform float uPointPx; uniform float uFadeM; uniform float uDay; uniform float uDayShare;
  varying float vA;
  varying vec2 vSeed;
  #include <fog_pars_vertex>
  void main() {
    vec3 p = position;
    p.y *= uVScale;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float on = step(aSeed.x, mix(1.0, uDayShare, uDay));
    vA = (1.0 - smoothstep(0.0, uFadeM, aEdge)) * on;
    vSeed = aSeed.yz;
    gl_PointSize = vA > 0.0 ? uPointPx : 0.0;
    #include <fog_vertex>
  }
`
const lightFragment = /* glsl */ `
  uniform vec3 uWarm; uniform vec3 uCool; uniform float uCoolShare; uniform vec2 uBright;
  uniform float uOpacity; uniform float uDay; uniform float uDayDim; uniform float uNightK; uniform vec2 uNightBright;
  varying float vA;
  varying vec2 vSeed;
  #include <fog_pars_fragment>
  void main() {
    if (vA <= 0.002) discard;
    vec2 br = mix(uNightBright, uBright, uDay);
    vec3 c = mix(uWarm, uCool, step(vSeed.x, uCoolShare)) * mix(br.x, br.y, vSeed.y);
    gl_FragColor = vec4(c, min(1.0, uOpacity * vA * mix(uNightK, uDayDim, uDay)));
    #include <fog_fragment>
  }
`

const noRaycast = () => {}

interface Built { silhouettes: THREE.InstancedMesh; lights: THREE.Points; uVScale: { value: number }; uPointPx: { value: number }; dispose(): void }

function build(h: HazeData): Built {
  const n = h.count
  const dark = palette("dark"), light = palette("light")
  const uVScale = { value: VERTICAL.scaleDefault * UNITS_PER_METRE }
  const uPointPx = { value: 1 }
  const uFadeM = { value: FADE_M }
  const edge = Float32Array.from(h.edgeM)
  const silH = (i: number) => Math.min(SIL_CAP_M, Math.max(SIL_MIN_M, h.hDm[i] / 10))

  // 1. silhouettes
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  box.setAttribute("aEdge", new THREE.InstancedBufferAttribute(edge, 1))
  const silMat = new THREE.ShaderMaterial({
    vertexShader: silVertex, fragmentShader: silFragment,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uVScale, uFadeM, uDay: themeUniforms.uDay,
      uOpacity: { value: SCOPE.haze.maxOpacity * SIL_ALPHA },
      uSilDark: { value: srgb(dark.sideA) }, uSilLight: { value: srgb(light.sideB) },
      uHazeDark: { value: srgb(dark.haze) }, uHazeLight: { value: srgb(light.haze) },
    },
    transparent: true, depthWrite: false, fog: true, side: THREE.FrontSide,
  })
  const silhouettes = new THREE.InstancedMesh(box, silMat, n)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  const pos = new THREE.Vector3(), scl = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    q.setFromAxisAngle(up, (h.angle[i] / 256) * Math.PI)
    m.compose(pos.set(h.x[i], 0, h.z[i]), q, scl.set(h.w[i], silH(i), h.d[i]))
    silhouettes.setMatrixAt(i, m)
  }
  silhouettes.instanceMatrix.needsUpdate = true

  // 2. lights (y in metres; the shader scales it by uVScale, like the silhouettes)
  const p = new Float32Array(n * 3), seed = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    p[3 * i] = h.x[i]; p[3 * i + 2] = h.z[i]
    p[3 * i + 1] = silH(i) * (0.25 + 0.6 * hash01(i, 3))
    seed[3 * i] = hash01(i, 0); seed[3 * i + 1] = hash01(i, 1); seed[3 * i + 2] = hash01(i, 2)
  }
  const pts = new THREE.BufferGeometry()
  pts.setAttribute("position", new THREE.BufferAttribute(p, 3))
  pts.setAttribute("aEdge", new THREE.BufferAttribute(edge, 1))
  pts.setAttribute("aSeed", new THREE.BufferAttribute(seed, 3))
  const lightMat = new THREE.ShaderMaterial({
    vertexShader: lightVertex, fragmentShader: lightFragment,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uVScale, uPointPx, uFadeM, uDay: themeUniforms.uDay,
      uDayShare: { value: DAY_LIGHT_SHARE }, uDayDim: { value: DAY_LIGHT_DIM },
      uNightK: { value: NIGHT_LIGHT_K }, uNightBright: { value: new THREE.Vector2(...NIGHT_BRIGHT) },
      uOpacity: { value: SCOPE.haze.maxOpacity },
      uWarm: { value: srgb(WINDOWS.warm) }, uCool: { value: srgb(WINDOWS.cool) },
      uCoolShare: { value: WINDOWS.coolShare }, uBright: { value: new THREE.Vector2(...WINDOWS.brightness) },
    },
    transparent: true, depthWrite: false, fog: true,
  })
  const lights = new THREE.Points(pts, lightMat)

  for (const o of [silhouettes, lights]) { o.raycast = noRaycast; o.frustumCulled = false; o.matrixAutoUpdate = false; o.name = "haze" }
  silhouettes.renderOrder = -3 // after the land tint (Boroughs −4), before every other transparent layer
  lights.renderOrder = -2
  return {
    silhouettes, lights, uVScale, uPointPx,
    dispose() { box.dispose(); silMat.dispose(); silhouettes.dispose(); pts.dispose(); lightMat.dispose() },
  }
}

/** Mount once on the street (city) layer group. Loads haze.bin itself; renders nothing until it arrives. */
export function Haze({ url = HAZE_URL, verticalScale = VERTICAL.scaleDefault }: { url?: string; verticalScale?: number }) {
  const [data, setData] = useState<HazeData | null>(null)
  useEffect(() => {
    let live = true
    loadHaze(url).then(d => { if (live) setData(d) })
    return () => { live = false }
  }, [url])
  const built = useMemo(() => (data ? build(data) : null), [data])
  useEffect(() => () => built?.dispose(), [built])
  const dpr = useThree(s => s.viewport.dpr)
  const invalidate = useThree(s => s.invalidate)
  useEffect(() => {
    if (!built) return
    built.uVScale.value = verticalScale * UNITS_PER_METRE
    built.uPointPx.value = Math.max(1, Math.round(LIGHT_CSS_PX * dpr))
    invalidate()
  }, [built, verticalScale, dpr, invalidate])
  if (!built) return null
  return (
    <>
      <primitive object={built.silhouettes} />
      <primitive object={built.lights} />
    </>
  )
}
