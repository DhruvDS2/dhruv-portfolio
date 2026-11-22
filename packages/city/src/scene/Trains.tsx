import { useEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import type { SubwayData } from "../types"
import { FRAMING } from "../constants"
import { RIBBON_MAX_LIFT, devXray, ribbonWidth, useDefaultZoom, type RibbonWidth, type RoutePath } from "./SubwayLines"
import { SUBWAY_FADE_GLSL, srgbOf } from "./subwayStyle"
import { entrancePulses } from "./Entrances"

// Train lights on L1 (v1 part 4, CITY-BUILD C5): small elongated pulses that run
// along the subway ribbons, each inside its own route's bundled lane.
//
//   look     a short bright segment (the train) with a soft tail fading behind it
//            over ~2 train lengths; route colour mixed 40% toward white, faded with
//            distance like the lines (subwayStyle.ts) and veiled by the L2 fill like
//            them. Hard-edged, normal alpha blend: no glow, no halo.
//   size     TRAIN_M at the default zoom; length and width scale with the ribbon
//            (√zoom), the width is exactly the ribbon's colour core.
//   lanes    the ribbon's own path data (buildRoutePaths): centre line + lane offset
//            in screen px along the path's right-hand normal, as in the ribbon shader.
//   motion   ping-pong along each route's longest GTFS shape; trapezoid speed profile;
//            0.5 s stops at the major interchanges; express routes 1.4× faster.
//   link     when a train's centre passes under an entrance station, Entrances.tsx
//            brightens that entrance for ~1 s (entrancePulses).
//   cost     ONE InstancedMesh (one draw call). Per train and frame the CPU writes 7
//            path samples into a small float texture; the vertex shader extrudes them.
//            Refs only, no React state. Not mounted at all under reduced motion.
//   ride     (lane T2) `dim`: per ribbon rank, the same array the ribbons dim with, so other
//            lines' trains dim with their lines during a ride. createTrainMesh() is shared with
//            the ride's lead light (travel/RideLayer.tsx), so both are the same look.

// ── timetable (pure) ─────────────────────────────────────────────────────────
// Train lines (paths, stops, timetables) are built in scene/trainLines.ts (pure; the subway
// loader worker runs it off the main thread, part 6). Trains.tsx only places and draws them.
import { TRAIN_M, clamp, trainLines, type Line } from "./trainLines"
import { whenIdle } from "./landmarks/state"
const TAIL_LENGTHS = 2           // tail behind the train at cruise speed, in train lengths

function moveAt(tau: number, d: number, v: number, a: number, out: { x: number; speed: number }) {
  if (d >= (v * v) / a) {
    const ta = v / a, dur = d / v + ta
    if (tau < ta) { out.x = 0.5 * a * tau * tau; out.speed = a * tau }
    else if (tau > dur - ta) { const r = Math.max(0, dur - tau); out.x = d - 0.5 * a * r * r; out.speed = a * r }
    else { out.x = 0.5 * v * ta + v * (tau - ta); out.speed = v }
  } else {
    const th = Math.sqrt(d / a)
    if (tau < th) { out.x = 0.5 * a * tau * tau; out.speed = a * tau }
    else { const r = Math.max(0, 2 * th - tau); out.x = d - 0.5 * a * r * r; out.speed = a * r }
  }
}

// Trains per line: the desktop counts, or (mobile) half of them in total: one per
// route first, the rest to the longest routes. The shuttles are the ones left out.
function counts(lines: Line[], mobile: boolean): number[] {
  const full = lines.map(l => l.trains)
  if (!mobile) return full
  const total = Math.ceil(full.reduce((a, b) => a + b, 0) / 2)
  const out = full.map((n): number => (n > 1 ? 1 : 0))
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = lines.map((l, i) => i).sort((i, j) => lines[j].path.length - lines[i].path.length)
  for (const i of order) if (left > 0 && out[i] < full[i] - 1) { out[i]++; left-- }
  for (const i of order) if (left > 0 && out[i] < full[i]) { out[i]++; left-- }
  return out
}

// Stable 0…1 offset per route, so routes sharing a corridor never move in lockstep.
function routeJitter(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  return ((h >>> 0) % 10007) / 10007
}

interface Train { line: Line; phase: number }
function placeTrains(lines: Line[], mobile: boolean): Train[] {
  const n = counts(lines, mobile), out: Train[] = []
  lines.forEach((line, i) => {
    for (let k = 0; k < n[i]; k++) out.push({ line, phase: ((routeJitter(line.path.id) + k / n[i]) % 1) * line.period })
  })
  return out
}

// Where a train is at time t: centre arc length, direction of travel, speed.
interface State { c: number; dir: number; speed: number; x: number }
function locate(line: Line, t: number, out: State) {
  const tt = ((t % line.period) + line.period) % line.period
  const legs = line.legs
  let lo = 0, hi = legs.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (legs[m].t0 <= tt) lo = m; else hi = m - 1 }
  const leg = legs[lo]
  out.dir = leg.dir
  if (leg.c0 === leg.c1) { out.c = leg.c0; out.speed = 0; return }
  moveAt(tt - leg.t0, Math.abs(leg.c1 - leg.c0), line.v, line.a, out)
  out.c = leg.c0 + leg.dir * out.x
}

