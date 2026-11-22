// The journey: the ten stops as ONE subway-style line (no React).
//
// Geometry: every leg's samples (globe.bin ARCS, or geo.mjs buildLeg at runtime when the bin
// doesn't match the stops) become one ribbon mesh, one draw call. Each sample gets two vertices
// (side −1/+1) that the vertex shader pushes apart in SCREEN space: constant width at every
// zoom, miter joins (limit 2×), the same technique as the city's subway ribbons.
// Per vertex aT = leg index + t along the leg, so one uniform cuts the line (drawProgress) and
// another dims everything after the active stop.
// Occlusion: a fragment is discarded when the ray from the camera hits the sphere before it
// (ray–sphere test in view space), so the far side of a leg hides behind the globe.
import * as THREE from "three"
import { buildLeg, type Leg } from "./geo.mjs"
import { writeLatLon } from "./sphere"
import { GLOBE_COLORS, ORDER, RIBBON, STOPS } from "./constants"
import { hexToRgb } from "./materials"
import type { GlobeBin } from "./globebin"
import type { GlobeStop } from "./types"

export interface Journey {
  /** stop unit vectors, globe-local, 3 per stop */
  units: Float32Array
  legs: Leg[]
  /** true when the legs came from globe.bin (precomputed), false when built at runtime */
  fromBin: boolean
}

/**
 * The stops' positions and the legs between them. Uses globe.bin's precomputed legs when its
 * STOP section is exactly these stops (same ids, same coordinates to float32 precision);
 * otherwise builds them with the same code the data script uses.
 */
export function resolveJourney(stops: readonly GlobeStop[], bin: GlobeBin | null): Journey {
  const units = new Float32Array(stops.length * 3)
  stops.forEach((s, i) => writeLatLon(s.lat, s.lon, units, i * 3))
  const same =
    !!bin &&
    bin.stops.length === stops.length &&
    bin.legs.length === Math.max(0, stops.length - 1) &&
    bin.stops.every((b, i) => {
      const s = stops[i]
      return !!s && b.slug === s.id && Math.abs(b.lat - s.lat) < 1e-4 && Math.abs(b.lon - s.lon) < 1e-4
    })
  if (same && bin) return { units, legs: bin.legs, fromBin: true }
  const legs: Leg[] = []
  for (let i = 0; i + 1 < stops.length; i++) {
    const a = stops[i]!
    const b = stops[i + 1]!
    legs.push(buildLeg(a.lat, a.lon, b.lat, b.lon))
  }
  return { units, legs, fromBin: false }
}

