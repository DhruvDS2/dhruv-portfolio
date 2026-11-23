import { useEffect, useMemo } from "react"
import * as THREE from "three"
import { THEME } from "../constants"
import { themeUniforms } from "../theme"
import { srgbOf } from "./subwayStyle"

// Axis-aligned rectangle on the XZ plane (scene units). Sized by <City> from the
// land bounds + 15% (CITY-BUILD A3); the planes, grids and the borough fade share it.
export interface PlaneRect { minX: number; maxX: number; minZ: number; maxZ: number }

// One translucent layer (a slab): a fill plane (1 draw call) plus the grid AND the plane's
// outline merged into one lineSegments (1 draw call). Grid lines snap to world
// multiples of `step`, so the L1 and L2 grids line up vertically. Nothing is drawn
// outside `rect` (the grid is clipped to it, and the outline marks the edge, like
// the mock). Alphas are uniforms, so the ?tune panel never rebuilds geometry.
//
// City final run (lane C4): the colours follow the theme (themeUniforms.uDay: the dark tokens given
// as props, or THEME.light's land / ink), and an optional shared `fade` uniform scales the whole
// layer (the street layer's plane while it is lifted: travel/TripLayer.tsx, so the subway slab is
// seen clear between the layers; its 1 px slab edge is drawn there). Colours are written as sRGB
// (no colour-space chunk), like meshBasicMaterial's output.
const fillVertex = /* glsl */ `
  void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`
const fillFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColorLight;
  uniform float uOpacity;
  uniform float uFade;
  uniform float uDay;
  void main() { gl_FragColor = vec4(mix(uColor, uColorLight, uDay), uOpacity * uFade); }
`
const lineVertex = /* glsl */ `
  attribute float aEdge;
  varying float vEdge;
  void main() {
    vEdge = aEdge;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const lineFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColorLight;
  uniform float uGrid;
  uniform float uEdge;
  uniform float uFade;
  uniform float uDay;
  varying float vEdge;
  void main() { gl_FragColor = vec4(mix(uColor, uColorLight, uDay), mix(uGrid, uEdge, vEdge) * uFade); }
`

const LIGHT_FILL = srgbOf(THEME.light.land)
const LIGHT_LINE = srgbOf(THEME.light.ink)
const ONE = { value: 1 }

export function GridPlane({
  rect,
  step,
  y = 0,
  fillColor,
  fillOpacity,
  gridColor = "#ffffff",
  gridOpacity,
  edgeOpacity,
  order = 0,
  fade = ONE,
}: {
  rect: PlaneRect
  step: number
  y?: number
  fillColor: string
  fillOpacity: number
  gridColor?: string
  gridOpacity: number
  edgeOpacity: number
  order?: number // renderOrder of the fill; the lines draw at order + 1 (layers draw L1 → L2)
  fade?: { value: number }
}) {
  const geometry = useMemo(() => {
    const pos: number[] = []
    const edge: number[] = []
    const seg = (x0: number, z0: number, x1: number, z1: number, e: number) => {
      pos.push(x0, 0, z0, x1, 0, z1)
      edge.push(e, e)
    }
    const { minX, maxX, minZ, maxZ } = rect
    for (let x = Math.ceil(minX / step) * step; x < maxX; x += step) if (x > minX) seg(x, minZ, x, maxZ, 0)
    for (let z = Math.ceil(minZ / step) * step; z < maxZ; z += step) if (z > minZ) seg(minX, z, maxX, z, 0)
    seg(minX, minZ, maxX, minZ, 1)
    seg(maxX, minZ, maxX, maxZ, 1)
    seg(maxX, maxZ, minX, maxZ, 1)
    seg(minX, maxZ, minX, minZ, 1)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute("aEdge", new THREE.Float32BufferAttribute(edge, 1))
    geo.computeBoundingSphere()
    return geo
  }, [rect, step])
  useEffect(() => () => geometry.dispose(), [geometry])

  const { fillMaterial, lineMaterial } = useMemo(() => ({
    fillMaterial: new THREE.ShaderMaterial({
      vertexShader: fillVertex, fragmentShader: fillFragment, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Vector3() }, uColorLight: { value: new THREE.Vector3(...LIGHT_FILL) },
        uOpacity: { value: 0 }, uFade: fade, uDay: themeUniforms.uDay,
      },
    }),
    lineMaterial: new THREE.ShaderMaterial({
      vertexShader: lineVertex, fragmentShader: lineFragment, transparent: true, depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Vector3() }, uColorLight: { value: new THREE.Vector3(...LIGHT_LINE) },
        uGrid: { value: 0 }, uEdge: { value: 0 }, uFade: fade, uDay: themeUniforms.uDay,
      },
    }),
  }), [fade])
  useEffect(() => () => { fillMaterial.dispose(); lineMaterial.dispose() }, [fillMaterial, lineMaterial])
  fillMaterial.uniforms.uColor.value.set(...srgbOf(fillColor))
  fillMaterial.uniforms.uOpacity.value = fillOpacity
  lineMaterial.uniforms.uColor.value.set(...srgbOf(gridColor))
  lineMaterial.uniforms.uGrid.value = gridOpacity
  lineMaterial.uniforms.uEdge.value = edgeOpacity

  const w = rect.maxX - rect.minX
  const d = rect.maxZ - rect.minZ
  return (
    <group position={[0, y, 0]}>
      <mesh position={[(rect.minX + rect.maxX) / 2, 0, (rect.minZ + rect.maxZ) / 2]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={order} material={fillMaterial}>
        <planeGeometry args={[w, d]} />
      </mesh>
      <lineSegments geometry={geometry} material={lineMaterial} renderOrder={order + 1} />
    </group>
  )
}
