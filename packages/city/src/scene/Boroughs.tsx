import { useMemo } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import type { BoroughData } from "../types"
import type { PlaneRect } from "./GridPlane"
import { THEME } from "../constants"
import { THEME_SCENE, themeUniforms } from "../theme"

// Every borough ring merged into ONE dashed lineSegments per layer (was one
// lineLoop per ring: 117 draw calls per layer). The dash pattern lives in the
// fragment shader, in screen pixels (lineDistance × live ortho zoom), so the
// dashes stay crisp at any zoom, like the mock's 3px/3px canvas dash. Lines fade
// out beyond the layer's plane rect instead of hanging in the void.
//
// Optional `fill` adds the land tint (COLORS.boroughFill) as one merged mesh.
//
// Theme (C5): both materials share themeUniforms.uDay. Light: the dashes turn ink-grey
// (THEME_SCENE.light.coast) and the land fill becomes THEME.light.land, nearly opaque, so the land
// reads lighter than the water around it.

const DASH_PX = 3
const GAP_PX = 3

const fadeChunk = /* glsl */ `
  uniform vec4 uRect;   // minX, minZ, maxX, maxZ
  uniform float uFade;  // fade distance beyond the rect, scene units
  float rectFade(vec2 p) {
    vec2 o = max(max(uRect.xy - p, p - uRect.zw), 0.0);
    return 1.0 - smoothstep(0.0, uFade, length(o));
  }
`

const lineVertex = /* glsl */ `
  attribute float lineDistance;
  varying float vDist;
  varying vec2 vXZ;
  void main() {
    vDist = lineDistance;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`
const lineFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColorDay;
  uniform float uDay;
  uniform float uDayK;
  uniform float uOpacity;
  uniform float uZoom;
  uniform float uDash;
  uniform float uGap;
  varying float vDist;
  varying vec2 vXZ;
  ${fadeChunk}
  void main() {
    if (mod(vDist * uZoom, uDash + uGap) > uDash) discard;
    float a = uOpacity * mix(1.0, uDayK, uDay) * rectFade(vXZ);
    if (a <= 0.001) discard;
    gl_FragColor = vec4(mix(uColor, uColorDay, uDay), a);
  }
`
const fillVertex = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`
const fillFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColorDay;
  uniform float uDay;
  uniform float uOpacity;
  uniform float uOpacityDay;
  varying vec2 vXZ;
  ${fadeChunk}
  void main() { gl_FragColor = vec4(mix(uColor, uColorDay, uDay), mix(uOpacity, uOpacityDay, uDay) * rectFade(vXZ)); }
`

// Drop a duplicated closing vertex so the loop doesn't get a zero-length segment.
function openRing(ring: [number, number][]): [number, number][] {
  if (ring.length > 2) {
    const a = ring[0], b = ring[ring.length - 1]
    if (a[0] === b[0] && a[1] === b[1]) return ring.slice(0, -1)
  }
  return ring
}

function buildLines(data: BoroughData): THREE.BufferGeometry {
  const pos: number[] = []
  const dist: number[] = []
  for (const borough of data.boroughs) {
    for (const raw of borough.rings) {
      const ring = openRing(raw)
      const n = ring.length
      if (n < 2) continue
      let d = 0
      for (let i = 0; i < n; i++) {
        const [x0, z0] = ring[i]
        const [x1, z1] = ring[(i + 1) % n]
        const len = Math.hypot(x1 - x0, z1 - z0)
        pos.push(x0, 0, z0, x1, 0, z1)
        dist.push(d, d + len)
        d += len
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute("lineDistance", new THREE.Float32BufferAttribute(dist, 1))
  geo.computeBoundingSphere()
  return geo
}

function buildFill(data: BoroughData): THREE.BufferGeometry {
  const pos: number[] = []
  for (const borough of data.boroughs) {
    for (const raw of borough.rings) {
      const ring = openRing(raw)
      if (ring.length < 3) continue
      const contour = ring.map(([x, z]) => new THREE.Vector2(x, z))
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
        for (const k of [a, b, c]) pos.push(ring[k][0], 0, ring[k][1])
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  geo.computeBoundingSphere()
  return geo
}

// sRGB components: these shaders write gl_FragColor straight to the sRGB canvas (no colour-space chunk).
const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

const rectVec = (r: PlaneRect) => new THREE.Vector4(r.minX, r.minZ, r.maxX, r.maxZ)

export function Boroughs({
  data,
  rect,
  lineOpacity,
  fillOpacity = 0,
  y = 0,
  order = 0,
}: {
  data: BoroughData
  rect: PlaneRect
  lineOpacity: number
  fillOpacity?: number // 0 = no fill mesh (saves the draw call)
  y?: number
  order?: number // renderOrder of the fill; the lines draw at order + 1
}) {
  const lines = useMemo(() => buildLines(data), [data])
  const hasFill = fillOpacity > 0
  const fill = useMemo(() => (hasFill ? buildFill(data) : null), [data, hasFill])
  const fade = 0.1 * Math.max(rect.maxX - rect.minX, rect.maxZ - rect.minZ)

  const lineMaterial = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: lineVertex,
    fragmentShader: lineFragment,
    uniforms: {
      uColor: { value: new THREE.Color("#ffffff") },
      uColorDay: { value: srgb(THEME_SCENE.light.coast) },
      uDay: themeUniforms.uDay,
      uDayK: { value: THEME_SCENE.light.coastK },
      uOpacity: { value: 0 },
      uZoom: { value: 1 },
      uDash: { value: DASH_PX },
      uGap: { value: GAP_PX },
      uRect: { value: new THREE.Vector4() },
      uFade: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
  }), [])
  const fillMaterial = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: fillVertex,
    fragmentShader: fillFragment,
    uniforms: {
      uColor: { value: new THREE.Color("#ffffff") },
      uColorDay: { value: srgb(THEME.light.land) },
      uDay: themeUniforms.uDay,
      uOpacity: { value: 0 },
      uOpacityDay: { value: THEME_SCENE.light.landFillOpacity },
      uRect: { value: new THREE.Vector4() },
      uFade: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  }), [])

  lineMaterial.uniforms.uOpacity.value = lineOpacity
  lineMaterial.uniforms.uRect.value.copy(rectVec(rect))
  lineMaterial.uniforms.uFade.value = fade
  fillMaterial.uniforms.uOpacity.value = fillOpacity
  fillMaterial.uniforms.uRect.value.copy(rectVec(rect))
  fillMaterial.uniforms.uFade.value = fade

  // Keep the dash pattern in screen pixels: per-frame work stays in the uniform.
  useFrame(({ camera }) => {
    const z = (camera as THREE.OrthographicCamera).zoom
    if (z) lineMaterial.uniforms.uZoom.value = z
  })

  return (
    <group position={[0, y, 0]}>
      {fill && <mesh geometry={fill} material={fillMaterial} renderOrder={order} frustumCulled={false} />}
      <lineSegments geometry={lines} material={lineMaterial} renderOrder={order + 1} frustumCulled={false} />
    </group>
  )
}