// ── rendering ────────────────────────────────────────────────────────────────
export const SAMPLES = 7         // along the train: front, middle, rear, then 4 tail points
export const TEXELS = SAMPLES * 2 // per sample: (x, z, tx, tz) and (lane, u, 0, 0)
export const SAMPLE_U = [0, 0.5, 1, 1.5, 2, 2.5, 3] as const  // 0…1 train, 1…3 tail
export const TRAIN_LOOK = { trainM: TRAIN_M, tailLengths: TAIL_LENGTHS } as const
const MAX_RANKS = 32             // = SubwayLines MAX_ROUTES (ribbon ranks)
const WHITE_MIX = 0.4            // Dhruv: route colour mixed 40% toward white
export const HEAD_ALPHA = 0.9    // kept dim: the ribbon shows through a touch
export const TAIL_ALPHA = 0.5    // tail starts at this and eases to 0
export const RENDER_ORDER = -6.5        // after L1's planes and outlines, BEFORE the L2 fill (−6), so the street layer veils trains like the ribbons
const LIFT = RIBBON_MAX_LIFT + 2.0e-5

const vertexShader = /* glsl */ `
  attribute float aTrain;            // instance: texture row
  attribute vec3 aColor;             // instance: sRGB
  attribute float aRank;             // instance: ribbon rank (uDim index)
  uniform highp sampler2D uSamples;  // RGBA32F, ${TEXELS} × max trains
  uniform float uDim[${MAX_RANKS}];             // ride dimming per rank (1 = full)
  uniform vec2 uViewport;            // CSS px
  uniform float uHalf;               // half the train width, px (half the ribbon core)
  uniform float uSpacing;            // lane spacing, px (ribbonWidth().spacing)
  uniform float uLift;               // dev x-ray, as the ribbons
  varying float vU;
  varying vec3 vColor;
  varying float vFade;
  varying float vDim;
  ${SUBWAY_FADE_GLSL}
  void main() {
    int k = int(position.x + 0.5);
    int row = int(aTrain + 0.5);
    vec4 p = texelFetch(uSamples, ivec2(2 * k, row), 0);      // x, z, tangent x, tangent z
    vec4 q = texelFetch(uSamples, ivec2(2 * k + 1, row), 0);  // lane, u
    mat4 mvp = projectionMatrix * modelViewMatrix;
    vec4 c = mvp * vec4(p.x, 0.0, p.y, 1.0);
    vec2 d = (mvp * vec4(p.z, 0.0, p.w, 0.0)).xy * uViewport;
    float l = length(d);
    d = l > 1e-6 ? d / l : vec2(1.0, 0.0);
    vec2 n = vec2(d.y, -d.x);                                 // right-hand normal, as the ribbon
    vec2 off = n * (q.x * uSpacing + position.y * uHalf);
    c.xy += off / (0.5 * uViewport) * c.w;
    c.z -= (uLift + ${LIFT.toExponential(4)}) * c.w;          // just above every ribbon band
    gl_Position = c;
    vU = q.y;
    vColor = aColor;
    vFade = subwayFade((modelMatrix * vec4(p.x, 0.0, p.y, 1.0)).xz);
    vDim = uDim[int(aRank + 0.5)];
  }
`
// sRGB straight out, like the ribbons (subwayStyle.ts).
const fragmentShader = /* glsl */ `
  uniform float uHeadAlpha;
  uniform float uTailAlpha;
  varying float vU;
  varying vec3 vColor;
  varying float vFade;
  varying float vDim;
  ${SUBWAY_FADE_GLSL}
  void main() {
    float t = clamp((vU - 1.0) * 0.5, 0.0, 1.0);
    float a = (vU <= 1.0 ? uHeadAlpha : uTailAlpha * (1.0 - t) * (1.0 - t)) * vDim;
    if (a < 0.004) discard;
    gl_FragColor = vec4(subwayFadeMix(vColor, vFade), a);
  }
`

