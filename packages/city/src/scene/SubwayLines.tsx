import { useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import type { SubwayRoute } from "../types"

// All 29 routes become ONE ribbon mesh (one draw call). Width and bundle spacing
// are expressed in screen pixels and divided by the live ortho zoom in the shader,
// so ribbons stay ~constant on screen instead of fattening when you zoom in.
const WIDTH_PX = 3.5        // ribbon width on screen
const SPACING_PX = 5.0      // centre-to-centre spacing of bundled routes (leaves a ~1.5px dark gap)
const HALF = WIDTH_PX / 2
const GRID = 100            // corridor snap grid (scene units)
const ANGLE_BUCKETS = 6     // 30° direction buckets for corridor grouping
const CAP_SEGS = 6          // triangles per round join/cap

const vertexShader = /* glsl */ `
  attribute vec2 aOffset;   // lateral + cap offset in screen px
  attribute vec3 aColor;
  uniform float uZoom;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec3 pos = position;
    pos.x += aOffset.x / uZoom;
    pos.z += aOffset.y / uZoom;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`
const fragmentShader = /* glsl */ `
  varying vec3 vColor;
  void main() { gl_FragColor = vec4(vColor, 1.0); }
`

interface Seg { x0: number; z0: number; x1: number; z1: number; px: number; pz: number; routeId: string; color: [number, number, number] }

function corridorKey(x0: number, z0: number, x1: number, z1: number): string {
  const mx = Math.round((x0 + x1) / 2 / GRID)
  const mz = Math.round((z0 + z1) / 2 / GRID)
  let a = Math.atan2(z1 - z0, x1 - x0)
  if (a < 0) a += Math.PI // direction-agnostic
  const bucket = Math.round((a / Math.PI) * ANGLE_BUCKETS) % ANGLE_BUCKETS
  return `${mx}_${mz}_${bucket}`
}

function buildGeometry(routes: SubwayRoute[]): THREE.BufferGeometry {
  // 1. Collect every segment with its perpendicular and colour.
  const segs: Seg[] = []
  for (const route of routes) {
    const c = new THREE.Color(route.color)
    const color: [number, number, number] = [c.r, c.g, c.b]
    for (const shape of route.shapes) {
      for (let i = 0; i < shape.length - 1; i++) {
        const [x0, z0] = shape[i]
        const [x1, z1] = shape[i + 1]
        const dx = x1 - x0, dz = z1 - z0
        const len = Math.hypot(dx, dz)
        if (len < 1e-3) continue
        segs.push({ x0, z0, x1, z1, px: -dz / len, pz: dx / len, routeId: route.id, color })
      }
    }
  }

  // 2. Group by corridor; assign each route a lateral slot inside shared corridors.
  const corridor = new Map<string, Set<string>>()
  for (const s of segs) {
    const k = corridorKey(s.x0, s.z0, s.x1, s.z1)
    if (!corridor.has(k)) corridor.set(k, new Set())
    corridor.get(k)!.add(s.routeId)
  }

  const positions: number[] = []
  const offsets: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  let v = 0

  const pushVert = (x: number, z: number, ox: number, oz: number, c: [number, number, number]) => {
    positions.push(x, 0, z)
    offsets.push(ox, oz)
    colors.push(c[0], c[1], c[2])
    return v++
  }

  for (const s of segs) {
    const routesHere = [...corridor.get(corridorKey(s.x0, s.z0, s.x1, s.z1))!].sort()
    const n = routesHere.length
    const slot = routesHere.indexOf(s.routeId)
    const lateral = (slot - (n - 1) / 2) * SPACING_PX // px
    const { px, pz, color } = s

    // Quad: centre line offset laterally, ± half width.
    const a = pushVert(s.x0, s.z0, px * (lateral - HALF), pz * (lateral - HALF), color)
    const b = pushVert(s.x0, s.z0, px * (lateral + HALF), pz * (lateral + HALF), color)
    const d = pushVert(s.x1, s.z1, px * (lateral + HALF), pz * (lateral + HALF), color)
    const e = pushVert(s.x1, s.z1, px * (lateral - HALF), pz * (lateral - HALF), color)
    indices.push(a, b, d, a, d, e)

    // Round caps at both ends fill joins and round off termini.
    for (const [cxp, czp] of [[s.x0, s.z0], [s.x1, s.z1]] as const) {
      const centre = pushVert(cxp, czp, px * lateral, pz * lateral, color)
      let prev = -1, first = -1
      for (let j = 0; j <= CAP_SEGS; j++) {
        const t = (j / CAP_SEGS) * Math.PI * 2
        const ox = px * lateral + Math.cos(t) * HALF
        const oz = pz * lateral + Math.sin(t) * HALF
        const ring = pushVert(cxp, czp, ox, oz, color)
        if (j === 0) first = ring
        else indices.push(centre, prev, ring)
        prev = ring
      }
      if (first >= 0) indices.push(centre, prev, first)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute("aOffset", new THREE.Float32BufferAttribute(offsets, 2))
  geo.setAttribute("aColor", new THREE.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  return geo
}

export function SubwayLines({ routes }: { routes: SubwayRoute[] }) {
  const geometry = useMemo(() => buildGeometry(routes), [routes])
  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { uZoom: { value: 1 } },
  }), [])

  useFrame(({ camera }) => {
    const z = (camera as THREE.OrthographicCamera).zoom
    if (z) material.uniforms.uZoom.value = z
  })

  return <mesh geometry={geometry} material={material} frustumCulled={false} />
}
