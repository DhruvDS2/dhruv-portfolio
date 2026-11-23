// Project stations: ONE instanced draw call. Each instance is a screen-space quad around its
// street-level anchor, pixel-snapped, a constant CSS-px size at every zoom:
//   featured  a full station marker: teal disc with a dark casing and a dark centre pip
//   others    a small teal dot with a dark casing
// Hover grows the marker and lifts its teal a little toward the ink colour (no glow).
// Drawn on top (depthTest off), like the line and the landmark markers.
import * as THREE from "three"
import { COLORS } from "../constants"
import { THEME_SCENE, themeUniforms } from "../theme"
import type { StationLayout } from "./path"

export const STATION_STYLE = {
  fill: COLORS.marker,      // #4FD1B5
  casing: COLORS.lineGap,   // the line's casing
  hoverTint: COLORS.ink,    // hover mixes hoverMix of this into the fill
  // Light theme (C5, via uDay): the line's deep teal and white casing; hover mixes toward the dark ink.
  fillDay: THEME_SCENE.light.marker,
  casingDay: THEME_SCENE.light.casing,
  hoverTintDay: THEME_SCENE.light.labelInk,
  hoverMix: 0.3,
  featuredPx: 11,           // disc diameter, CSS px (casing outside it)
  dotPx: 6,
  pipFrac: 0.36,            // featured centre pip, × the disc radius
  casingPx: 1.5,
  hoverGrow: 0.4,           // diameter × (1 + hoverGrow) when hovered
  hitPadPx: 6,              // pointer radius = disc radius + this
  renderOrder: 39,
} as const

const vertex = /* glsl */ `
  attribute vec3 aAnchor;  // L2-local street-level point
  attribute float aSize;   // disc diameter, CSS px
  attribute float aKind;   // 0 dot, 1 featured
  attribute float aHover;  // 0..1
  attribute float aAlpha;  // 0..1 (intro)
  uniform vec2 uViewport;  // drawing-buffer px
  uniform float uDpr;
  uniform float uCasingPx;
  uniform float uGrow;
  varying vec2 vLocal;     // CSS px from the centre
  varying float vR;        // disc radius, CSS px
  varying float vKind;
  varying float vHover;
  varying float vAlpha;
  void main() {
    vKind = aKind; vHover = aHover; vAlpha = aAlpha;
    vR = 0.5 * aSize * (1.0 + uGrow * aHover);
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(aAnchor, 1.0);
    vec2 px = (clip.xy / clip.w * 0.5 + 0.5) * uViewport;
    px = floor(px + 0.5);
    vec2 off = position.xy * 2.0 * (vR + uCasingPx + 1.0);  // plane spans −0.5..0.5
    vLocal = off;
    px += off * uDpr;
    clip.xy = (px / uViewport * 2.0 - 1.0) * clip.w;
    gl_Position = clip;
  }
`

const fragment = /* glsl */ `
  uniform vec3 uFill;
  uniform vec3 uCasing;
  uniform vec3 uTint;
  uniform vec3 uFillDay;
  uniform vec3 uCasingDay;
  uniform vec3 uTintDay;
  uniform float uDay;
  uniform float uMix;
  uniform float uCasingPx;
  uniform float uPip;
  varying vec2 vLocal;
  varying float vR;
  varying float vKind;
  varying float vHover;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.003) discard;
    float r = length(vLocal);
    float outer = 1.0 - smoothstep(vR + uCasingPx - 0.5, vR + uCasingPx + 0.5, r);
    if (outer <= 0.003) discard;
    vec3 casing = mix(uCasing, uCasingDay, uDay);
    vec3 fill = mix(mix(uFill, uFillDay, uDay), mix(uTint, uTintDay, uDay), uMix * vHover);
    float inDisc = 1.0 - smoothstep(vR - 0.5, vR + 0.5, r);
    vec3 col = mix(casing, fill, inDisc);
    if (vKind > 0.5) {
      float pip = 1.0 - smoothstep(vR * uPip - 0.5, vR * uPip + 0.5, r);
      col = mix(col, casing, pip);
    }
    gl_FragColor = vec4(col, outer * vAlpha);
  }
`

const srgb = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

/** Base disc diameter of a station, CSS px. */
export const stationPx = (featured: boolean) => (featured ? STATION_STYLE.featuredPx : STATION_STYLE.dotPx)

export function createStationMesh(stations: readonly StationLayout[]) {
  const n = stations.length
  const geo = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry(1, 1)
  geo.setIndex(quad.index)
  geo.setAttribute("position", quad.getAttribute("position"))
  const anchor = new Float32Array(n * 3), size = new Float32Array(n), kind = new Float32Array(n)
  stations.forEach((s, i) => {
    anchor.set([s.x, 0, s.z], i * 3)
    size[i] = stationPx(s.featured)
    kind[i] = s.featured ? 1 : 0
  })
  geo.setAttribute("aAnchor", new THREE.InstancedBufferAttribute(anchor, 3))
  geo.setAttribute("aSize", new THREE.InstancedBufferAttribute(size, 1))
  geo.setAttribute("aKind", new THREE.InstancedBufferAttribute(kind, 1))
  const hover = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
  hover.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute("aHover", hover)
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
  alpha.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute("aAlpha", alpha)
  geo.instanceCount = n

  const S = STATION_STYLE
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uViewport: { value: new THREE.Vector2(1, 1) },
      uDpr: { value: 1 },
      uCasingPx: { value: S.casingPx },
      uGrow: { value: S.hoverGrow },
      uFill: { value: srgb(S.fill) },
      uCasing: { value: srgb(S.casing) },
      uTint: { value: srgb(S.hoverTint) },
      uFillDay: { value: srgb(S.fillDay) },
      uCasingDay: { value: srgb(S.casingDay) },
      uTintDay: { value: srgb(S.hoverTintDay) },
      uDay: themeUniforms.uDay,
      uMix: { value: S.hoverMix },
      uPip: { value: S.pipFrac },
    },
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.renderOrder = S.renderOrder
  const buf = new THREE.Vector2()
  mesh.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(buf)
    material.uniforms.uViewport.value.copy(buf)
    material.uniforms.uDpr.value = renderer.getPixelRatio()
  }
  return {
    mesh,
    hover: hover.array as Float32Array,
    alpha: alpha.array as Float32Array,
    commit() { hover.needsUpdate = true; alpha.needsUpdate = true },
    dispose() { quad.dispose(); geo.dispose(); material.dispose() },
  }
}