// Route colour mixed WHITE_MIX toward white, in sRGB (no SUBWAY_BRIGHTNESS: the train
// is meant to read brighter than its ribbon; dimness comes from HEAD_ALPHA, the
// distance fade and the L2 veil).
export function trainColor(hex: string): [number, number, number] {
  const [r, g, b] = srgbOf(hex)
  const m = (c: number) => c + (1 - c) * WHITE_MIX
  return [m(r), m(g), m(b)]
}

// Sample the path at arc length s into (x, z, tangent, lane).
function samplePath(p: RoutePath, s: number, out: Float32Array, o: number) {
  const S = p.s, n = S.length
  s = clamp(s, 0, p.length)
  let lo = 0, hi = n - 2
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m] <= s) lo = m; else hi = m - 1 }
  const seg = S[lo + 1] - S[lo], t = seg > 0 ? (s - S[lo]) / seg : 0
  const dx = p.x[lo + 1] - p.x[lo], dz = p.z[lo + 1] - p.z[lo], l = Math.hypot(dx, dz) || 1
  out[o] = p.x[lo] + dx * t
  out[o + 1] = p.z[lo] + dz * t
  out[o + 2] = dx / l
  out[o + 3] = dz / l
  out[o + 4] = p.lane[lo] + (p.lane[lo + 1] - p.lane[lo]) * t
}

/** Rank-indexed dim array at full strength (no ride). */
export const fullDim = () => new Float32Array(MAX_RANKS).fill(1)

/**
 * The train-light mesh: ONE InstancedMesh for up to `count` trains, the sample texture it reads and
 * that texture's data (TEXELS × 4 floats per train). Shared by the ambient trains and the ride's
 * lead light. `dim` (per ribbon rank) is referenced, not copied: write into it to dim.
 */
export function createTrainMesh(count: number, dim: Float32Array = fullDim()) {
  const max = Math.max(1, count)
  const g = new THREE.BufferGeometry()
  const pos = new Float32Array(SAMPLES * 2 * 3), idx: number[] = []
  for (let k = 0; k < SAMPLES; k++) {
    pos.set([k, -1, 0, k, 1, 0], k * 6)
    if (k < SAMPLES - 1) { const a = k * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2) }
  }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.setAttribute("aTrain", new THREE.InstancedBufferAttribute(Float32Array.from({ length: max }, (_, i) => i), 1))
  g.setAttribute("aColor", new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3))
  g.setAttribute("aRank", new THREE.InstancedBufferAttribute(new Float32Array(max), 1))
  const data = new Float32Array(TEXELS * 4 * max)
  const texture = new THREE.DataTexture(data, TEXELS, max, THREE.RGBAFormat, THREE.FloatType)
  texture.magFilter = texture.minFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uSamples: { value: texture },
      uViewport: { value: new THREE.Vector2(1, 1) },
      uHalf: { value: 1 },
      uSpacing: { value: 1 },
      uLift: { value: devXray() ? 0.5 : 0 },
      uHeadAlpha: { value: HEAD_ALPHA },
      uTailAlpha: { value: TAIL_ALPHA },
      uDim: { value: dim },
    },
  })
  const mesh = new THREE.InstancedMesh(g, material, max)
  mesh.frustumCulled = false
  mesh.renderOrder = RENDER_ORDER
  mesh.count = 0
  return { mesh, texture, data, material }
}

