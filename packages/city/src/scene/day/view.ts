// Where the camera's view meets the ground (lane R2): the shared input of the tiled ortho ground (which
// tiles, which zoom) and the sun's shadow frustum (fitted to what is on screen). Camera-agnostic: works for
// the orthographic map camera and for a perspective aerial (rays above the horizon are clamped).
import * as THREE from "three"

export interface GroundRect { minX: number; maxX: number; minZ: number; maxZ: number }

const _n = new THREE.Vector3()
const _f = new THREE.Vector3()
const _d = new THREE.Vector3()
const _c = new THREE.Vector3()
const NDC: readonly [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [-1, 0], [1, 0]]

/** Number of footprint points groundRect writes into `points` (x, z pairs). */
export const GROUND_POINTS = 8

/** The point on the ground the camera looks around: the rig's focus when it publishes one, else the camera. */
export function viewAnchor(camera: THREE.Camera, out: THREE.Vector3): THREE.Vector3 {
  const focus = camera.userData.focus
  if (focus instanceof THREE.Vector3) return out.copy(focus)
  return out.setFromMatrixPosition(camera.matrixWorld)
}

/**
 * The axis-aligned scene-xz box of the ground plane y = `y` under the screen: the four corners and the edge
 * midpoints of the view, each cast along its own ray (parallel rays for an orthographic camera). A ray that
 * misses the ground (at or above the horizon) or lands beyond `maxReach` metres from viewAnchor() is clamped
 * to that distance along its horizontal direction. `points` (optional) receives the 8 (x, z) points.
 */
export function groundRect(camera: THREE.Camera, y: number, out: GroundRect, maxReach = 30000, points?: Float64Array): boolean {
  if (!(camera as THREE.OrthographicCamera).isOrthographicCamera && !(camera as THREE.PerspectiveCamera).isPerspectiveCamera) return false
  camera.updateMatrixWorld()
  viewAnchor(camera, _c)
  out.minX = out.minZ = Infinity
  out.maxX = out.maxZ = -Infinity
  for (let k = 0; k < NDC.length; k++) {
    const [nx, ny] = NDC[k]
    _n.set(nx, ny, -1).unproject(camera)
    _f.set(nx, ny, 1).unproject(camera)
    _d.subVectors(_f, _n).normalize()
    let x: number, z: number
    if (_d.y < -1e-4) {
      const t = (y - _n.y) / _d.y
      x = _n.x + _d.x * t; z = _n.z + _d.z * t
    } else { // never reaches the ground: as far as allowed along its heading
      const h = Math.hypot(_d.x, _d.z) || 1
      x = _c.x + (_d.x / h) * maxReach; z = _c.z + (_d.z / h) * maxReach
    }
    const dx = x - _c.x, dz = z - _c.z, r = Math.hypot(dx, dz)
    if (r > maxReach) { x = _c.x + (dx / r) * maxReach; z = _c.z + (dz / r) * maxReach }
    if (points) { points[k * 2] = x; points[k * 2 + 1] = z }
    if (x < out.minX) out.minX = x
    if (x > out.maxX) out.maxX = x
    if (z < out.minZ) out.minZ = z
    if (z > out.maxZ) out.maxZ = z
  }
  return out.minX <= out.maxX
}

const _p = new THREE.Vector3()
const _q = new THREE.Vector3()
/**
 * Scene metres per CSS pixel at the ground point (x, 0, z). Orthographic: the same everywhere. Perspective:
 * grows with the distance from the camera (the far ground needs coarser imagery than the near ground).
 */
export function metresPerCssPx(camera: THREE.Camera, cssWidth: number, cssHeight: number, x = 0, z = 0): number {
  const o = camera as THREE.OrthographicCamera
  if (o.isOrthographicCamera) return cssWidth > 0 ? (o.right - o.left) / o.zoom / cssWidth : 1
  const p = camera as THREE.PerspectiveCamera
  if (!p.isPerspectiveCamera || cssHeight <= 0) return 1
  const d = _p.setFromMatrixPosition(camera.matrixWorld).distanceTo(_q.set(x, 0, z))
  return (2 * d * Math.tan(((p.fov / p.zoom) * Math.PI) / 360)) / cssHeight
}
