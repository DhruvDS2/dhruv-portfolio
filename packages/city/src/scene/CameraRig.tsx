import { useThree, useFrame } from "@react-three/fiber"
import { useEffect, useRef } from "react"
import * as THREE from "three"
import type { OrthographicCamera } from "three"
import { CAMERA, FRAMING, ZOOM } from "../constants"

const DEG = Math.PI / 180
// Correction 1: the mock's tilt=56° is measured from straight down, i.e. 34°
// below horizontal, so the X rotation is CAMERA.pitchDeg = -34° (NOT -56°), yaw -32°.
// With the un-mirrored projection this views from the south looking north:
// FiDi in front, north up, east on the right.
const DIST = 3000
const DEPTH = 60000            // ortho near/far half-range: whole subway extent + tall towers
const FIT_MARGIN = 1 + ZOOM.marginPct
const WHEEL_STEP = 1.0015      // per wheel-delta unit

// Screen rectangle (CSS px, y down) the default view fits the core into.
// Desktop: the right ~64% of the canvas, never left of the hero-copy column.
// Mobile (< breakpoint): full width, inside the bottom (1 − mobileCopyFrac); the top is copy.
export interface FrameRect { x0: number; x1: number; y0: number; y1: number }
export function framingRect(width: number, height: number): FrameRect {
  if (width < FRAMING.mobileBreakpointPx) {
    return { x0: 0, x1: width, y0: height * FRAMING.mobileCopyFrac, y1: height }
  }
  const cx = FRAMING.cityCenterFrac * width
  const half = (FRAMING.cityWidthFrac * width) / 2
  return { x0: Math.max(cx - half, FRAMING.desktopCopyPx), x1: Math.min(cx + half, width), y0: 0, y1: height }
}

// Reused scratch objects (no per-frame allocation).
const _euler = new THREE.Euler(0, 0, 0, "YXZ")
const _q = new THREE.Quaternion()
const _right = new THREE.Vector3()
const _up = new THREE.Vector3()
const _dir = new THREE.Vector3()
const _look = new THREE.Vector3()

function basis(pitch: number, yaw: number) {
  _euler.set(pitch, yaw, 0, "YXZ")
  _q.setFromEuler(_euler)
  _right.set(1, 0, 0).applyQuaternion(_q)
  _up.set(0, 1, 0).applyQuaternion(_q)
  _dir.set(0, 0, 1).applyQuaternion(_q)
}

// Camera-plane extent (u = right, v = up) of a flat xyz point list.
function extent(points: Float32Array) {
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i], y = points[i + 1], z = points[i + 2]
    const u = x * _right.x + y * _right.y + z * _right.z
    const v = x * _up.x + y * _up.y + z * _up.z
    if (u < minU) minU = u
    if (u > maxU) maxU = u
    if (v < minV) minV = v
    if (v > maxV) maxV = v
  }
  return { minU, maxU, minV, maxV }
}

