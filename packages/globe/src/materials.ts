// three.js pieces of the globe's land and rim, with no React: <Globe> wraps them in r3f, and
// anything else (a plain three.js page, a test) can use them directly.
//
// Land is ONE THREE.Points (every land point in one buffer, one draw call); the rim is one quad.
// Neither glows: normal alpha blending, no additive blend, no bloom. Colors are sRGB values
// written to the framebuffer as-is (no colorspace chunk), like the city's shaders.
import * as THREE from "three"
import { CURSOR, GLOBE_COLORS, POINTS, RIM } from "./constants"

/** "#RRGGBB" → sRGB floats 0..1, written to the framebuffer as-is.
 *  Not THREE.Color, which would convert the hex to linear and darken it. */
export function hexToRgb(hex: string): THREE.Vector3 {
  const n = parseInt(hex.replace("#", ""), 16)
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

const f = (n: number): string => n.toFixed(6) // GLSL float literal
const D2R = Math.PI / 180

/** Most stops the land shader lightens around (the line has 10). */
export const MAX_STOPS = 16

// Land points. Per vertex:
//   - cursor: w = max over the CURSOR.samples trail samples of strength · (1 − smoothstep(0, 8°,
//     angle to the sample)); the point moves out by CURSOR.lift · w and mixes toward landNear
//   - facing = cos(angle between the point's normal and the view direction); back points are
//     moved outside clip space (no depth buffer, no backing sphere needed)
//   - size: uSize CSS px facing the camera (setPointSize) → 0.75× at the limb, whole device px, the
//     centre snapped to the pixel grid (odd sizes on pixel centres, even on corners): sharp
//   - color: #3A3F47, → #5A616B within 2°–5° of a stop; opacity 0.45 at the limb → 1
const landVertex = /* glsl */ `
  uniform vec2 uViewport;          // drawing buffer, device px
  uniform float uDpr;
  uniform float uSize;             // CSS px facing the camera (setPointSize)
  uniform vec3 uStops[${MAX_STOPS}];
  uniform int uStopCount;
  uniform vec4 uCursor[${CURSOR.samples}];  // xyz = globe-local unit vector, w = strength
  uniform vec3 uLand;
  uniform vec3 uLandNear;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 n = normalize(position);

    float w = 0.0;
    for (int i = 0; i < ${CURSOR.samples}; i++) {
      vec4 c = uCursor[i];
      if (c.w <= 0.0) continue;
      float ang = acos(clamp(dot(n, c.xyz), -1.0, 1.0));
      w = max(w, c.w * (1.0 - smoothstep(0.0, ${f(CURSOR.radiusDeg * D2R)}, ang)));
    }

    vec3 p = position * (1.0 + ${f(CURSOR.lift)} * w);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec3 nv = normalize(normalMatrix * n);
    float facing = isOrthographic ? nv.z : dot(nv, normalize(-mv.xyz));
    if (facing <= 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      vColor = vec3(0.0);
      return;
    }
    vec4 clip = projectionMatrix * mv;

    float k = smoothstep(0.0, ${f(POINTS.limbFadeFacing)}, facing);
    float css = mix(uSize * ${f(POINTS.limbScale)}, uSize, k);
    float size = max(1.0, floor(css * uDpr + 0.5));
    vec2 px = (clip.xy / clip.w * 0.5 + 0.5) * uViewport;
    px = mod(size, 2.0) > 0.5 ? floor(px) + 0.5 : floor(px + 0.5);
    clip.xy = (px / uViewport * 2.0 - 1.0) * clip.w;
    gl_Position = clip;
    gl_PointSize = size;

    float near = 0.0;
    for (int i = 0; i < ${MAX_STOPS}; i++) {
      if (i >= uStopCount) break;
      near = max(near, smoothstep(${f(Math.cos(POINTS.nearOuterDeg * D2R))}, ${f(Math.cos(POINTS.nearInnerDeg * D2R))}, dot(n, uStops[i])));
    }
    vec3 col = mix(uLand, uLandNear, near);
    vColor = mix(col, uLandNear, ${f(CURSOR.brighten)} * w);
    vAlpha = mix(${f(POINTS.limbAlpha)}, 1.0, k);
  }
`

// Square points (no gl_PointCoord mask): the snapped square IS the dot.
const landFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.0) discard;
    gl_FragColor = vec4(vColor, vAlpha);
  }
