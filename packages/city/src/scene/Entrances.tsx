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
// Train link (v1 part 4): when a train light passes under a station (Trains.tsx),
// that station's line and cap brighten by PULSE_BOOST for ~1 s, eased, through a
// per-vertex aPulse attribute (still two draw calls; uploaded only while a pulse runs).
//
// Ride descend (lane T2): the trip's origin entrance is held bright (entranceHold: a station id
// and a 0…1 level written by the ride every frame) while the camera drops through it. Same
// attribute, same boost, no extra draw call.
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
const PULSE_BOOST = 0.35     // peak brightening (colour and line opacity × 1.35)
const PULSE_RISE_S = 0.15    // ease-out up to the peak…
const PULSE_FALL_S = 0.85    // …then ease-in-out back to rest (~1 s in all)

function coreBoxWithMargin() {
  const [xW, zN] = project(CORE_BOUNDS_LATLON.west, CORE_BOUNDS_LATLON.north)
  const [xE, zS] = project(CORE_BOUNDS_LATLON.east, CORE_BOUNDS_LATLON.south)
  const m = MARGIN_M * UNITS_PER_METRE
  return { minX: Math.min(xW, xE) - m, maxX: Math.max(xW, xE) + m, minZ: Math.min(zN, zS) - m, maxZ: Math.max(zN, zS) + m }
}

/** The stations that get an entrance: the core box + MARGIN_M (Trains.tsx uses the same set). */
export function entranceStations(stations: readonly Station[]): Station[] {
  const box = coreBoxWithMargin()
  return stations.filter(s => s.x >= box.minX && s.x <= box.maxX && s.y >= box.minZ && s.y <= box.maxZ)
}

// Train → entrance link. Trains.tsx records `clock.elapsedTime` per station id when a
// train passes under it; Entrances reads it every frame. Kept on the r3f scene, so it
// is per canvas and needs no React state or extra props through <City>.
const PULSES_KEY = "cityEntrancePulses"
export function entrancePulses(scene: THREE.Object3D): Map<string, number> {
  let m = scene.userData[PULSES_KEY] as Map<string, number> | undefined
  if (!m) { m = new Map(); scene.userData[PULSES_KEY] = m }
  return m
}

// Ride descend → entrance link (lane T2): the ride writes { id, level } every frame; level 0 = off.
const HOLD_KEY = "cityEntranceHold"
export interface EntranceHold { id: string | null; level: number }
export function entranceHold(scene: THREE.Object3D): EntranceHold {
  let h = scene.userData[HOLD_KEY] as EntranceHold | undefined
  if (!h) { h = { id: null, level: 0 }; scene.userData[HOLD_KEY] = h }
  return h
}

// Pulse level (0…1) from its phase in seconds; phase ≥ RISE + FALL is rest.
function pulseLevel(p: number): number {
  if (p < PULSE_RISE_S) { const x = p / PULSE_RISE_S; return 1 - (1 - x) * (1 - x) }
  const x = Math.min(1, (p - PULSE_RISE_S) / PULSE_FALL_S)
  return 1 - x * x * (3 - 2 * x)
}
// Phase at which the rise reaches `level`, so a re-trigger mid-pulse rises from where it is.
const risePhase = (level: number) => PULSE_RISE_S * (1 - Math.sqrt(Math.max(0, 1 - level)))

