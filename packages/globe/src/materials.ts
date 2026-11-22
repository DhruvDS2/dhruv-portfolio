// three.js pieces of the globe, with no React: <Globe> wraps them in r3f, and anything else
// (a plain three.js page, a test) can use them directly.
//
// Draw calls: the land is ONE THREE.Points (every land cell in one buffer); the optional
// ocean disc is one quad. Neither glows: normal alpha blending, no additive blend, no bloom.
import * as THREE from "three"
import { DOTS, GLOBE_COLORS } from "./constants"
import type { LandPoints } from "./landmask"

/** "#RRGGBB" → sRGB floats 0..1, written to the framebuffer as-is (like the city's shaders).
 *  Not THREE.Color, which would convert the hex to linear and darken it. */
export function hexToRgb(hex: string): THREE.Vector3 {
  const n = parseInt(hex.replace("#", ""), 16)
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

const f = (n: number): string => n.toFixed(4) // GLSL float literal

// Facing f = cos(angle between the dot's normal and the direction to the camera).
// Back-facing dots (f ≤ 0) are moved outside clip space, so no backing sphere or depth
// buffer is needed to hide them. Size and alpha follow the mock's _drawGlobe:
//   R  = sphere radius on screen, CSS px (derived from the projection, so zoom just works)
//   ds = clamp(R / 150, 1, 3.2);  size = ds·(0.55 + 0.45·f);  alpha = 0.12 + 0.55·f
const landVertex = /* glsl */ `
  uniform float uViewportH; // drawing-buffer height, device px
  uniform float uDpr;
  varying float vAlpha;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * position); // a point on a centred sphere is its own normal
    vec3 toCamera = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-mvPosition.xyz);
    float facing = dot(n, toCamera);
    if (facing <= 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }
    gl_Position = projectionMatrix * mvPosition;

    float radiusWorld = length(modelMatrix[0].xyz) * length(position);
    float pxPerUnit = projectionMatrix[1][1] * 0.5 * uViewportH / gl_Position.w;
    float radiusCss = radiusWorld * pxPerUnit / uDpr;
    float ds = clamp(radiusCss / ${f(DOTS.radiusPxPerSize)}, ${f(DOTS.sizeMin)}, ${f(DOTS.sizeMax)});
    gl_PointSize = max(1.0, ds * (${f(DOTS.sizeBase)} + ${f(DOTS.sizeFacing)} * facing) * uDpr);
    vAlpha = ${f(DOTS.alphaBase)} + ${f(DOTS.alphaFacing)} * facing;
  }
`

// Square dots, like the mock's fillRect. One flat grayscale ink.
const landFragment = /* glsl */ `
  uniform vec3 uInk;
  varying float vAlpha;

  void main() {
    gl_FragColor = vec4(uInk, vAlpha);
  }
`

export function createLandGeometry(points: LandPoints): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(points.positions, 3))
  return geo
}

export function createLandMaterial(ink: string = GLOBE_COLORS.ink): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: landVertex,
    fragmentShader: landFragment,
    uniforms: {
      uInk: { value: hexToRgb(ink) },
      uViewportH: { value: 1 },
      uDpr: { value: 1 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
}

// Ocean disc: a quad that always faces the (fixed, +z) camera, filled at --layer-fill with a
// 1 CSS px --layer-line rim at the sphere's silhouette. Drawn before the land dots.
const oceanVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const oceanFragment = /* glsl */ `
  uniform float uFillAlpha;
  uniform float uRimAlpha;
  uniform float uDpr;
  varying vec2 vUv;

  void main() {
    float d = length(vUv * 2.0 - 1.0);   // 0 at the centre, 1 at the silhouette
    float px = fwidth(d);                // one device pixel, in d units
    float inside = 1.0 - smoothstep(1.0 - px, 1.0, d);
    float rim = smoothstep(1.0 - (uDpr + 1.0) * px, 1.0 - uDpr * px, d);
    float a = mix(uFillAlpha, uRimAlpha, rim) * inside;
    if (a <= 0.0) discard;
    gl_FragColor = vec4(1.0, 1.0, 1.0, a);
  }
`

/** A 2×2 quad centred on the origin: the disc of a radius-1 sphere seen from +z. */
export function createOceanGeometry(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(2, 2)
}

export function createOceanMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: oceanVertex,
    fragmentShader: oceanFragment,
    uniforms: {
      uFillAlpha: { value: GLOBE_COLORS.oceanFillAlpha },
      uRimAlpha: { value: GLOBE_COLORS.rimAlpha },
      uDpr: { value: 1 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
}

/** Call on resize / DPR change. heightPx is the drawing-buffer height in device pixels. */
export function setViewportUniforms(material: THREE.ShaderMaterial, heightPx: number, dpr: number): void {
  const u = material.uniforms
  if (u.uViewportH) u.uViewportH.value = heightPx
  if (u.uDpr) u.uDpr.value = dpr
}
