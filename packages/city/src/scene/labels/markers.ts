// Landmark markers + the "you are here" pulse (v1 part 5): ONE instanced draw call.
// Each instance is a screen-space quad around its anchor: a teal square (MARKER_STYLE.sizePx,
// pixel-snapped) or, for the pulse, a hard-edged red ring. Sizes are CSS px at every zoom.
// Drawn on top (depthTest off), like the labels, so the street-level Times Square pulse is
// visible behind the towers in front of it and a marker never hides from its own label.
// Colours are sRGB components written straight to gl_FragColor (as the buildings do).
// Theme (C5): the teal square deepens on the light land (MARKER_STYLE.colorDay, via uDay); the
// red ring is the 1 2 3 route colour in both themes.
import * as THREE from "three"
import { themeUniforms } from "../../theme"
import { MARKER_STYLE } from "./config"

const vertex = /* glsl */ `
  attribute vec3 aAnchor;  // L2-local anchor (roof point, or street level)
  attribute float aKind;   // 0 = marker square, 1 = pulse ring
  attribute float aLift;   // CSS px the centre sits above the anchor
  attribute float aAlpha;  // per-frame fade (tier, intro)
  uniform vec2 uViewport;  // drawing-buffer px
  uniform float uDpr;
  uniform float uSizePx;
  uniform float uRingPx;
  uniform float uRingW;
  varying vec2 vLocal;     // CSS px from the centre
  varying float vKind;
  varying float vAlpha;
  void main() {
    vKind = aKind;
    vAlpha = aAlpha;
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(aAnchor, 1.0);
    vec2 px = (clip.xy / clip.w * 0.5 + 0.5) * uViewport;
    px.y += aLift * uDpr;
    px = floor(px + 0.5); // centre on a device-pixel corner: an even-sized square is whole pixels
    float halfCss = aKind < 0.5 ? 0.5 * uSizePx : uRingPx + uRingW + 1.0;
    vec2 off = position.xy * 2.0 * halfCss; // plane geometry spans −0.5..0.5
    vLocal = off;
    px += off * uDpr;
    clip.xy = (px / uViewport * 2.0 - 1.0) * clip.w;
    gl_Position = clip;
  }
`

const fragment = /* glsl */ `
  uniform vec3 uMarker;
  uniform vec3 uMarkerDay;
  uniform float uDay;
  uniform vec3 uRing;
  uniform float uRingPx;
  uniform float uRingW;
  uniform float uRingAlpha;
  varying vec2 vLocal;
  varying float vKind;
  varying float vAlpha;
  void main() {
    if (vKind < 0.5) {
      if (vAlpha <= 0.003) discard;
      gl_FragColor = vec4(mix(uMarker, uMarkerDay, uDay), vAlpha);
      return;
    }
    // Ring: crisp ±0.5 px edge (no blur, no glow).
    float d = abs(length(vLocal) - uRingPx);
    float a = (1.0 - smoothstep(0.5 * uRingW - 0.5, 0.5 * uRingW + 0.5, d)) * uRingAlpha * vAlpha;
    if (a <= 0.003) discard;
    gl_FragColor = vec4(uRing, a);
  }
`

function srgb(hex: string) {
  return new THREE.Color(hex).convertLinearToSRGB()
}

export interface MarkerInstance { x: number; y: number; z: number; ring: boolean; liftPx: number }

export function createMarkerMesh(instances: MarkerInstance[]) {
  const geo = new THREE.InstancedBufferGeometry()
  const quad = new THREE.PlaneGeometry(1, 1)
  geo.setIndex(quad.index)
  geo.setAttribute("position", quad.getAttribute("position"))
  const n = instances.length
  const anchor = new Float32Array(n * 3), kind = new Float32Array(n), lift = new Float32Array(n)
  instances.forEach((m, i) => {
    anchor.set([m.x, m.y, m.z], i * 3)
    kind[i] = m.ring ? 1 : 0
    lift[i] = m.liftPx
  })
  geo.setAttribute("aAnchor", new THREE.InstancedBufferAttribute(anchor, 3))
  geo.setAttribute("aKind", new THREE.InstancedBufferAttribute(kind, 1))
  geo.setAttribute("aLift", new THREE.InstancedBufferAttribute(lift, 1))
  const alpha = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
  alpha.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute("aAlpha", alpha)
  geo.instanceCount = n

  const P = MARKER_STYLE.pulse
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uViewport: { value: new THREE.Vector2(1, 1) },
      uDpr: { value: 1 },
      uSizePx: { value: MARKER_STYLE.sizePx },
      uRingPx: { value: P.fromPx },
      uRingW: { value: P.widthPx },
      uRingAlpha: { value: 0 },
      uMarker: { value: srgb(MARKER_STYLE.color) },
      uMarkerDay: { value: srgb(MARKER_STYLE.colorDay) },
      uDay: themeUniforms.uDay,
      uRing: { value: srgb(P.color) },
    },
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.renderOrder = MARKER_STYLE.renderOrder
  const size = new THREE.Vector2()
  mesh.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(size)
    material.uniforms.uViewport.value.copy(size)
    material.uniforms.uDpr.value = renderer.getPixelRatio()
  }
  return { mesh, alpha, material, dispose: () => { quad.dispose(); geo.dispose(); material.dispose() } }
}

/** Pulse state at time t (s): ring radius (CSS px) and alpha. */
export function pulseAt(t: number) {
  const P = MARKER_STYLE.pulse
  const k = (t / P.periodS) % 1
  const eased = 1 - (1 - k) * (1 - k)
  return { radius: P.fromPx + (P.toPx - P.fromPx) * eased, alpha: P.peakAlpha * (1 - k) }
}
