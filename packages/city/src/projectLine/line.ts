// The project line itself: ONE screen-space ribbon mesh (one draw call). Same approach as
// the subway ribbons (scene/SubwayLines.tsx): the centre line is in scene units, the width
// is CSS px and extruded in the vertex shader (miter joins, round end caps), with a 1px dark
// casing so the line reads over the grey roofs. Drawn on top of the buildings (depthTest
// off), like the landmark markers: at 4× vertical scale a street-level line would vanish
// between the towers, and the stations on it are click targets.
import * as THREE from "three"
import { COLORS } from "../constants"
import { THEME_SCENE, themeUniforms } from "../theme"
import type { LinePath } from "./path"

export const LINE_STYLE = {
  // Teal, not an MTA colour: COLORS.marker (#4FD1B5), the small-marker teal. The slab teal
  // (#2E6E5E) is ~1.3:1 against the building tops (#3A3F47) and disappears at 2px wide.
  color: COLORS.marker,
  casing: COLORS.lineGap,   // the subway's dark lane gap, so both line systems share one look
  // Light theme (C5, via uDay): deep teal on a white casing, so it reads on the light roofs.
  colorDay: THEME_SCENE.light.marker,
  casingDay: THEME_SCENE.light.casing,
  coreFrac: 0.8,            // × the subway ribbon's colour core (ribbonWidth): a thinner line
  casingPx: 1,
  opacity: 0.95,
  renderOrder: 38,          // under the landmark markers (40) and labels (41)
} as const

const CAP_SEGS = 12

const vertex = /* glsl */ `
  attribute vec2 aPrev;
  attribute vec2 aNext;
  attribute vec3 aEdge;      // (side −1/0/1, capX, capY)
  attribute float aS;        // arc length from the north end (m)
  uniform vec2 uViewport;    // CSS px
  uniform float uCore;       // colour width, px
  uniform float uCasing;     // casing width each side, px
  varying float vDist;       // 0 on the centre line, 1 at the outer edge
  varying float vS;
  vec2 toPx(vec4 c) { return c.xy / c.w * 0.5 * uViewport; }
  void main() {
    mat4 mvp = projectionMatrix * modelViewMatrix;
    vec4 c = mvp * vec4(position, 1.0);
    vec2 sc = toPx(c);
    vec2 d0 = sc - toPx(mvp * vec4(aPrev.x, position.y, aPrev.y, 1.0));
    vec2 d1 = toPx(mvp * vec4(aNext.x, position.y, aNext.y, 1.0)) - sc;
    float l0 = length(d0), l1 = length(d1);
    d0 = l0 > 1e-5 ? d0 / l0 : (l1 > 1e-5 ? d1 / l1 : vec2(1.0, 0.0));
    d1 = l1 > 1e-5 ? d1 / l1 : d0;
    vec2 n0 = vec2(d0.y, -d0.x), n1 = vec2(d1.y, -d1.x);
    vec2 m = n0 + n1;
    float ml = length(m);
    m = ml > 1e-5 ? m / ml : n0;
    float miter = 1.0 / max(dot(m, n0), 0.5);
    float halfAll = 0.5 * uCore + uCasing;
    vec2 off = m * miter * aEdge.x * halfAll + aEdge.yz * halfAll;
    c.xy += off / (0.5 * uViewport) * c.w;
    gl_Position = c;
    vDist = abs(aEdge.x) + length(aEdge.yz);
    vS = aS;
  }
`

// sRGB in, sRGB out (no colour-space chunk), like the subway ribbons and the markers.
const fragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCasingColor;
  uniform vec3 uColorDay;
  uniform vec3 uCasingColorDay;
  uniform float uDay;
  uniform float uCoreFrac;   // core half-width / total half-width
  uniform float uReveal;     // intro: drawn up to this arc length (m)
  uniform float uOpacity;
  varying float vDist;
  varying float vS;
  void main() {
    if (vS > uReveal) discard;
    float aa = fwidth(vDist);
    float t = smoothstep(uCoreFrac - aa * 0.5, uCoreFrac + aa * 0.5, vDist);
    float edge = 1.0 - smoothstep(1.0 - aa, 1.0, vDist);
    vec3 core = mix(uColor, uColorDay, uDay), casing = mix(uCasingColor, uCasingColorDay, uDay);
    gl_FragColor = vec4(mix(core, casing, t), uOpacity * edge);
  }
