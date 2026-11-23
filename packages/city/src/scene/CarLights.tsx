"use client"
// Moving car lights on the avenues (city final run, decision 5; lane C2). Real traffic directions: the
// runs in public/data/streets.bin (scripts/data/streets.mjs) are the avenues of NYC Street Centerline
// inkn-q76z turned into the direction cars drive by the segment's `trafdir` (FT = along the digitized
// direction, TF = against it, TW = both ways, each on its own right-hand half), chained and straightened.
//
// ONE draw call: a THREE.Points, one vertex per car. Cars are placed on the runs here, once, from the
// data (sparse: one per CAR_SPACING_M of lane, seeded, so every visit is the same traffic); the vertex
// shader moves each one along its run by time (s = fract(phase + t · speed / length)), fading in and out
// over the last metres of a run. No per-frame JS loop over cars: per frame only uTime and the camera's
// heading are written. Colour from what the camera sees of a car: a car driving away shows its red tail
// lights, a car coming toward the camera its white headlights (so a one-way avenue reads all red or all
// white, and a two-way avenue both). Points are whole device pixels, snapped, flat, no halo (no glow).
// By day the cars are small grey dots. Hidden entirely under reduced motion (nothing on the map drifts).
import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { COLORS, THEME, UNITS_PER_METRE, VERTICAL } from "../constants"
import { themeUniforms } from "../theme"
import { FOG_FRAGMENT, FOG_PARS_FRAGMENT, FOG_PARS_VERTEX, FOG_VERTEX, fogUniforms } from "./shaders/fog"
import { POINT_GLSL, pointViewport, pxPerUnit, smooth } from "./shaders/points"
import { STREETS_URL, useStreets, type StreetsData } from "./StreetLights"

// Tuning (lane C2). Metres, m/s, CSS px.
const CAR_SPACING_M = 150    // mean gap between cars in one lane (sparse)
const LANE_M = 3.3           // lane width
const SPEED = [9, 14] as const // 20–31 mph (posted 25 mph on the avenues)
const LIFT_M = 1             // light height (× verticalScale)
const FADE_M = 12            // fade at a run's ends
const MIN_GAP_PX = 5         // CSS px between cars along an avenue: below it the LOD thins them
const MIN_KEEP = 0.2
const ALPHA = [0.5, 0.85] as const // overview → close-up
const APPEAR_S = 0.8
// Colours: headlights a warm white (DESIGN: never pure white), tail lights a dim red, by day grey.
const HEAD = COLORS.ink
const TAIL = "#C8343A"
const DAY = THEME.light.ink2
const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

