// The view scale (REALISM RUN lane R4, decision 77: the map camera is a PERSPECTIVE aerial). Anything sized in
// screen pixels (window LOD and pixel snapping, line and ribbon widths, point sizes, labels, markers, fog
// distances) reads it here instead of an orthographic zoom: ONE formula for both camera kinds,
//
//   px per world unit at a point = uProjScale / w        (w = the point's clip-space w)
//     perspective  w = its view depth, uProjScale = P[1][1] × viewport height / 2 = (H / 2) / tan(fov / 2)
//     orthographic w = 1,              uProjScale = P[1][1] × H / 2 = the ortho zoom (px per unit everywhere)
//
// Who draws: CameraRig decides this frame's camera (the perspective map / platform camera, or the
// orthographic one under ?ortho=1) and calls setViewCamera() right after it moves it (useFrame priority 0,
// mounted first, so every later useFrame (labels, markers) sees this frame's camera); CityRenderer calls it again
// before each pass (the doorway's inset pass draws through another camera). Shaders share the uniform OBJECTS
// (like theme.ts's uDay), so a switch reaches every material at once.
//
//   shaders:  uniforms: { ...viewUniforms, … } (the same objects, not clones), then in GLSL
//               ${VIEW_GLSL}                       // declares the uniforms + pxPerUnit()
//               vec4 clip = projectionMatrix * mvPosition;
//               float ppu = pxPerUnit(clip);        // drawing-buffer px per world unit at this vertex
//   JS:       pxPerUnitAt(x, y, z)  CSS px per world unit at a world point (this frame's camera)
//             projectToCanvas(x, y, z, out)  world → canvas CSS px (+ depth); viewDepth(x, y, z)
//             viewCamera()  the camera this frame / pass is drawn with
// No React. No per-frame allocation.
import * as THREE from "three"

export const viewUniforms = {
  /** The current pass's viewport, drawing-buffer px. */
  uViewportPx: { value: new THREE.Vector2(1, 1) },
  /** projectionMatrix[1][1] × viewport height (drawing-buffer px) / 2: px per world unit at w = 1. */
  uProjScale: { value: 1 },
  /** World position of the drawing camera (perspective: the eye; orthographic: its far-back position). */
  uCamPos: { value: new THREE.Vector3() },
  /** 1 = perspective, 0 = orthographic. */
  uPerspective: { value: 1 },
  /** Device pixel ratio of the canvas (drawing-buffer px per CSS px). */
  uPixelRatio: { value: 1 },
}
export type ViewUniforms = typeof viewUniforms

/** GLSL declarations + helpers. Include once in the vertex (or fragment) shader that sizes in pixels. */
export const VIEW_GLSL = /* glsl */ `
uniform vec2 uViewportPx;
uniform float uProjScale;
uniform vec3 uCamPos;
uniform float uPerspective;
uniform float uPixelRatio;
// Drawing-buffer px per world unit at a vertex, from its clip-space position (both camera kinds).
float pxPerUnit(vec4 clipPos) { return uProjScale / max(clipPos.w, 1e-6); }
// The same in CSS px.
float cssPxPerUnit(vec4 clipPos) { return pxPerUnit(clipPos) / max(uPixelRatio, 1e-6); }
`

const state = {
  camera: null as THREE.Camera | null,
  /** CSS px of the canvas. */
  width: 1, height: 1, pixelRatio: 1,
  forward: new THREE.Vector3(0, 0, -1),
  pos: new THREE.Vector3(),
  perspective: true,
}
const _vp = new THREE.Vector4()
const _v = new THREE.Vector3()

/**
 * This frame's (or pass's) drawing camera: updates viewUniforms and the JS helpers. `gl` gives the viewport
 * and pixel ratio; without it the last ones are kept. The camera's matrices must be current.
 */
export function setViewCamera(camera: THREE.Camera, gl?: THREE.WebGLRenderer | null) {
  state.camera = camera
  if (gl) {
    gl.getCurrentViewport(_vp)
    state.pixelRatio = gl.getPixelRatio()
    if (_vp.z > 0 && _vp.w > 0) viewUniforms.uViewportPx.value.set(_vp.z, _vp.w)
    else { const s = gl.getDrawingBufferSize(new THREE.Vector2()); viewUniforms.uViewportPx.value.copy(s) }
    state.width = viewUniforms.uViewportPx.value.x / state.pixelRatio
    state.height = viewUniforms.uViewportPx.value.y / state.pixelRatio
  }
  const p = camera.projectionMatrix.elements
  viewUniforms.uProjScale.value = (p[5]! * viewUniforms.uViewportPx.value.y) / 2
  viewUniforms.uPixelRatio.value = state.pixelRatio
  state.perspective = (camera as THREE.PerspectiveCamera).isPerspectiveCamera === true
  viewUniforms.uPerspective.value = state.perspective ? 1 : 0
  state.pos.setFromMatrixPosition(camera.matrixWorld)
  viewUniforms.uCamPos.value.copy(state.pos)
  camera.getWorldDirection(state.forward)
}

/** The camera this frame / pass is drawn with (null before the first frame). */
export const viewCamera = (): THREE.Camera | null => state.camera
/** True when the drawing camera is perspective. */
export const viewIsPerspective = () => state.perspective

/** View depth of a world point (distance along the view direction from the camera; > 0 in front). */
export function viewDepth(x: number, y: number, z: number): number {
  return (x - state.pos.x) * state.forward.x + (y - state.pos.y) * state.forward.y + (z - state.pos.z) * state.forward.z
}

/** CSS px per world unit at a world point, through this frame's camera (constant for an orthographic one). */
export function pxPerUnitAt(x: number, y: number, z: number): number {
  const css = viewUniforms.uProjScale.value / Math.max(1e-6, state.pixelRatio)
  if (!state.perspective) return css
  return css / Math.max(1e-6, viewDepth(x, y, z))
}

/** World point → canvas CSS px (x right, y down) + its view depth; null behind the camera. */
export function projectToCanvas(x: number, y: number, z: number, out: { x: number; y: number; depth: number }) {
  const cam = state.camera
  if (!cam) return null
  _v.set(x, y, z).project(cam)
  const depth = viewDepth(x, y, z)
  if (state.perspective && depth <= 0) return null
  out.x = (_v.x + 1) / 2 * state.width
  out.y = (1 - _v.y) / 2 * state.height
  out.depth = depth
  return out
}
