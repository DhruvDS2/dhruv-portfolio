"use client"
// Street lights (city final run, decision 5; lane C2): amber points along the avenues and cross streets,
// placed like real poles (~36 m along each kerb, the two kerbs staggered) from the REAL street geometry:
// NYC Street Centerline inkn-q76z → scripts/data/streets.mjs → public/data/streets.bin (STR2 since R1, header
// there; it also carries the street glow's pieces, StreetGlow.tsx), clipped to the scope (bounds.json).
//
// ONE draw call: a THREE.Points with a small ShaderMaterial. Each light is a square of whole device
// pixels (1 CSS px), snapped to the pixel grid, flat colour, no falloff (R1: warm-white lamp heads, bright
// enough at close-ups for the night bloom; the amber glow under them is StreetGlow.tsx). Depth-tested against the buildings (a pole behind a block is hidden),
// depthWrite off, raycast off. Pole height = POLE_M × verticalScale, like every height in the city.
// LOD: each pole has a stable random rank; only the share whose spacing on screen stays ≥ MIN_GAP_PX is
// drawn, so the overview is a calm dotted grid and a close-up shows every pole. Fog: three's chunks.
// Theme: lit at night, off by day (themeUniforms.uDay). No per-frame JS beyond a few uniforms; static
// under reduced motion (nothing in it moves). Mounted on the street layer (City.tsx, stage 2).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { SCOPE, UNITS_PER_METRE, VERTICAL } from "../constants"
import { themeUniforms } from "../theme"
import { FOG_FRAGMENT, FOG_PARS_FRAGMENT, FOG_PARS_VERTEX, FOG_VERTEX, fogUniforms } from "./shaders/fog"
import { POINT_GLSL, pointViewport, pxPerUnit, smooth } from "./shaders/points"

/** streets.bin sits next to bounds.json (SCOPE.boundsUrl), like haze.bin. */
export const STREETS_URL = SCOPE.boundsUrl.replace(/[^/]*$/, "streets.bin")

export interface StreetsData {
  lights: { count: number; x: Int16Array; z: Int16Array }
  runs: { count: number; ax: Int16Array; az: Int16Array; bx: Int16Array; bz: Int16Array; lanes: Uint8Array; flags: Uint8Array }
  /** R1: street pieces for the night glow: seg = (ax, az, bx, bz) per piece, meta = (road class 0–3, paved width m). */
  glow: { count: number; seg: Int16Array; meta: Uint8Array }
}

/** STR2 → typed views (no copy). null if the buffer isn't an STR2 file (header in scripts/data/streets.mjs). */
export function parseStreets(buf: ArrayBuffer): StreetsData | null {
  if (buf.byteLength < 16) return null
  const h = new DataView(buf)
  if (String.fromCharCode(h.getUint8(0), h.getUint8(1), h.getUint8(2), h.getUint8(3)) !== "STR2") return null
  const n = h.getUint32(4, true), m = h.getUint32(8, true), g = h.getUint32(12, true)
  if (buf.byteLength !== 16 + 4 * n + 10 * m + 10 * g) return null
  const r = 16 + 4 * n, q = r + 10 * m
  return {
    lights: { count: n, x: new Int16Array(buf, 16, n), z: new Int16Array(buf, 16 + 2 * n, n) },
    runs: {
      count: m,
      ax: new Int16Array(buf, r, m), az: new Int16Array(buf, r + 2 * m, m),
      bx: new Int16Array(buf, r + 4 * m, m), bz: new Int16Array(buf, r + 6 * m, m),
      lanes: new Uint8Array(buf, r + 8 * m, m), flags: new Uint8Array(buf, r + 9 * m, m),
    },
    glow: { count: g, seg: new Int16Array(buf, q, 4 * g), meta: new Uint8Array(buf, q + 8 * g, 2 * g) },
  }
}

const cache = new Map<string, Promise<StreetsData | null>>()
/** streets.bin, fetched once per URL (lights + cars share it); null on any failure (the city renders without). */
export function loadStreets(url: string = STREETS_URL): Promise<StreetsData | null> {
  let p = cache.get(url)
  if (!p) {
    p = fetch(url).then(r => (r.ok ? r.arrayBuffer() : null)).then(b => (b ? parseStreets(b) : null)).catch(() => null)
    cache.set(url, p)
  }
  return p
}

/** The data, once loaded (null until then or on failure). */
export function useStreets(url: string = STREETS_URL): StreetsData | null {
  const [data, setData] = useState<StreetsData | null>(null)
  useEffect(() => {
    let live = true
    loadStreets(url).then(d => { if (live) setData(d) })
    return () => { live = false }
  }, [url])
  return data
}

