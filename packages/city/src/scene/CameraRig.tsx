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
const FIT_MARGIN = 1.1 // ~10% breathing room around the city

// Positions the camera along the (tilt, yaw) direction at a fixed distance,
// looking at `target`. Rotation + position only; zoom is handled separately.
function place(camera: THREE.Camera, target: THREE.Vector3, tilt: number, yaw: number) {
  camera.quaternion.setFromEuler(new THREE.Euler(tilt, yaw, 0, "YXZ"))
  const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion)
  camera.position.copy(target).add(dir.multiplyScalar(DIST))
}

export function CameraRig({ reducedMotion, bounds }: { reducedMotion: boolean; bounds: CityBounds | null }) {
  const { camera, size } = useThree()
  const target = useRef(new THREE.Vector3())
  const parallax = useRef({ yaw: 0, tilt: 0, tYaw: 0, tTilt: 0 })

  // Place camera + auto-fit zoom whenever the data bounds or canvas size change.
  useEffect(() => {
    const ortho = camera as OrthographicCamera
    ortho.near = -20000
    ortho.far = 20000

    // Look target: city box centre, nudged +x so HeroCopy has room on the left.
    if (bounds) {
      target.current.set(
        (bounds.minX + bounds.maxX) / 2 + 600,
        bounds.maxY * 0.25,
        (bounds.minZ + bounds.maxZ) / 2,
      )
    } else {
      target.current.set(600, 200, 0)
    }

    place(camera, target.current, BASE_TILT, BASE_YAW)

    if (bounds) {
      // Project the 8 box corners into camera space and fit with margin.
      camera.updateMatrixWorld(true)
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
      const inv = camera.matrixWorldInverse
      const xs = [bounds.minX, bounds.maxX]
      const ys = [0, bounds.maxY]
      const zs = [bounds.minZ, bounds.maxZ]
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
      const v = new THREE.Vector3()
      for (const x of xs) for (const y of ys) for (const z of zs) {
        v.set(x, y, z).applyMatrix4(inv)
        if (v.x < minU) minU = v.x
        if (v.x > maxU) maxU = v.x
        if (v.y < minV) minV = v.y
        if (v.y > maxV) maxV = v.y
      }
      const spanX = (maxU - minU) * FIT_MARGIN
      const spanY = (maxV - minV) * FIT_MARGIN
      ortho.zoom = Math.min(size.width / spanX, size.height / spanY)
    }
    camera.updateProjectionMatrix()
  }, [camera, size, bounds])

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