export function CameraRig({
  reducedMotion,
  pitchDeg = CAMERA.pitchDeg,
  yawDeg = CAMERA.yawDeg,
  fitPoints,
  islandPoints,
  pivot,
  startView = null,
}: {
  reducedMotion: boolean
  pitchDeg?: number
  yawDeg?: number
  fitPoints: Float32Array | null     // must be fully visible in the default view (core, both layers, towers)
  islandPoints: Float32Array | null  // zoom-out floor: the whole island
  pivot: [number, number, number]    // rotation centre for parallax (core centre, mid-gap)
  startView?: { x: number; y: number; z: number; zoom: number } | null // ?cam= review close-up
}) {
  const { camera, gl, size } = useThree()
  // `focus` is the world point drawn at the framing rect's centre (`anchor`, px from the
  // canvas centre). The camera looks at focus − anchor/zoom, so parallax rotates the city
  // in place and zoom-to-cursor keeps the point under the cursor fixed.
  const focus = useRef(new THREE.Vector3())
  const baseFocus = useRef(new THREE.Vector3())
  const anchor = useRef({ x: 0, y: 0 })
  const fitZoom = useRef(1)
  const userZoom = useRef(1)
  const minFactor = useRef(1) // zoom factor that shows the whole island
  const parallax = useRef({ yaw: 0, tilt: 0, tYaw: 0, tTilt: 0 })
  const pitch = pitchDeg * DEG
  const yaw = yawDeg * DEG

  const effZoom = () => fitZoom.current * userZoom.current
  const emitState = () => {
    const atDefault = Math.abs(userZoom.current - 1) < 1e-3 && focus.current.distanceTo(baseFocus.current) < 1
    window.dispatchEvent(new CustomEvent("city:viewstate", { detail: { atDefault } }))
  }
  const reset = () => {
    userZoom.current = 1
    focus.current.copy(baseFocus.current)
    emitState()
  }

  // Fit the default view: zoom so `fitPoints` fill the framing rect (with ZOOM.marginPct),
  // and put their centre at the rect's centre. Recomputed on resize, gap, vs, pitch/yaw.
  useEffect(() => {
    const ortho = camera as OrthographicCamera
    ortho.near = -DEPTH
    ortho.far = DEPTH
    ortho.updateProjectionMatrix()
    if (!fitPoints || !size.width || !size.height) return

    basis(pitch, yaw)
    const r = framingRect(size.width, size.height)
    const rw = r.x1 - r.x0, rh = r.y1 - r.y0
    const e = extent(fitPoints)
    const zoom = Math.min(rw / ((e.maxU - e.minU) * FIT_MARGIN), rh / ((e.maxV - e.minV) * FIT_MARGIN))
    fitZoom.current = zoom

    if (islandPoints) {
      const isl = extent(islandPoints)
      const islandZoom = Math.min(rw / ((isl.maxU - isl.minU) * FIT_MARGIN), rh / ((isl.maxV - isl.minV) * FIT_MARGIN))
      minFactor.current = Math.min(1, islandZoom / zoom)
    }

    // Focus = the content's camera-plane centre, placed at the pivot's depth.
    const [px, py, pz] = pivot
    const uP = px * _right.x + py * _right.y + pz * _right.z
    const vP = px * _up.x + py * _up.y + pz * _up.z
    const uc = (e.minU + e.maxU) / 2, vc = (e.minV + e.maxV) / 2
    baseFocus.current.set(px, py, pz).addScaledVector(_right, uc - uP).addScaledVector(_up, vc - vP)
    anchor.current = { x: (r.x0 + r.x1) / 2 - size.width / 2, y: (r.y0 + r.y1) / 2 - size.height / 2 }
    focus.current.copy(baseFocus.current)
    userZoom.current = 1
    // Published for other scene parts (subway √zoom width, label tiers, trains). `focus`
    // is the live world point framed at the view's centre (window-light distance fade).
    camera.userData.fitZoom = zoom
    camera.userData.focus = focus.current
    if (startView) {
      focus.current.set(startView.x, startView.y, startView.z)
      userZoom.current = Math.min(ZOOM.maxOverCore, Math.max(minFactor.current, startView.zoom))
    }
    emitState()
  }, [camera, size, fitPoints, islandPoints, pivot, pitch, yaw, startView]) // eslint-disable-line react-hooks/exhaustive-deps

  // Zoom / pan / reset input on the canvas (A4; unchanged behaviour).
  useEffect(() => {
    const el = gl.domElement
    const right = () => new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const up = () => new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)

    // Keep the world point under the cursor fixed while zooming.
    const zoomAt = (clientX: number, clientY: number, factor: number) => {
      const rect = el.getBoundingClientRect()
      const ox = clientX - rect.left - rect.width / 2 - anchor.current.x
      const oy = clientY - rect.top - rect.height / 2 - anchor.current.y
      const oldZ = effZoom()
      const next = Math.min(ZOOM.maxOverCore, Math.max(minFactor.current, userZoom.current * factor))
      userZoom.current = next
      const newZ = effZoom()
      const k = 1 / oldZ - 1 / newZ
      focus.current.addScaledVector(right(), ox * k).addScaledVector(up(), -oy * k)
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
      focus.current.addScaledVector(right(), -dx / z).addScaledVector(up(), dy / z)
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

  // Mouse parallax targets. Off under reduced motion: the view snaps back to rest.
  useEffect(() => {
    const p = parallax.current
    if (reducedMotion) { p.yaw = p.tilt = p.tYaw = p.tTilt = 0; return }
    const onMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1
      const ny = (e.clientY / window.innerHeight) * 2 - 1
      p.tYaw = nx * CAMERA.parallaxYawDeg * DEG
      p.tTilt = -ny * CAMERA.parallaxPitchDeg * DEG
    }
    window.addEventListener("mousemove", onMove)
    return () => window.removeEventListener("mousemove", onMove)
  }, [reducedMotion])

  // Apply zoom + placement (+ eased parallax) every frame. Refs only, no React state.
  useFrame(() => {
    const ortho = camera as OrthographicCamera
    const z = Math.min(ZOOM.maxOverCore * fitZoom.current, Math.max(minFactor.current * fitZoom.current, effZoom()))
    if (Math.abs(ortho.zoom - z) > 1e-4) { ortho.zoom = z; ortho.updateProjectionMatrix() }
    camera.userData.zoomFactor = z / fitZoom.current
    const p = parallax.current
    if (!reducedMotion) {
      p.yaw += (p.tYaw - p.yaw) * CAMERA.lerp
      p.tilt += (p.tTilt - p.tilt) * CAMERA.lerp
    }
    basis(pitch + p.tilt, yaw + p.yaw)
    camera.quaternion.copy(_q)
    // Look point: offset from focus so focus lands on the framing rect's centre.
    _look.copy(focus.current)
      .addScaledVector(_right, -anchor.current.x / z)
      .addScaledVector(_up, anchor.current.y / z)
    camera.position.copy(_look).addScaledVector(_dir, DIST)
  })

  return null
}
