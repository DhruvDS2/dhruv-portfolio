"use client"
// Parks at night (REALISM RUN, lane R1): the REAL park trees as canopies and lamps along the REAL park paths, from
// scripts/data/parks.mjs → public/data/parks.bin (PRK1; datasets and fields in the script header):
//   trees  every NYC Parks Forestry tree point ('Full') standing in a green park (hn5i-inap ∩ enfh-gkve), drawn as
//          a round canopy whose size comes from the trunk's dbh (a rendering estimate, see the script);
//   lamps  points along the planimetric park paths (52n9-sdep) inside the parks.
// ONE draw call: a THREE.Points with both (a lamp is a point with crown 0). Canopies are screen-aligned discs of
// their real crown width on screen (≥ 1 device px), lightly shaded from above; at night dark green, a seeded
// share lit green (the reference aerial's lit plaza trees); by day a plain green (R2 may restyle the day).
// Lamps are small warm-white squares at night, bright enough to bloom (NightBloom.tsx); hidden by day.
// Heights scale with verticalScale like every height in the city. Depth-tested and depth-writing (opaque).
// The park ground and the water are one quad in Water.tsx (the same file's signed-distance grid).
// Nothing moves: reduced motion changes nothing. Mounted on the street layer (City.tsx, stage 2).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { SCOPE, UNITS_PER_METRE, VERTICAL } from "../constants"
import { themeUniforms } from "../theme"
import { FOG_FRAGMENT, FOG_PARS_FRAGMENT, FOG_PARS_VERTEX, FOG_VERTEX, fogUniforms } from "./shaders/fog"
import { POINT_GLSL, pointViewport } from "./shaders/points"

/** parks.bin sits next to bounds.json (SCOPE.boundsUrl), like streets.bin. */
export const PARKS_URL = SCOPE.boundsUrl.replace(/[^/]*$/, "parks.bin")

export interface ParksData {
  grid: { w: number; h: number; x0: number; z0: number; cell: number; waterMax: number; parkMax: number; data: Uint8Array }
  trees: { count: number; x: Int16Array; z: Int16Array; crownDm: Uint8Array }
  lamps: { count: number; x: Int16Array; z: Int16Array }
}

/** PRK1 → typed views (no copy). null if the buffer isn't a PRK1 file (layout in scripts/data/parks.mjs). */
export function parseParks(buf: ArrayBuffer): ParksData | null {
  if (buf.byteLength < 40) return null
  const v = new DataView(buf)
  if (String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3)) !== "PRK1") return null
  const w = v.getUint32(4, true), h = v.getUint32(8, true)
  const nT = v.getUint32(32, true), nL = v.getUint32(36, true)
  let o = 40
  // The grid is delta-coded along each row (parks.mjs): decode into a copy (one pass, a few ms).
  const coded = new Uint8Array(buf, o, w * h * 2), data = new Uint8Array(w * h * 2)
  for (let j = 0; j < h; j++) {
    let pw = 0, pp = 0
    for (let i = 0, k = j * w * 2; i < w; i++, k += 2) {
      pw = (pw + coded[k]) & 255; pp = (pp + coded[k + 1]) & 255
      data[k] = pw; data[k + 1] = pp
    }
  }
  o += w * h * 2
  o += o % 2
  const tx = new Int16Array(buf, o, nT); o += 2 * nT
  const tz = new Int16Array(buf, o, nT); o += 2 * nT
  const crownDm = new Uint8Array(buf, o, nT); o += nT
  o += o % 2
  const lx = new Int16Array(buf, o, nL); o += 2 * nL
  const lz = new Int16Array(buf, o, nL); o += 2 * nL
  if (o !== buf.byteLength) return null
  return {
    grid: { w, h, x0: v.getFloat32(12, true), z0: v.getFloat32(16, true), cell: v.getFloat32(20, true), waterMax: v.getFloat32(24, true), parkMax: v.getFloat32(28, true), data },
    trees: { count: nT, x: tx, z: tz, crownDm },
    lamps: { count: nL, x: lx, z: lz },
  }
}

const cache = new Map<string, Promise<ParksData | null>>()
export function loadParks(url: string = PARKS_URL): Promise<ParksData | null> {
  let p = cache.get(url)
  if (!p) {
    p = fetch(url).then(r => (r.ok ? r.arrayBuffer() : null)).then(b => (b ? parseParks(b) : null)).catch(() => null)
    cache.set(url, p)
  }
  return p
}
export function useParks(url: string = PARKS_URL): ParksData | null {
  const [data, setData] = useState<ParksData | null>(null)
  useEffect(() => {
    let live = true
    loadParks(url).then(d => { if (live) setData(d) })
    return () => { live = false }
  }, [url])
  return data
}

/** Tuning (R1). Metres / CSS px; colours display sRGB. */
export const PARK_LOOK = {
  lampM: 4,                 // lamp head height (× verticalScale)
  lampPx: [1, 2] as const,  // overview → close-up (zoom factor 1 → 3)
  lamp: "#FFE4B0",
  treeNight: ["#0E2014", "#183420"] as const,
  treeLit: "#2C6A3A",       // the share of canopies lit green from below
  treeLitShare: 0.14,
  treeDay: ["#46613A", "#5C7B45"] as const,
  maxPx: 40,
} as const

const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

