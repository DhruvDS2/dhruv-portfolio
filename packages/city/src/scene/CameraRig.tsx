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
const CITY_WIDTH_FRAC = 0.64   // the city fills the right portion; left ~36% is for HeroCopy
const CITY_CENTER_FRAC = 0.66  // horizontal screen position of the core's centre
const ZOOM_MAX = 6             // 6× the core view
const WHEEL_STEP = 1.0015      // per wheel-delta unit

function place(camera: THREE.Camera, target: THREE.Vector3, tilt: number, yaw: number) {
  camera.quaternion.setFromEuler(new THREE.Euler(tilt, yaw, 0, "YXZ"))
  const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion)
  camera.position.copy(target).add(dir.multiplyScalar(DIST))
}

// Camera-space span of a box's 8 corners (translation-invariant → fine for fit).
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
  const { camera, gl, size } = useThree()
  const target = useRef(new THREE.Vector3())
  const baseTarget = useRef(new THREE.Vector3())
  const fitZoom = useRef(1)
  const userZoom = useRef(1)
  const minFactor = useRef(1) // zoom factor that shows the whole island
  const parallax = useRef({ yaw: 0, tilt: 0, tYaw: 0, tTilt: 0 })

  const effZoom = () => fitZoom.current * userZoom.current
  const emitState = () => {
    const atDefault = Math.abs(userZoom.current - 1) < 1e-3 && target.current.distanceTo(baseTarget.current) < 1
    window.dispatchEvent(new CustomEvent("city:viewstate", { detail: { atDefault } }))
  }
  const reset = () => {
    userZoom.current = 1
    target.current.copy(baseTarget.current)
    emitState()
  }

  // Frame the core box in the right portion of the screen, on bounds/size change.
  useEffect(() => {
    const ortho = camera as OrthographicCamera
    ortho.near = -20000
    ortho.far = 20000
    const box = focusBox ?? bounds
    if (!box) { camera.updateProjectionMatrix(); return }

    baseTarget.current.set((box.minX + box.maxX) / 2, box.maxY * 0.2, (box.minZ + box.maxZ) / 2)
    place(camera, baseTarget.current, BASE_TILT, BASE_YAW)

    const core = boxSpan(camera, box)
    fitZoom.current = Math.min((size.width * CITY_WIDTH_FRAC) / (core.spanX * FIT_MARGIN), size.height / (core.spanY * FIT_MARGIN))

    // Zoom-out floor = whole-island fit (as a factor of the core fit).
    if (bounds) {
      const isl = boxSpan(camera, bounds)
      const islandZoom = Math.min((size.width * CITY_WIDTH_FRAC) / (isl.spanX * FIT_MARGIN), size.height / (isl.spanY * FIT_MARGIN))
      minFactor.current = Math.min(1, islandZoom / fitZoom.current)
    }

    // Shift the core's centre to CITY_CENTER_FRAC of the screen width.
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const shiftPx = (CITY_CENTER_FRAC - 0.5) * size.width
    baseTarget.current.addScaledVector(right, -shiftPx / fitZoom.current)
    target.current.copy(baseTarget.current)
    userZoom.current = 1
    camera.updateProjectionMatrix()
    emitState()
  }, [camera, size, bounds, focusBox]) // eslint-disable-line react-hooks/exhaustive-deps

  // Zoom / pan / reset input on the canvas.
  useEffect(() => {
    const el = gl.domElement
    const right = () => new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const up = () => new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)

    // Keep the world point under the cursor fixed while zooming.
    const zoomAt = (clientX: number, clientY: number, factor: number) => {
      const rect = el.getBoundingClientRect()
      const ox = clientX - rect.left - rect.width / 2
      const oy = clientY - rect.top - rect.height / 2
      const oldZ = effZoom()
      const next = Math.min(ZOOM_MAX, Math.max(minFactor.current, userZoom.current * factor))
      userZoom.current = next
      const newZ = effZoom()
      const k = 1 / oldZ - 1 / newZ
      target.current.addScaledVector(right(), ox * k).addScaledVector(up(), -oy * k)
      emitState()
    }

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return // plain wheel scrolls the page
      e.preventDefault()
      zoomAt(e.clientX, e.clientY, Math.pow(WHEEL_STEP, -e.deltaY))
    }
    const onDblClick = (e: MouseEvent) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, 2) }

    // Drag to pan (only when zoomed past the default).
    let dragging = false, lastX = 0, lastY = 0
    const onPointerDown = (e: PointerEvent) => {
      if (userZoom.current <= 1.001) return
      dragging = true; lastX = e.clientX; lastY = e.clientY
      el.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return
      const dx = e.clientX - lastX, dy = e.clientY - lastY
      lastX = e.clientX; lastY = e.clientY
      const z = effZoom()
      target.current.addScaledVector(right(), -dx / z).addScaledVector(up(), dy / z)
    }
    const onPointerUp = (e: PointerEvent) => {
      dragging = false
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") reset() }
    const onResetEvt = () => reset()

    el.addEventListener("wheel", onWheel, { passive: false })
    el.addEventListener("dblclick", onDblClick)
    el.addEventListener("pointerdown", onPointerDown)
    el.addEventListener("pointermove", onPointerMove)
    el.addEventListener("pointerup", onPointerUp)
    window.addEventListener("keydown", onKey)
    window.addEventListener("city:reset-view", onResetEvt)
    return () => {
      el.removeEventListener("wheel", onWheel)
      el.removeEventListener("dblclick", onDblClick)
      el.removeEventListener("pointerdown", onPointerDown)
      el.removeEventListener("pointermove", onPointerMove)
      el.removeEventListener("pointerup", onPointerUp)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("city:reset-view", onResetEvt)
    }
  }, [camera, gl]) // eslint-disable-line react-hooks/exhaustive-deps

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

  // Apply zoom + placement (+ eased parallax) every frame.
  useFrame(() => {
    const ortho = camera as OrthographicCamera
    const z = Math.min(ZOOM_MAX * fitZoom.current, Math.max(minFactor.current * fitZoom.current, effZoom()))
    if (Math.abs(ortho.zoom - z) > 1e-4) { ortho.zoom = z; ortho.updateProjectionMatrix() }
    const p = parallax.current
    if (!reducedMotion) {
      p.yaw += (p.tYaw - p.yaw) * 0.05
      p.tilt += (p.tTilt - p.tilt) * 0.05
    }
    place(camera, target.current, BASE_TILT + p.tilt, BASE_YAW + p.yaw)
  })

  return null
}