`

export function createLandGeometry(positions: Float32Array): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3))
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1 + CURSOR.lift)
  return geo
}

export function createLandMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: landVertex,
    fragmentShader: landFragment,
    uniforms: {
      uViewport: { value: new THREE.Vector2(1, 1) },
      uDpr: { value: 1 },
      uSize: { value: POINTS.sizeCss },
      uStops: { value: Array.from({ length: MAX_STOPS }, () => new THREE.Vector3(0, 0, 0)) },
      uStopCount: { value: 0 },
      uCursor: { value: Array.from({ length: CURSOR.samples }, () => new THREE.Vector4(0, 0, 1, 0)) },
      uLand: { value: hexToRgb(GLOBE_COLORS.land) },
      uLandNear: { value: hexToRgb(GLOBE_COLORS.landNear) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
}

/**
 * Point size from the lattice's on-screen pitch: radiusCss = the sphere's radius in CSS px,
 * pitchRad = the lattice spacing in radians (√(4π / n) for an n-point lattice).
 */
export function setPointSize(material: THREE.ShaderMaterial, radiusCss: number, pitchRad: number): void {
  const pitch = radiusCss * pitchRad
  material.uniforms.uSize!.value = Math.min(POINTS.sizeCss, Math.max(POINTS.sizeMinCss, POINTS.pitchFill * pitch))
}

/** Writes the stops (globe-local unit vectors) the land lightens around. */
export function setLandStops(material: THREE.ShaderMaterial, units: Float32Array): void {
  const arr = material.uniforms.uStops.value as THREE.Vector3[]
  const n = Math.min(MAX_STOPS, Math.floor(units.length / 3))
  for (let i = 0; i < n; i++) arr[i]!.set(units[i * 3]!, units[i * 3 + 1]!, units[i * 3 + 2]!)
  material.uniforms.uStopCount.value = n
}

/** The rim quad is a little larger than the sphere so the outer half-pixel isn't clipped. */
export const RIM_QUAD = 1.02

// Rim: a 2×2 quad that always faces the (fixed, +z) camera, centred on the sphere. It draws only
// a RIM.widthCss line just inside the silhouette (d = 1): the edge a fresnel term gives at
// n·v = 0, without a sphere mesh. Anti-aliased ±0.5 device px, no glow. Ocean fill is 0.
const rimVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const rimFragment = /* glsl */ `
  uniform vec3 uRim;
  uniform float uDpr;
  varying vec2 vUv;
  void main() {
    float d = length(vUv * 2.0 - 1.0) * ${f(RIM_QUAD)};  // 1 at the silhouette
    float px = max(fwidth(d), 1e-6);                     // one device px, in d units
    float e = (1.0 - d) / px;                            // device px inside the silhouette
    float w = ${f(RIM.widthCss)} * uDpr;
    float a = clamp(e + 0.5, 0.0, 1.0) * clamp(w - e + 0.5, 0.0, 1.0);
    if (a <= 0.003) discard;
    gl_FragColor = vec4(uRim, a);
  }
`

export function createRimGeometry(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(2 * RIM_QUAD, 2 * RIM_QUAD)
}

export function createRimMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: rimVertex,
    fragmentShader: rimFragment,
    uniforms: {
      uRim: { value: hexToRgb(GLOBE_COLORS.rim) },
      uDpr: { value: 1 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
}

/** Call on resize / DPR change: drawing-buffer size in device px, and the pixel ratio. */
export function setViewportUniforms(material: THREE.ShaderMaterial, widthPx: number, heightPx: number, dpr: number): void {
  const u = material.uniforms
  if (u.uViewport) (u.uViewport.value as THREE.Vector2).set(widthPx, heightPx)
  if (u.uDpr) u.uDpr.value = dpr
}