const vertex = /* glsl */ `
  attribute vec3 aPt;        // x, z (metres), crown diameter (decimetres; 0 = a path lamp)
  uniform float uVScale;
  uniform float uDpr;
  uniform float uLampPx;
  uniform float uDay;
  varying float vLamp;
  varying float vSeed;
  ${POINT_GLSL}
  ${FOG_PARS_VERTEX}
  void main() {
    float crown = aPt.z * 0.1;
    vLamp = crown <= 0.0 ? 1.0 : 0.0;
    vSeed = pointHash(ivec2(aPt.xy));
    float hM = vLamp > 0.5 ? ${PARK_LOOK.lampM.toFixed(1)} : crown + 2.0;   // canopy centre ≈ trunk + half a crown
    vec4 mvPosition = modelViewMatrix * vec4(aPt.x, hM * uVScale, aPt.y, 1.0);
    vec4 clip = projectionMatrix * mvPosition;
    // Framebuffer px per metre at this point: orthographic (w = 1) or perspective (÷ w) alike.
    float pxPerM = projectionMatrix[0][0] * 0.5 * uPointViewport.x / clip.w;
    float size = vLamp > 0.5 ? (uDay > 0.5 ? 0.0 : uLampPx) : clamp(floor(crown * pxPerM + 0.5), uDpr, ${PARK_LOOK.maxPx.toFixed(1)} * uDpr);
    gl_Position = pointSnap(clip, size);
    gl_PointSize = size;
    ${FOG_VERTEX}
  }
`
const fragment = /* glsl */ `
  uniform float uDay;
  uniform vec3 uNight0; uniform vec3 uNight1; uniform vec3 uLit; uniform vec3 uDay0; uniform vec3 uDay1; uniform vec3 uLampCol;
  varying float vLamp;
  varying float vSeed;
  ${FOG_PARS_FRAGMENT}
  void main() {
    if (vLamp > 0.5) {
      gl_FragColor = vec4(uLampCol, 1.0);
    } else {
      vec2 p = gl_PointCoord * 2.0 - 1.0;
      float r2 = dot(p, p);
      if (r2 > 1.0) discard;
      float shade = 0.7 + 0.3 * clamp(dot(vec3(-p.x, p.y, sqrt(1.0 - r2)), normalize(vec3(-0.4, 0.5, 0.75))), 0.0, 1.0);
      vec3 night = vSeed < ${PARK_LOOK.treeLitShare} ? uLit : mix(uNight0, uNight1, fract(vSeed * 7.31));
      vec3 day = mix(uDay0, uDay1, fract(vSeed * 3.17));
      gl_FragColor = vec4(mix(night, day, uDay) * shade, 1.0);
    }
    ${FOG_FRAGMENT}
  }
`

export function Parks({ verticalScale = VERTICAL.scaleDefault, url = PARKS_URL }: { verticalScale?: number; url?: string }) {
  const data = useParks(url)
  const built = useMemo(() => {
    if (!data || data.trees.count + data.lamps.count === 0) return null
    const { trees, lamps } = data
    const n = trees.count + lamps.count
    const pts = new Int16Array(n * 3)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (let i = 0; i < trees.count; i++) { pts[3 * i] = trees.x[i]; pts[3 * i + 1] = trees.z[i]; pts[3 * i + 2] = trees.crownDm[i] }
    for (let i = 0; i < lamps.count; i++) { const k = 3 * (trees.count + i); pts[k] = lamps.x[i]; pts[k + 1] = lamps.z[i]; pts[k + 2] = 0 }
    for (let i = 0; i < n; i++) { x0 = Math.min(x0, pts[3 * i]); x1 = Math.max(x1, pts[3 * i]); z0 = Math.min(z0, pts[3 * i + 1]); z1 = Math.max(z1, pts[3 * i + 1]) }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("aPt", new THREE.BufferAttribute(pts, 3))
    geo.setDrawRange(0, n)
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, 200, z1))
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere())
    const material = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment,
      uniforms: {
        ...fogUniforms(),
        uDay: themeUniforms.uDay,
        uVScale: { value: VERTICAL.scaleDefault * UNITS_PER_METRE },
        uDpr: { value: 1 }, uLampPx: { value: 1 },
        uPointViewport: { value: new THREE.Vector2(1, 1) },
        uNight0: { value: srgb(PARK_LOOK.treeNight[0]) }, uNight1: { value: srgb(PARK_LOOK.treeNight[1]) },
        uLit: { value: srgb(PARK_LOOK.treeLit) }, uDay0: { value: srgb(PARK_LOOK.treeDay[0]) }, uDay1: { value: srgb(PARK_LOOK.treeDay[1]) },
        uLampCol: { value: srgb(PARK_LOOK.lamp) },
      },
      fog: true,
    })
    const points = new THREE.Points(geo, material)
    points.frustumCulled = false
    points.raycast = () => {}
    points.name = "park-trees-lamps"
    points.visible = false
    return { points, material, geo }
  }, [data])
  useEffect(() => () => { built?.geo.dispose(); built?.material.dispose() }, [built])
  useEffect(() => {
    if (built) built.material.uniforms.uVScale.value = Math.max(0, verticalScale) * UNITS_PER_METRE
  }, [built, verticalScale])

  const { gl, camera, scene } = useThree()
  const ready = useRef(false)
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
      u.uDpr.value = Math.max(1, Math.round(dpr))
      const zf = typeof cam.userData.zoomFactor === "number" ? cam.userData.zoomFactor : 1
      u.uLampPx.value = Math.max(1, Math.round(dpr)) * (zf >= 3 ? PARK_LOOK.lampPx[1] : PARK_LOOK.lampPx[0])
    }
    return () => { built.points.onBeforeRender = () => {} }
  }, [built])

  useFrame(() => {
    if (built && ready.current) built.points.visible = true
  })

  return built ? <primitive object={built.points} /> : null
}