/** One ribbon mesh for every leg. */
export function createRibbonGeometry(legs: readonly Leg[]): THREE.BufferGeometry {
  let nv = 0
  let ni = 0
  for (const l of legs) {
    const m = l.points.length / 3
    if (m < 2) continue
    nv += m * 2
    ni += (m - 1) * 6
  }
  const position = new Float32Array(nv * 3)
  const prev = new Float32Array(nv * 3)
  const next = new Float32Array(nv * 3)
  const side = new Float32Array(nv)
  const tAttr = new Float32Array(nv)
  const index = new Uint32Array(ni)
  let v = 0
  let e = 0
  legs.forEach((l, li) => {
    const P = l.points
    const m = P.length / 3
    if (m < 2) return
    const base = v
    for (let k = 0; k < m; k++) {
      const kp = Math.max(0, k - 1)
      const kn = Math.min(m - 1, k + 1)
      for (const s of [-1, 1]) {
        for (let c = 0; c < 3; c++) {
          const x = P[k * 3 + c]!
          position[v * 3 + c] = x
          // Extrapolate past the ends so the end vertices still get a direction.
          prev[v * 3 + c] = k > 0 ? P[kp * 3 + c]! : 2 * x - P[kn * 3 + c]!
          next[v * 3 + c] = k < m - 1 ? P[kn * 3 + c]! : 2 * x - P[kp * 3 + c]!
        }
        side[v] = s
        tAttr[v] = li + k / (m - 1)
        v++
      }
    }
    for (let k = 0; k < m - 1; k++) {
      const a = base + k * 2
      index.set([a, a + 1, a + 3, a, a + 3, a + 2], e)
      e += 6
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.BufferAttribute(position, 3))
  g.setAttribute("aPrev", new THREE.BufferAttribute(prev, 3))
  g.setAttribute("aNext", new THREE.BufferAttribute(next, 3))
  g.setAttribute("aSide", new THREE.BufferAttribute(side, 1))
  g.setAttribute("aT", new THREE.BufferAttribute(tAttr, 1))
  g.setIndex(new THREE.BufferAttribute(index, 1))
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2)
  return g
}

const ribbonVertex = /* glsl */ `
  attribute vec3 aPrev;
  attribute vec3 aNext;
  attribute float aSide;
  attribute float aT;
  uniform vec2 uViewport;     // CSS px
  uniform float uHalf;        // half the full width (core/2 + casing), CSS px
  varying float vSide;
  varying float vT;
  varying vec3 vView;

  vec2 toPx(vec4 c) { return c.xy / c.w * 0.5 * uViewport; }

  void main() {
    mat4 mvp = projectionMatrix * modelViewMatrix;
    vec4 c = mvp * vec4(position, 1.0);
    vec2 sc = toPx(c);
    vec2 d0 = sc - toPx(mvp * vec4(aPrev, 1.0));
    vec2 d1 = toPx(mvp * vec4(aNext, 1.0)) - sc;
    float l0 = length(d0), l1 = length(d1);
    d0 = l0 > 1e-5 ? d0 / l0 : (l1 > 1e-5 ? d1 / l1 : vec2(1.0, 0.0));
    d1 = l1 > 1e-5 ? d1 / l1 : d0;
    vec2 n0 = vec2(-d0.y, d0.x), n1 = vec2(-d1.y, d1.x);
    vec2 m = n0 + n1;
    float ml = length(m);
    m = ml > 1e-5 ? m / ml : n0;
    float miter = 1.0 / max(dot(m, n0), 0.5);
    c.xy += m * miter * aSide * uHalf / (0.5 * uViewport) * c.w;
    gl_Position = c;
    vSide = aSide;
    vT = aT;
    vView = (modelViewMatrix * vec4(position, 1.0)).xyz;
  }
`

const ribbonFragment = /* glsl */ `
  uniform vec3 uAccent;
  uniform vec3 uCasing;
  uniform float uCoreFrac;    // core half-width / uHalf
  uniform float uProgress;    // legs drawn (aT ≤ this is drawn)
  uniform float uActive;      // legs with index ≥ this are dimmed
  uniform float uDim;
  uniform vec3 uCenter;       // sphere centre, view space
  uniform float uRadius;      // sphere radius, view units
  uniform float uOrtho;       // 1 = orthographic camera
  varying float vSide;
  varying float vT;
  varying vec3 vView;

  void main() {
    if (vT > uProgress) discard;
    // Behind the globe? Ray from the camera through this point, against the sphere.
    vec3 ro = uOrtho > 0.5 ? vec3(vView.xy, 0.0) : vec3(0.0);
    vec3 rd = uOrtho > 0.5 ? vec3(0.0, 0.0, -1.0) : normalize(vView);
    vec3 oc = ro - uCenter;
    float b = dot(oc, rd);
    float disc = b * b - (dot(oc, oc) - uRadius * uRadius);
    if (disc > 0.0) {
      float tHit = -b - sqrt(disc);
      if (tHit < dot(vView - ro, rd) - 1e-3 * uRadius) discard;
    }
    float d = abs(vSide);
    float aa = max(fwidth(d), 1e-4);
    float core = 1.0 - smoothstep(uCoreFrac - 0.5 * aa, uCoreFrac + 0.5 * aa, d);
    if (vT >= uActive) {
      // dimmed: the core only, at 30%, no casing
      float a = uDim * core;
      if (a <= 0.003) discard;
      gl_FragColor = vec4(uAccent, a);
    } else {
      float a = 1.0 - smoothstep(1.0 - aa, 1.0, d);
      gl_FragColor = vec4(mix(uCasing, uAccent, core), a);
    }
  }
`

export function createRibbonMaterial(accent: string = GLOBE_COLORS.accent): THREE.ShaderMaterial {
  const half = RIBBON.coreCss / 2 + RIBBON.casingCss
  return new THREE.ShaderMaterial({
    vertexShader: ribbonVertex,
    fragmentShader: ribbonFragment,
    uniforms: {
      uViewport: { value: new THREE.Vector2(1, 1) },
      uHalf: { value: half },
      uCoreFrac: { value: RIBBON.coreCss / 2 / half },
      uAccent: { value: hexToRgb(accent) },
      uCasing: { value: hexToRgb(GLOBE_COLORS.bg) },
      uProgress: { value: 1e9 },
      uActive: { value: 1e9 },
      uDim: { value: RIBBON.dimAlpha },
      uCenter: { value: new THREE.Vector3() },
      uRadius: { value: 1 },
      uOrtho: { value: 1 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
}

// ── station dots ─────────────────────────────────────────────────────────────
// One instanced quad mesh: a dot per stop (kind 0: white ring, dark centre; bigger when
// active), plus for the "now" stop a static red ring (kind 1) and the pulse ring (kind 2).
// Each quad is centred on its stop's screen position, snapped to the device-pixel grid, sized
// in CSS px. Per-instance alpha (facing, draw progress) is written by the scene each frame.
const stopsVertex = /* glsl */ `
  attribute vec3 aPos;     // globe-local unit vector
  attribute float aKind;   // 0 dot, 1 now ring, 2 pulse ring
  attribute float aIndex;  // stop index
  attribute float aAlpha;  // per-frame fade
  uniform vec2 uViewport;  // device px
  uniform float uDpr;
  uniform float uActive;
  uniform float uPulseR;
  varying vec2 vLocal;     // CSS px from the centre
  varying float vKind;
  varying float vAlpha;
  varying float vR;        // dot radius / ring radius, CSS px

  void main() {
    vKind = aKind;
    vAlpha = aAlpha;
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(aPos, 1.0);
    vec2 px = (clip.xy / clip.w * 0.5 + 0.5) * uViewport;
    px = floor(px + 0.5);
    float r = aKind < 0.5
      ? (abs(aIndex - uActive) < 0.5 ? ${STOPS.activeRadius.toFixed(2)} : ${STOPS.radius.toFixed(2)})
      : (aKind < 1.5 ? ${STOPS.nowRing.toFixed(2)} : uPulseR);
    vR = r;
    float halfSize = r + 2.0;
    vec2 off = position.xy * 2.0 * halfSize;  // plane spans −0.5..0.5
    vLocal = off;
    px += off * uDpr;
    clip.xy = (px / uViewport * 2.0 - 1.0) * clip.w;
    gl_Position = clip;
  }
`

const stopsFragment = /* glsl */ `
  uniform vec3 uRing;
  uniform vec3 uFill;
  uniform vec3 uNow;
  uniform float uDpr;
  uniform float uPulseAlpha;
  varying vec2 vLocal;
  varying float vKind;
  varying float vAlpha;
  varying float vR;

  void main() {
    if (vAlpha <= 0.003) discard;
    float d = length(vLocal);
    float aa = 1.0 / uDpr;  // one device px, in CSS px
    if (vKind < 0.5) {
      float edge = 1.0 - smoothstep(vR - 0.5 * aa, vR + 0.5 * aa, d);
      float ring = smoothstep(vR - ${STOPS.ring.toFixed(2)} - 0.5 * aa, vR - ${STOPS.ring.toFixed(2)} + 0.5 * aa, d);
      float a = edge * vAlpha;
      if (a <= 0.003) discard;
      gl_FragColor = vec4(mix(uFill, uRing, ring), a);
      return;
    }
    float w = vKind < 1.5 ? ${STOPS.nowRingWidth.toFixed(2)} : ${STOPS.pulse.widthPx.toFixed(2)};
    float k = 1.0 - smoothstep(0.5 * w - 0.5 * aa, 0.5 * w + 0.5 * aa, abs(d - vR));
    float a = k * vAlpha * (vKind < 1.5 ? 1.0 : uPulseAlpha);
    if (a <= 0.003) discard;
    gl_FragColor = vec4(uNow, a);
  }
`

export interface StopsMesh {
  mesh: THREE.Mesh
  material: THREE.ShaderMaterial
  alpha: THREE.InstancedBufferAttribute
  /** instance index of each stop's dot (= stop index) and of the now rings (−1 if none) */
  nowRing: number
  pulse: number
  dispose(): void
}

export function createStopsMesh(units: Float32Array, nowIndex: number): StopsMesh {
  const n = units.length / 3
  const extra = nowIndex >= 0 ? 2 : 0
  const count = n + extra
  const quad = new THREE.PlaneGeometry(1, 1)
  const geo = new THREE.InstancedBufferGeometry()
  geo.setIndex(quad.index)
  geo.setAttribute("position", quad.getAttribute("position"))
  const pos = new Float32Array(count * 3)
  const kind = new Float32Array(count)
  const idx = new Float32Array(count)
  pos.set(units)
  for (let i = 0; i < n; i++) idx[i] = i
  if (nowIndex >= 0) {
    for (let k = 0; k < 2; k++) {
      const j = n + k
      pos[j * 3] = units[nowIndex * 3]!
      pos[j * 3 + 1] = units[nowIndex * 3 + 1]!
      pos[j * 3 + 2] = units[nowIndex * 3 + 2]!
      kind[j] = k + 1
      idx[j] = nowIndex
    }
  }
  geo.setAttribute("aPos", new THREE.InstancedBufferAttribute(pos, 3))
  geo.setAttribute("aKind", new THREE.InstancedBufferAttribute(kind, 1))
  geo.setAttribute("aIndex", new THREE.InstancedBufferAttribute(idx, 1))
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(count), 1)
  alpha.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute("aAlpha", alpha)
  geo.instanceCount = count
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2)

  const material = new THREE.ShaderMaterial({
    vertexShader: stopsVertex,
    fragmentShader: stopsFragment,
    uniforms: {
      uViewport: { value: new THREE.Vector2(1, 1) },
      uDpr: { value: 1 },
      uActive: { value: -1 },
      uPulseR: { value: STOPS.pulse.fromPx },
      uPulseAlpha: { value: 0 },
      uRing: { value: hexToRgb(GLOBE_COLORS.stopRing) },
      uFill: { value: hexToRgb(GLOBE_COLORS.bg) },
      uNow: { value: hexToRgb(GLOBE_COLORS.now) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.renderOrder = ORDER.stops
  return {
    mesh, material, alpha,
    nowRing: nowIndex >= 0 ? n : -1,
    pulse: nowIndex >= 0 ? n + 1 : -1,
    dispose: () => { quad.dispose(); geo.dispose(); material.dispose() },
  }
}

/** Pulse ring at time t (s): radius (CSS px, eased out) and alpha (fades out each loop). */
export function pulseAt(t: number): { radius: number; alpha: number } {
  const P = STOPS.pulse
  const k = (t / P.periodS) % 1
  const eased = 1 - (1 - k) * (1 - k)
  return { radius: P.fromPx + (P.toPx - P.fromPx) * eased, alpha: P.peakAlpha * (1 - k) }
}
