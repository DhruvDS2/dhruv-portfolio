import { useEffect, useMemo } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import type { Station } from "../types"
import { COLORS, CORE_BOUNDS_LATLON, UNITS_PER_METRE } from "../constants"
import { project } from "../projection"

// Station entrances (CITY-BUILD C4): amber dashed verticals from each station on
// L2 (street) down to L1 (tracks), plus a small amber cap at the street end.
// Two draw calls: one merged lineSegments, one merged cap mesh.
//
// Which stations: the default-view core (CORE_BOUNDS_LATLON, the same box the
// camera frames) grown by MARGIN_M on every side, through the shared projection.
// The margin keeps entrances from stopping hard at the frame edge under parallax.
const MARGIN_M = 500
const DASH_PX = 3            // preview.html: setLineDash([3, 3]), 1px amber at 75%
const GAP_PX = 3
const CAP_W_PX = 6           // preview.html: fillRect(x − 3, y − 2, 6, 4)
const CAP_H_PX = 4
// Narrow canvases frame the city much smaller; caps shrink with √(width / 1440),
// floored at 0.6, the same rule as the subway ribbon core (SubwayLines.tsx).
const REF_WIDTH_PX = 1440
const MIN_VIEWPORT_FACTOR = 0.6

function coreBoxWithMargin() {
  const [xW, zN] = project(CORE_BOUNDS_LATLON.west, CORE_BOUNDS_LATLON.north)
  const [xE, zS] = project(CORE_BOUNDS_LATLON.east, CORE_BOUNDS_LATLON.south)
  const m = MARGIN_M * UNITS_PER_METRE
  return { minX: Math.min(xW, xE) - m, maxX: Math.max(xW, xE) + m, minZ: Math.min(zN, zS) - m, maxZ: Math.max(zN, zS) + m }
}

const lineVertex = /* glsl */ `
  attribute float aDown;      // world units below L2 (0 at the street, layerGap at the tracks)
  varying float vDown;
  void main() {
    vDown = aDown;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const lineFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uReach;       // progress × layerGap: how far down the line is drawn
  uniform float uPxPerUnit;   // screen px per world unit along a vertical
  uniform float uDash;
  uniform float uGap;
  varying float vDown;
  void main() {
    if (vDown > uReach) discard;
    if (mod(vDown * uPxPerUnit, uDash + uGap) > uDash) discard;
    gl_FragColor = vec4(uColor, uOpacity);
    #include <colorspace_fragment>
  }
`
const capVertex = /* glsl */ `
  attribute vec2 aCorner;     // (±1, ±1)
  uniform vec2 uViewport;     // CSS px
  uniform vec2 uHalfPx;       // half cap size in px
  void main() {
    vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    c.xy += aCorner * uHalfPx / (0.5 * uViewport) * c.w;
    gl_Position = c;
  }
`
const capFragment = /* glsl */ `
  uniform vec3 uColor;
  void main() {
    gl_FragColor = vec4(uColor, 1.0);
    #include <colorspace_fragment>
  }
`

interface EntrancesProps {
  stations: Station[]
  layerGap: number
  /** Intro "drop" (Phase 2): 0 = nothing drawn, 1 = full line. Lines draw down from L2. */
  progress?: number
}

export function Entrances({ stations, layerGap, progress = 1 }: EntrancesProps) {
  const { lines, caps } = useMemo(() => {
    const box = coreBoxWithMargin()
    const shown = stations.filter(s => s.x >= box.minX && s.x <= box.maxX && s.y >= box.minZ && s.y <= box.maxZ)

    const pos = new Float32Array(shown.length * 6), down = new Float32Array(shown.length * 2)
    const capPos = new Float32Array(shown.length * 12), corner = new Float32Array(shown.length * 8)
    const capIdx = new Uint32Array(shown.length * 6)
    shown.forEach((s, i) => {
      pos.set([s.x, layerGap, s.y, s.x, 0, s.y], i * 6)
      down.set([0, layerGap], i * 2)
      capPos.set([s.x, layerGap, s.y, s.x, layerGap, s.y, s.x, layerGap, s.y, s.x, layerGap, s.y], i * 12)
      corner.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8)
      const v = i * 4
      capIdx.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6)
    })
    const lines = new THREE.BufferGeometry()
    lines.setAttribute("position", new THREE.BufferAttribute(pos, 3))
    lines.setAttribute("aDown", new THREE.BufferAttribute(down, 1))
    const caps = new THREE.BufferGeometry()
    caps.setAttribute("position", new THREE.BufferAttribute(capPos, 3))
    caps.setAttribute("aCorner", new THREE.BufferAttribute(corner, 2))
    caps.setIndex(new THREE.BufferAttribute(capIdx, 1))
    return { lines, caps }
  }, [stations, layerGap])

  const { lineMat, capMat } = useMemo(() => {
    const color = new THREE.Color(COLORS.entrance)
    const lineMat = new THREE.ShaderMaterial({
      vertexShader: lineVertex,
      fragmentShader: lineFragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColor: { value: color },
        uOpacity: { value: COLORS.entranceOpacity },
        uReach: { value: 0 },
        uPxPerUnit: { value: 1 },
        uDash: { value: DASH_PX },
        uGap: { value: GAP_PX },
      },
    })
    const capMat = new THREE.ShaderMaterial({
      vertexShader: capVertex,
      fragmentShader: capFragment,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: color },
        uViewport: { value: new THREE.Vector2(1, 1) },
        uHalfPx: { value: new THREE.Vector2(CAP_W_PX / 2, CAP_H_PX / 2) },
      },
    })
    return { lineMat, capMat }
  }, [])
  useEffect(() => () => { lines.dispose(); caps.dispose() }, [lines, caps])
  useEffect(() => () => { lineMat.dispose(); capMat.dispose() }, [lineMat, capMat])

  // Screen-space dash: px per world unit along a vertical, measured every frame
  // (zoom and parallax both change it), so dashes stay 3px at any zoom.
  const a = useMemo(() => new THREE.Vector3(), [])
  const b = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    a.set(0, 0, 0).project(camera)
    b.set(0, layerGap, 0).project(camera)
    const px = Math.hypot(((b.x - a.x) * size.width) / 2, ((b.y - a.y) * size.height) / 2)
    lineMat.uniforms.uPxPerUnit.value = layerGap > 0 ? px / layerGap : 1
    lineMat.uniforms.uReach.value = Math.max(0, Math.min(1, progress)) * layerGap
    capMat.uniforms.uViewport.value.set(size.width, size.height)
    const f = Math.max(MIN_VIEWPORT_FACTOR, Math.min(1, Math.sqrt(size.width / REF_WIDTH_PX)))
    capMat.uniforms.uHalfPx.value.set((CAP_W_PX / 2) * f, (CAP_H_PX / 2) * f)
  })

  return (
    <>
      <lineSegments geometry={lines} material={lineMat} frustumCulled={false} />
      <mesh geometry={caps} material={capMat} frustumCulled={false} visible={progress > 0} />
    </>
  )
}
