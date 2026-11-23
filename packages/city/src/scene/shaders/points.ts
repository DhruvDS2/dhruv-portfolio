// Small, pixel-sharp light points (lane C2: street lights and car lights; DESIGN.md §1 "small, dim,
// pixel-sharp points of light", no glow). Shared GLSL for THREE.Points ShaderMaterials:
//
//   pointSnap(clip, sizePx, viewportPx)  moves a point's centre onto the pixel grid (a pixel centre for
//       an odd size, a pixel corner for an even one), so its square covers whole pixels: hard edges,
//       no half-covered (blurred) rim under MSAA. Use with an integer gl_PointSize in device px.
//   pointHash(ivec2)                     a [0, 1) hash of an integer position (pcg2d), for stable LOD
//       ranks and per-point seeds. Integer maths: no sin() hash, no lattice on mobile GPUs.
//
// Uniforms these expect from the material: uPointViewport (vec2, drawing-buffer px), set per frame
// with pointViewport(renderer, uniform) in onBeforeRender.
import * as THREE from "three"

export const POINT_GLSL = /* glsl */ `
  uniform vec2 uPointViewport;
  vec4 pointSnap(vec4 clip, float sizePx) {
    vec2 px = (clip.xy / clip.w * 0.5 + 0.5) * uPointViewport;
    px = mod(sizePx, 2.0) > 0.5 ? floor(px) + 0.5 : floor(px + 0.5);
    clip.xy = (px / uPointViewport * 2.0 - 1.0) * clip.w;
    return clip;
  }
  float pointHash(ivec2 p) {
    uvec2 v = uvec2(p + 1073741824) * 1664525u + 1013904223u;
    v.x += v.y * 1664525u; v.y += v.x * 1664525u;
    v ^= v >> 16u;
    v.x += v.y * 1664525u; v.y += v.x * 1664525u;
    v ^= v >> 16u;
    return float(v.x >> 8u) * (1.0 / 16777216.0);
  }
`

const _vp = new THREE.Vector4()
/** Writes the current viewport size (drawing-buffer px) into the uniform. */
export function pointViewport(renderer: THREE.WebGLRenderer, u: THREE.IUniform<THREE.Vector2>) {
  renderer.getCurrentViewport(_vp)
  u.value.set(_vp.z, _vp.w)
}

const _f = new THREE.Vector3()
/**
 * Framebuffer px per world unit along the screen's x axis: orthographic everywhere; perspective (R1, decision 77)
 * at the view's focus (camera.userData.focus), the LOD reference of the point lights. THE view-scale hook for the
 * point layers: swap in R4's view.ts helper here.
 */
export function pxPerUnit(renderer: THREE.WebGLRenderer, camera: THREE.Camera): number {
  const o = camera as THREE.OrthographicCamera
  const p = camera as THREE.PerspectiveCamera
  renderer.getCurrentViewport(_vp)
  if (o.isOrthographicCamera) return (o.projectionMatrix.elements[0] * _vp.z) / 2
  if (!p.isPerspectiveCamera) return 0
  const focus = camera.userData.focus
  if (!(focus instanceof THREE.Vector3)) return 0
  const depth = -_f.copy(focus).applyMatrix4(camera.matrixWorldInverse).z
  return depth > 1e-3 ? (p.projectionMatrix.elements[0] * _vp.z) / 2 / depth : 0
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export { smooth }