function TrainLights({ subway, dim }: { subway: SubwayData; dim?: Float32Array }) {
  const lines = useMemo(() => trainLines(subway), [subway])
  const max = useMemo(() => lines.reduce((a, l) => a + l.trains, 0), [lines])
  const mobile = useThree(s => s.size.width < FRAMING.mobileBreakpointPx)
  const trains = useMemo(() => placeTrains(lines, mobile), [lines, mobile])

  const { mesh, texture, data } = useMemo(() => createTrainMesh(max, dim), [max, dim])
  useEffect(() => () => {
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
    texture.dispose()
    mesh.dispose()
  }, [mesh, texture])

  // Per-train colours for the current set (desktop or mobile).
  useEffect(() => {
    const col = mesh.geometry.getAttribute("aColor") as THREE.InstancedBufferAttribute
    const rank = mesh.geometry.getAttribute("aRank") as THREE.InstancedBufferAttribute
    trains.forEach((tr, i) => { col.array.set(trainColor(tr.line.path.color), i * 3); rank.array[i] = tr.line.path.rank })
    col.needsUpdate = rank.needsUpdate = true
    mesh.count = trains.length
  }, [mesh, trains])

  const defaultZoom = useDefaultZoom()
  const width = useMemo<RibbonWidth>(() => ribbonWidth(1, 1440), [])
  const st = useMemo<State>(() => ({ c: 0, dir: 1, speed: 0, x: 0 }), [])
  const sample = useMemo(() => new Float32Array(5), [])
  const time = useRef(0)
  const prevC = useRef<Float64Array>(new Float64Array(0))

  useFrame(({ camera, size, scene, clock }, delta) => {
    if (!trains.length) return
    // Own clock: resuming after an off-screen pause continues where it stopped.
    time.current += Math.min(delta, 0.1)
    const zoom = (camera as THREE.OrthographicCamera).zoom || 1
    const zf = zoom / defaultZoom(camera)
    const w = ribbonWidth(zf, size.width, width)
    const u = (mesh.material as THREE.ShaderMaterial).uniforms
    u.uViewport.value.set(size.width, size.height)
    u.uHalf.value = 0.5 * w.core * w.scale
    u.uSpacing.value = w.spacing
    const len = (TRAIN_M * w.scale) / zf          // world length: screen length grows like the ribbon width

    if (prevC.current.length !== trains.length) prevC.current = new Float64Array(trains.length).fill(NaN)
    const prev = prevC.current
    const pulses = entrancePulses(scene)
    const linkOk = delta < 0.2                      // no flood of pulses after a stall
    for (let i = 0; i < trains.length; i++) {
      const tr = trains[i], line = tr.line, path = line.path
      locate(line, time.current + tr.phase, st)
      const tail = TAIL_LENGTHS * len * Math.min(1, st.speed / line.v)
      for (let k = 0; k < SAMPLES; k++) {
        const along = k < 3 ? (len * k) / 2 : len + (tail * (k - 2)) / 4     // distance behind the front
        samplePath(path, st.c + st.dir * (len / 2 - along), sample, 0)
        const o = (i * TEXELS + k * 2) * 4
        data[o] = sample[0]; data[o + 1] = sample[1]; data[o + 2] = sample[2]; data[o + 3] = sample[3]
        data[o + 4] = sample[4]; data[o + 5] = SAMPLE_U[k]
      }
      // Entrance link: the train's centre crossed a station since the last frame.
      const c0 = prev[i]
      if (linkOk && !Number.isNaN(c0) && c0 !== st.c) {
        const a = Math.min(c0, st.c), b = Math.max(c0, st.c), S = line.passS
        let lo = 0, hi = S.length
        while (lo < hi) { const m = (lo + hi) >> 1; if (S[m] <= a) lo = m + 1; else hi = m }
        for (let j = lo; j < S.length && S[j] <= b; j++) pulses.set(line.passIds[j], clock.elapsedTime)
      }
      prev[i] = st.c
    }
    texture.needsUpdate = true
  })

  return <primitive object={mesh} />
}

/**
 * Train lights along the subway ribbons (one draw call). Mount inside the L1 group.
 * Under reduced motion nothing is rendered and entrances stay static.
 * PERF-RUN item 4 (part 6): the trains start at the first idle moment after the scene appears,
 * so their mesh, textures and program never land in the frame that first draws the map.
 */
export function Trains({ subway, reducedMotion = false, dim }: { subway: SubwayData; reducedMotion?: boolean; dim?: Float32Array }) {
  const [go, setGo] = useState(false)
  useEffect(() => (reducedMotion ? undefined : whenIdle(() => setGo(true), 1500)), [reducedMotion])
  return reducedMotion || !go ? null : <TrainLights subway={subway} dim={dim} />
}

// Dev/report helper: the timetable summary (route, trains, speed, stops).
export function describeTrains(subway: SubwayData) {
  return trainLines(subway).map(l => ({
    id: l.path.id, km: Math.round(l.path.length / 100) / 10, trains: l.trains, mps: l.v,
    roundTripS: Math.round(l.period), stops: l.stops, entrancePasses: l.passIds.length,
  }))
}
