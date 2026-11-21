import { useThree, useFrame } from "@react-three/fiber"
import { useEffect, useRef } from "react"
import * as THREE from "three"
import type { OrthographicCamera } from "three"
import type { CityBounds } from "../types"

const DEG = Math.PI / 180
// Correction 1: the mock's tilt=56° is measured from straight down, i.e. 34°
// below horizontal, so the X rotation is -34° (NOT -56°). Yaw -32° (the mock's).
// With the corrected (un-mirrored) projection this views from the south looking
// north — FiDi in front, north up, east on the right.
const BASE_TILT = -34 * DEG
const BASE_YAW = -32 * DEG
const DIST = 3000
const FIT_MARGIN = 1.08
// The city fills the right portion of the screen; the left ~36% is left for HeroCopy.
const CITY_WIDTH_FRAC = 0.64
const CITY_CENTER_FRAC = 0.66 // horizontal screen position of the core's centre

// Positions the camera along the (tilt, yaw) direction at a fixed distance,
// looking at `target`. Rotation + position only; zoom is handled separately.
function place(camera: THREE.Camera, target: THREE.Vector3, tilt: number, yaw: number) {
  camera.quaternion.setFromEuler(new THREE.Euler(tilt, yaw, 0, "YXZ"))
  const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion)
  camera.position.copy(target).add(dir.multiplyScalar(DIST))
}

// Camera-space span of a box's 8 corners (for ortho auto-fit).
function boxSpan(camera: THREE.Camera, b: CityBounds) {
  camera.updateMatrixWorld(true)
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
  const inv = camera.matrixWorldInverse
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
  const v = new THREE.Vector3()
  for (const x of [b.minX, b.maxX]) for (const y of [0, b.maxY]) for (const z of [b.minZ, b.maxZ]) {
    v.set(x, y, z).applyMatrix4(inv)
    if (v.x < minU) minU = v.x
    if (v.x > maxU) maxU = v.x
    if (v.y < minV) minV = v.y
    if (v.y > maxV) maxV = v.y
  }
  return { spanX: maxU - minU, spanY: maxV - minV }
}

export function CameraRig({
  reducedMotion,
  bounds,
  focusBox,
}: {
  reducedMotion: boolean
  bounds: CityBounds | null
  focusBox: CityBounds | null
}) {
  const { camera, size } = useThree()
  const target = useRef(new THREE.Vector3())
  const fitZoom = useRef(1)
  const parallax = useRef({ yaw: 0, tilt: 0, tYaw: 0, tTilt: 0 })

  // Frame the core box in the right portion of the screen, on bounds/size change.
  useEffect(() => {
    const ortho = camera as OrthographicCamera
    ortho.near = -20000
    ortho.far = 20000
    const box = focusBox ?? bounds
    if (!box) { camera.updateProjectionMatrix(); return }

    // Centre on the core box, then nudge so it sits in the right portion.
    target.current.set((box.minX + box.maxX) / 2, box.maxY * 0.2, (box.minZ + box.maxZ) / 2)
    place(camera, target.current, BASE_TILT, BASE_YAW)

    const { spanX, spanY } = boxSpan(camera, box)
    const zoom = Math.min((size.width * CITY_WIDTH_FRAC) / (spanX * FIT_MARGIN), size.height / (spanY * FIT_MARGIN))
    fitZoom.current = zoom
    ortho.zoom = zoom

    // Shift the core's centre to CITY_CENTER_FRAC of the screen width.
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const shiftPx = (CITY_CENTER_FRAC - 0.5) * size.width
    target.current.addScaledVector(right, -shiftPx / zoom)
    place(camera, target.current, BASE_TILT, BASE_YAW)
    camera.updateProjectionMatrix()
  }, [camera, size, bounds, focusBox])

  // Mouse parallax targets (disabled under reduced motion).
  useEffect(() => {
    if (reducedMotion) return
    const onMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1
      const ny = (e.clientY / window.innerHeight) * 2 - 1
      parallax.current.tYaw = nx * 14 * DEG
      parallax.current.tTilt = -ny * 6 * DEG
    }
    window.addEventListener("mousemove", onMove)
    return () => window.removeEventListener("mousemove", onMove)
  }, [reducedMotion])

  // Ease parallax toward its target each frame.
  useFrame(() => {
    if (reducedMotion) return
    const p = parallax.current
    p.yaw += (p.tYaw - p.yaw) * 0.05
    p.tilt += (p.tTilt - p.tilt) * 0.05
    place(camera, target.current, BASE_TILT + p.tilt, BASE_YAW + p.yaw)
  })

  return null
}