const lineVertex = /* glsl */ `
  attribute float aDown;      // world units below L2 (0 at the street, layerGap at the tracks)
  attribute float aPulse;     // train link, 0…1
  varying float vDown;
  varying float vPulse;
  void main() {
    vDown = aDown;
    vPulse = aPulse;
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
  uniform float uBoost;
  varying float vDown;
  varying float vPulse;
  void main() {
    if (vDown > uReach) discard;
    if (mod(vDown * uPxPerUnit, uDash + uGap) > uDash) discard;
    float k = 1.0 + uBoost * vPulse;
    gl_FragColor = vec4(min(uColor * k, vec3(1.0)), min(1.0, uOpacity * k));
    #include <colorspace_fragment>
  }
`
const capVertex = /* glsl */ `
  attribute vec2 aCorner;     // (±1, ±1)
  attribute float aPulse;     // train link, 0…1
  uniform vec2 uViewport;     // CSS px
  uniform vec2 uHalfPx;       // half cap size in px
  varying float vPulse;
  void main() {
    vPulse = aPulse;
    vec4 c = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    c.xy += aCorner * uHalfPx / (0.5 * uViewport) * c.w;
    gl_Position = c;
  }
`
const capFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uBoost;
  varying float vPulse;
  void main() {
    gl_FragColor = vec4(min(uColor * (1.0 + uBoost * vPulse), vec3(1.0)), 1.0);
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
  const { lines, caps, shown } = useMemo(() => {
    const shown = entranceStations(stations)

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
    lines.setAttribute("aPulse", new THREE.BufferAttribute(new Float32Array(shown.length * 2), 1).setUsage(THREE.DynamicDrawUsage))
    const caps = new THREE.BufferGeometry()
    caps.setAttribute("position", new THREE.BufferAttribute(capPos, 3))
    caps.setAttribute("aCorner", new THREE.BufferAttribute(corner, 2))
    caps.setAttribute("aPulse", new THREE.BufferAttribute(new Float32Array(shown.length * 4), 1).setUsage(THREE.DynamicDrawUsage))
    caps.setIndex(new THREE.BufferAttribute(capIdx, 1))
    return { lines, caps, shown }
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
        uBoost: { value: PULSE_BOOST },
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
        uBoost: { value: PULSE_BOOST },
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
  // Per-station pulse phase (s since the peak's start; ≥ RISE + FALL = at rest) and
  // the last trigger time already seen.
  const pulse = useMemo(() => ({
    phase: new Float32Array(shown.length).fill(PULSE_RISE_S + PULSE_FALL_S),
    seen: new Float64Array(shown.length).fill(-Infinity),
    active: false,
  }), [shown])
  useFrame(({ camera, size, scene, clock }, delta) => {
    a.set(0, 0, 0).project(camera)
    b.set(0, layerGap, 0).project(camera)
    const px = Math.hypot(((b.x - a.x) * size.width) / 2, ((b.y - a.y) * size.height) / 2)
    lineMat.uniforms.uPxPerUnit.value = layerGap > 0 ? px / layerGap : 1
    lineMat.uniforms.uReach.value = Math.max(0, Math.min(1, progress)) * layerGap
    capMat.uniforms.uViewport.value.set(size.width, size.height)
    const f = Math.max(MIN_VIEWPORT_FACTOR, Math.min(1, Math.sqrt(size.width / REF_WIDTH_PX)))
    capMat.uniforms.uHalfPx.value.set((CAP_W_PX / 2) * f, (CAP_H_PX / 2) * f)

    // Train link: advance running pulses, start new ones, upload only while any runs.
    const pulses = scene.userData[PULSES_KEY] as Map<string, number> | undefined
    const hold = scene.userData[HOLD_KEY] as EntranceHold | undefined
    const holding = !!hold?.id && hold.level > 0
    if (!pulses?.size && !pulse.active && !holding) return
    const rest = PULSE_RISE_S + PULSE_FALL_S, dt = Math.min(delta, 0.1)
    const lineA = lines.getAttribute("aPulse") as THREE.BufferAttribute
    const capA = caps.getAttribute("aPulse") as THREE.BufferAttribute
    const la = lineA.array as Float32Array, ca = capA.array as Float32Array
    let any = false
    for (let i = 0; i < shown.length; i++) {
      const t = pulses?.get(shown[i].id)
      let p = pulse.phase[i]
      if (t !== undefined && t > pulse.seen[i]) {
        pulse.seen[i] = t
        p = p < rest ? Math.min(p, risePhase(pulseLevel(p))) : 0
        if (clock.elapsedTime - t > rest) p = rest // stale (e.g. after a pause)
      } else if (p < rest) p += dt
      pulse.phase[i] = p
      let g = p < rest ? pulseLevel(p) : 0
      if (holding && shown[i].id === hold!.id) g = Math.max(g, Math.min(1, hold!.level))
      if (g > 0) any = true
      if (la[i * 2] !== g) {
        la[i * 2] = la[i * 2 + 1] = g
        ca[i * 4] = ca[i * 4 + 1] = ca[i * 4 + 2] = ca[i * 4 + 3] = g
        lineA.needsUpdate = capA.needsUpdate = true
      }
    }
    pulse.active = any
  })

  return (
    <>
      <lineSegments geometry={lines} material={lineMat} frustumCulled={false} />
      <mesh geometry={caps} material={capMat} frustumCulled={false} visible={progress > 0} />
    </>
  )
}