// Tuning (lane C2). Metres / CSS px.
const POLE_M = 8            // lamp height (× verticalScale)
const POLE_GAP_M = 18       // spacing of consecutive poles along a street (36 m per kerb, staggered)
const MIN_GAP_PX = 5        // CSS px: below this the LOD thins the poles
const MIN_KEEP = 0.15
const ALPHA = [0.5, 0.95] as const // overview → close-up (zoom factor 1 → 4)
// R1: the lamp heads are warm white (the glow under them is StreetGlow's amber): bright enough at close-ups
// to pass the night bloom's threshold.
const LAMP = "#FFD9A0"
const APPEAR_S = 0.8        // fade in after mounting (instant under reduced motion)
const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

const vertex = /* glsl */ `
  uniform float uVScale; uniform float uLift; uniform float uPx; uniform float uKeep;
  varying float vOn;
  ${POINT_GLSL}
  ${FOG_PARS_VERTEX}
  void main() {
    // position = (x, z, 0) in metres (int16 from streets.bin)
    float rank = pointHash(ivec2(position.xy));
    vOn = step(rank, uKeep);
    vec4 mvPosition = modelViewMatrix * vec4(position.x, uLift * uVScale, position.y, 1.0);
    gl_Position = pointSnap(projectionMatrix * mvPosition, uPx);
    gl_PointSize = vOn > 0.0 ? uPx : 0.0;
    ${FOG_VERTEX}
  }
`
const fragment = /* glsl */ `
  uniform vec3 uColor; uniform float uAlpha; uniform float uDay;
  varying float vOn;
  ${FOG_PARS_FRAGMENT}
  void main() {
    float a = uAlpha * vOn * (1.0 - uDay);
    if (a <= 0.003) discard;
    gl_FragColor = vec4(uColor, a);
    ${FOG_FRAGMENT}
  }
`

export function StreetLights({ verticalScale = VERTICAL.scaleDefault, reducedMotion = false, url = STREETS_URL }: {
  verticalScale?: number
  reducedMotion?: boolean
  url?: string
}) {
  const data = useStreets(url)
  const built = useMemo(() => {
    if (!data) return null
    const { count, x, z } = data.lights
    const xz = new Int16Array(count * 2)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (let i = 0; i < count; i++) {
      xz[2 * i] = x[i]; xz[2 * i + 1] = z[i]
      x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); z0 = Math.min(z0, z[i]); z1 = Math.max(z1, z[i])
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.BufferAttribute(xz, 2)) // (x, z) → position.xy
    // Real bounds (three sorts transparent objects by their sphere; computing it from this 2-component
    // position would give NaN).
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, 100, z1))
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere())
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment,
      uniforms: {
        ...fogUniforms(),
        uDay: themeUniforms.uDay,
        uVScale: { value: VERTICAL.scaleDefault * UNITS_PER_METRE },
        uLift: { value: POLE_M },
        uPx: { value: 1 },
        uKeep: { value: 1 },
        uAlpha: { value: 0 },
        uColor: { value: srgb(LAMP) },
        uPointViewport: { value: new THREE.Vector2(1, 1) },
      },
      transparent: true, depthWrite: false, fog: true,
    })
    const points = new THREE.Points(geo, material)
    points.frustumCulled = false
    points.raycast = () => {}
    points.name = "street-lights"
    points.visible = false
    return { points, material, geo }
  }, [data])
  useEffect(() => () => { built?.geo.dispose(); built?.material.dispose() }, [built])

  useEffect(() => {
    if (built) built.material.uniforms.uVScale.value = Math.max(0, verticalScale) * UNITS_PER_METRE
  }, [built, verticalScale])

  // Compile off the main thread, draw once ready (as the buildings do).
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
      // LOD: keep the share of poles whose screen spacing is ≥ MIN_GAP_PX.
      const gapPx = pxPerUnit(renderer, cam) * POLE_GAP_M * UNITS_PER_METRE
      u.uKeep.value = Math.min(1, Math.max(MIN_KEEP, gapPx / (MIN_GAP_PX * dpr)))
    }
    return () => { built.points.onBeforeRender = () => {} }
  }, [built])

  useFrame(({ clock, camera }) => {
    if (!built || !ready.current) return
    built.points.visible = true
    shownAt.current ??= clock.elapsedTime
    const appear = reducedMotion ? 1 : Math.min(1, (clock.elapsedTime - shownAt.current) / APPEAR_S)
    const zf = typeof camera.userData.zoomFactor === "number" ? camera.userData.zoomFactor : 1
    built.material.uniforms.uAlpha.value = appear * (ALPHA[0] + (ALPHA[1] - ALPHA[0]) * smooth(1, 4, zf))
  })

  return built ? <primitive object={built.points} /> : null
}