// Integer hash → [0, 1) (deterministic placement).
function hash01(i: number, k: number): number {
  let h = (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca77)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Cars on the runs: position = (phase, speed m/s, lateral offset m), aRun = (ax, az, bx, bz). */
export function placeCars(runs: StreetsData["runs"]) {
  let n = 0
  const per = new Uint16Array(runs.count)
  for (let r = 0; r < runs.count; r++) {
    const len = Math.hypot(runs.bx[r] - runs.ax[r], runs.bz[r] - runs.az[r])
    per[r] = Math.max(0, Math.round((len * runs.lanes[r]) / CAR_SPACING_M + hash01(r, 9) - 0.5))
    n += per[r]
  }
  const car = new Float32Array(n * 3), run = new Float32Array(n * 4)
  let i = 0
  for (let r = 0; r < runs.count; r++) {
    const lanes = Math.max(1, runs.lanes[r]), half = runs.flags[r] & 1
    for (let k = 0; k < per[r]; k++, i++) {
      const lane = Math.min(lanes - 1, Math.floor(hash01(i, 2) * lanes))
      car[3 * i] = hash01(i, 0)
      car[3 * i + 1] = SPEED[0] + (SPEED[1] - SPEED[0]) * hash01(i, 1)
      // One-way: lanes centred on the centreline. Two-way: this direction's lanes on its right half.
      car[3 * i + 2] = (half ? lane + 0.5 : lane - (lanes - 1) / 2) * LANE_M
      run.set([runs.ax[r], runs.az[r], runs.bx[r], runs.bz[r]], 4 * i)
    }
  }
  return { count: n, car, run }
}

const vertex = /* glsl */ `
  attribute vec4 aRun;
  uniform float uTime; uniform float uVScale; uniform float uLift; uniform float uPx; uniform float uKeep;
  uniform vec2 uCamFwd;
  varying float vA;
  varying float vTail;
  ${POINT_GLSL}
  ${FOG_PARS_VERTEX}
  void main() {
    vec2 a = aRun.xy, d = aRun.zw - aRun.xy;
    float len = max(length(d), 1.0);
    vec2 t = d / len, right = vec2(-t.y, t.x);       // right-hand side of the driving direction (y up)
    float s = fract(position.x + uTime * position.y / len) * len;
    vec2 p = a + t * s + right * position.z;
    vec4 mvPosition = modelViewMatrix * vec4(p.x, uLift * uVScale, p.y, 1.0);
    gl_Position = pointSnap(projectionMatrix * mvPosition, uPx);
    float keep = step(pointHash(ivec2(gl_VertexID, 7)), uKeep);
    vA = keep * smoothstep(0.0, ${FADE_M.toFixed(1)}, s) * smoothstep(0.0, ${FADE_M.toFixed(1)}, len - s);
    vTail = step(0.0, dot(t, uCamFwd));               // driving away from the camera → tail lights
    gl_PointSize = vA > 0.01 ? uPx : 0.0;
    ${FOG_VERTEX}
  }
`
const fragment = /* glsl */ `
  uniform vec3 uHead; uniform vec3 uTail; uniform vec3 uDayColor;
  uniform float uAlpha; uniform float uDay;
  varying float vA;
  varying float vTail;
  ${FOG_PARS_FRAGMENT}
  void main() {
    float a = uAlpha * vA * mix(1.0, 0.6, uDay);
    if (a <= 0.003) discard;
    gl_FragColor = vec4(mix(mix(uHead, uTail, vTail), uDayColor, uDay), a);
    ${FOG_FRAGMENT}
  }
`

const _fwd = new THREE.Vector3()
const _p = new THREE.Vector3()

export function CarLights({ verticalScale = VERTICAL.scaleDefault, reducedMotion = false, url = STREETS_URL }: {
  verticalScale?: number
  reducedMotion?: boolean
  url?: string
}) {
  const data = useStreets(url)
  const built = useMemo(() => {
    if (!data || data.runs.count === 0) return null
    const cars = placeCars(data.runs)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.BufferAttribute(cars.car, 3))
    geo.setAttribute("aRun", new THREE.BufferAttribute(cars.run, 4))
    // Real bounds from the runs (position holds car parameters, not places; three sorts transparent
    // objects by this sphere).
    const box = new THREE.Box3()
    for (let i = 0; i < cars.run.length; i += 2) box.expandByPoint(_p.set(cars.run[i], 0, cars.run[i + 1]))
    box.max.y = 20
    geo.boundingBox = box
    geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment,
      uniforms: {
        ...fogUniforms(),
        uDay: themeUniforms.uDay,
        uTime: { value: 0 },
        uVScale: { value: VERTICAL.scaleDefault * UNITS_PER_METRE },
        uLift: { value: LIFT_M },
        uPx: { value: 1 },
        uKeep: { value: 1 },
        uAlpha: { value: 0 },
        uCamFwd: { value: new THREE.Vector2(0, -1) },
        uHead: { value: srgb(HEAD) }, uTail: { value: srgb(TAIL) }, uDayColor: { value: srgb(DAY) },
        uPointViewport: { value: new THREE.Vector2(1, 1) },
      },
      transparent: true, depthWrite: false, fog: true,
    })
    const points = new THREE.Points(geo, material)
    points.frustumCulled = false
    points.raycast = () => {}
    points.name = "car-lights"
    points.visible = false
    return { points, material, geo, count: cars.count }
  }, [data])
  useEffect(() => () => { built?.geo.dispose(); built?.material.dispose() }, [built])

  useEffect(() => {
    if (built) built.material.uniforms.uVScale.value = Math.max(0, verticalScale) * UNITS_PER_METRE
  }, [built, verticalScale])

  const { gl, camera, scene } = useThree()
  const ready = useRef(false)
  const shownAt = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (!built) return
    let live = true
    built.points.visible = true
    const done = gl.compileAsync(built.points, camera, scene)
    built.points.visible = false
    done.catch(() => {}).then(() => { if (live) ready.current = true })
    return () => { live = false }
  }, [built, gl, camera, scene])

  useLayoutEffect(() => {
    if (!built) return
    const u = built.material.uniforms
    built.points.onBeforeRender = (renderer, _s, cam) => {
      pointViewport(renderer, u.uPointViewport)
      const dpr = renderer.getPixelRatio()
      u.uPx.value = Math.max(1, Math.round(dpr))
      // LOD: on an avenue with ~3 lanes the cars are ~CAR_SPACING_M / 3 apart; keep ≥ MIN_GAP_PX.
      const gapPx = pxPerUnit(renderer, cam) * (CAR_SPACING_M / 3) * UNITS_PER_METRE
      u.uKeep.value = Math.min(1, Math.max(MIN_KEEP, gapPx / (MIN_GAP_PX * dpr)))
      cam.getWorldDirection(_fwd)
      const l = Math.hypot(_fwd.x, _fwd.z)
      if (l > 1e-6) u.uCamFwd.value.set(_fwd.x / l, _fwd.z / l)
    }
    return () => { built.points.onBeforeRender = () => {} }
  }, [built])

  useFrame(({ clock, camera }) => {
    if (!built || !ready.current) return
    built.points.visible = !reducedMotion
    if (reducedMotion) return
    shownAt.current ??= clock.elapsedTime
    const u = built.material.uniforms
    u.uTime.value = clock.elapsedTime
    const appear = Math.min(1, (clock.elapsedTime - shownAt.current) / APPEAR_S)
    const zf = typeof camera.userData.zoomFactor === "number" ? camera.userData.zoomFactor : 1
    u.uAlpha.value = appear * (ALPHA[0] + (ALPHA[1] - ALPHA[0]) * smooth(1, 4, zf))
  })

  return built ? <primitive object={built.points} /> : null
}