`

const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

export function createLineMesh(path: LinePath) {
  const n = path.x.length
  const nv = n * 3 + 2 * (CAP_SEGS + 1)
  const ni = (n - 1) * 12 + 2 * CAP_SEGS * 3
  const position = new Float32Array(nv * 3), prev = new Float32Array(nv * 2), next = new Float32Array(nv * 2)
  const edge = new Float32Array(nv * 3), sA = new Float32Array(nv)
  const index = new Uint32Array(ni)
  const X = path.x, Z = path.z
  const prevOf = (k: number): [number, number] => (k > 0 ? [X[k - 1], Z[k - 1]] : [2 * X[0] - X[1], 2 * Z[0] - Z[1]])
  const nextOf = (k: number): [number, number] =>
    (k < n - 1 ? [X[k + 1], Z[k + 1]] : [2 * X[n - 1] - X[n - 2], 2 * Z[n - 1] - Z[n - 2]])
  let v = 0, e = 0
  const put = (k: number, ex: number, ey: number, ez: number) => {
    const [px, pz] = prevOf(k), [qx, qz] = nextOf(k)
    position.set([X[k], 0, Z[k]], v * 3)
    prev.set([px, pz], v * 2); next.set([qx, qz], v * 2)
    edge.set([ex, ey, ez], v * 3)
    sA[v] = path.s[k]
    return v++
  }
  for (let k = 0; k < n; k++) { put(k, -1, 0, 0); put(k, 0, 0, 0); put(k, 1, 0, 0) }
  for (let k = 0; k < n - 1; k++) {
    const L0 = k * 3, C0 = L0 + 1, R0 = L0 + 2, L1 = L0 + 3, C1 = L0 + 4, R1 = L0 + 5
    index.set([L0, C0, C1, L0, C1, L1, C0, R0, R1, C0, R1, C1], e)
    e += 12
  }
  for (const k of [0, n - 1]) {
    const c = put(k, 0, 0, 0)
    for (let j = 0; j < CAP_SEGS; j++) {
      const a = (j / CAP_SEGS) * Math.PI * 2
      put(k, 0, Math.cos(a), Math.sin(a))
    }
    for (let j = 0; j < CAP_SEGS; j++) { index.set([c, c + 1 + j, c + 1 + ((j + 1) % CAP_SEGS)], e); e += 3 }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3))
  geometry.setAttribute("aPrev", new THREE.BufferAttribute(prev, 2))
  geometry.setAttribute("aNext", new THREE.BufferAttribute(next, 2))
  geometry.setAttribute("aEdge", new THREE.BufferAttribute(edge, 3))
  geometry.setAttribute("aS", new THREE.BufferAttribute(sA, 1))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))

  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uViewport: { value: new THREE.Vector2(1, 1) },
      uCore: { value: 2 },
      uCasing: { value: LINE_STYLE.casingPx },
      uCoreFrac: { value: 0.5 },
      uReveal: { value: 0 },
      uOpacity: { value: LINE_STYLE.opacity },
      uColor: { value: srgb(LINE_STYLE.color) },
      uCasingColor: { value: srgb(LINE_STYLE.casing) },
      uColorDay: { value: srgb(LINE_STYLE.colorDay) },
      uCasingColorDay: { value: srgb(LINE_STYLE.casingDay) },
      uDay: themeUniforms.uDay,
    },
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = LINE_STYLE.renderOrder
  return {
    mesh,
    material,
    /** Per frame: widths in CSS px (already × zoom scale), reveal in metres of arc length. */
    update(viewportW: number, viewportH: number, corePx: number, casingPx: number, revealM: number) {
      const u = material.uniforms
      u.uViewport.value.set(viewportW, viewportH)
      u.uCore.value = corePx
      u.uCasing.value = casingPx
      u.uCoreFrac.value = (0.5 * corePx) / (0.5 * corePx + casingPx)
      u.uReveal.value = revealM
    },
    dispose() { geometry.dispose(); material.dispose() },
  }
}
