import { useThree, useFrame } from "@react-three/fiber"
import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import type { OrthographicCamera } from "three"
import { CAMERA, FRAMING, ZOOM } from "../constants"
import { fromTouch, useTouchGestures, type TouchGestureApi } from "../hooks/useTouchGestures"
import { camParams } from "../travel/pose"
import { diveNeedsView, diveView, publishCamera, setProjectionFov, stepDive, type DiveState } from "../travel/dive"
import { tripCamera, tripView } from "../travel/camera"
import type { TripState } from "../travel/TripLayer"
import { PLATFORM_VIEW, readMapCamParam, readReviewParam, stepPlatform, type PlatformState, type PlatformView } from "../travel/platform"
import { HULL_XZ, inHull } from "./hull"
import { setViewCamera } from "../view"

const DEG = Math.PI / 180
// Correction 1: the mock's tilt=56° is measured from straight down, i.e. 34°
// below horizontal, so the X rotation is CAMERA.pitchDeg = -34° (NOT -56°), yaw -32°.
// With the un-mirrored projection this views from the south looking north:
// FiDi in front, north up, east on the right.
const DIST = 3000
const DEPTH = 60000            // ortho near/far half-range: whole subway extent + tall towers
const FIT_MARGIN = 1 + ZOOM.marginPct
const WHEEL_STEP = 1.0015      // per wheel-delta unit

// Phones (< FRAMING.mobileBreakpointPx), docs/TRANSITIONS-RUN.md §B "portrait framing of Manhattan".
// The yaw already runs the avenues up the screen, so instead of fitting the wide core into the
// bottom 55%, the island's long axis is fitted into the phone's height: full width, from the top
// down to the collapsed bottom sheet. Fit target: Manhattan's outline (scene/hull.ts) on both layers
// plus the core's tower tops.
// Collapsed height of the phone bottom sheet (apps/web/src/components/phone, SHEET_PX there).
// Local until it becomes FRAMING.phoneSheetPx (docs/handoffs/s5-to-i.md).
export const PHONE_SHEET_PX = FRAMING.phoneSheetPx

function phoneFitPoints(fitPoints: Float32Array, gap: number): Float32Array {
  const pts: number[] = []
  for (const [x, z] of HULL_XZ) pts.push(x, 0, z, x, gap, z)
  // fitPoints = the core rectangle on both layers + the tower tops inside it (City.tsx corePoints).
  // Keep only the tower tops standing in Manhattan: the core rectangle and the Brooklyn / Queens
  // skylines inside it would widen the portrait fit.
  for (let i = 0; i < fitPoints.length; i += 3) {
    const x = fitPoints[i], y = fitPoints[i + 1], z = fitPoints[i + 2]
    if (y > gap + 1 && inHull(x, z)) pts.push(x, y, z)
  }
  return new Float32Array(pts)
}

// Screen rectangle (CSS px, y down) the default view fits the core into.
// Desktop: the right ~64% of the canvas, never left of the hero-copy column.
// Phone (< breakpoint): full width, from the top to the collapsed bottom sheet (see above).
export interface FrameRect { x0: number; x1: number; y0: number; y1: number }
export function framingRect(width: number, height: number): FrameRect {
  if (width < FRAMING.mobileBreakpointPx) {
    return { x0: 0, x1: width, y0: 0, y1: Math.max(1, height - PHONE_SHEET_PX) }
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
// This frame's map params, and the trip camera (lane C4) blended from them (= map outside a trip).
const _map = camParams()
const _cam = camParams()
const _trip = tripView()
// Dive (lane S1): what is applied while diving, and the view it is framed in.
const _dive = camParams()
const _view = diveView()
// Map ↔ platform (lane R4): the orthographic stand-in of the platform camera, and its view.
const _plat = camParams()
const _pview: PlatformView = { width: 1, height: 1, phone: false }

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

/**
 * The map's fov (degrees) for this page: CAMERA.fovDeg when CAMERA.model is "perspective" (decision 77), the
 * near-orthographic stand-in (PLATFORM_VIEW.mapFovDeg) under the ?ortho=1 dev flag or the orthographic model;
 * ?mapcam=persp,<fov> overrides it. Below 1° the fit and the projection maths stay orthographic.
 */
export function mapFovFor(search: string): number {
  if (new URLSearchParams(search).get("ortho") === "1") return PLATFORM_VIEW.mapFovDeg
  const forced = readMapCamParam(search)
  if (forced !== null) return forced
  return CAMERA.model === "perspective" ? CAMERA.fovDeg : PLATFORM_VIEW.mapFovDeg
}
const PERSPECTIVE_MIN_DEG = 1

const _rel = new THREE.Vector3()
/**
 * Perspective fit (decision 77): refine an orthographic fit (zoom = px per unit AT the focus plane, focus drawn
 * at the anchor) until every point projects inside the framing rect (÷ FIT_MARGIN) through the perspective camera
 * that CamParams stand for (look = focus − anchor / zoom, eye D = H / (2 zoom tan(fov / 2)) back): dolly by the
 * fit factor, slide the focus so the points' box is centred. Basis (_right/_up/_dir) must be set. ≤ 16 rounds.
 */
function perspectiveFit(points: Float32Array, zoom0: number, focus: THREE.Vector3, ax: number, ay: number, r: FrameRect,
  W: number, H: number, fovDeg: number): number {
  const t = Math.tan((fovDeg * DEG) / 2), f = H / (2 * t)
  const rcx = (r.x0 + r.x1) / 2, rcy = (r.y0 + r.y1) / 2
  const rw = (r.x1 - r.x0) / FIT_MARGIN, rh = (r.y1 - r.y0) / FIT_MARGIN
  let zoom = zoom0
  for (let it = 0; it < 16; it++) {
    const D = H / (2 * zoom * t)
    // eye = look − forward × D = look + _dir × D (_dir is the camera's +Z, pointing back).
    const ex = focus.x - _right.x * ax / zoom + _up.x * ay / zoom + _dir.x * D
    const ey = focus.y - _right.y * ax / zoom + _up.y * ay / zoom + _dir.y * D
    const ez = focus.z - _right.z * ax / zoom + _up.z * ay / zoom + _dir.z * D
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, behind = false
    for (let i = 0; i < points.length; i += 3) {
      _rel.set(points[i]! - ex, points[i + 1]! - ey, points[i + 2]! - ez)
      const zv = -_rel.dot(_dir)
      if (zv < D * 0.05) { behind = true; break }
      const sx = W / 2 + f * _rel.dot(_right) / zv, sy = H / 2 - f * _rel.dot(_up) / zv
      if (sx < x0) x0 = sx
      if (sx > x1) x1 = sx
      if (sy < y0) y0 = sy
      if (sy > y1) y1 = sy
    }
    if (behind) { zoom *= 0.7; continue }
    const k = Math.min(rw / Math.max(1e-6, x1 - x0), rh / Math.max(1e-6, y1 - y0))
    const dx = (x0 + x1) / 2 - rcx, dy = (y0 + y1) / 2 - rcy
    focus.addScaledVector(_right, dx / zoom).addScaledVector(_up, -dy / zoom)
    zoom *= k
    if (Math.abs(k - 1) < 1e-4 && Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) break
  }
  return zoom
}

export function CameraRig({
  reducedMotion,
  pitchDeg = CAMERA.pitchDeg,
  yawDeg = CAMERA.yawDeg,
  fitPoints,
  islandPoints,
  pivot,
  startView = null,
  trip = null,
  dive = null,
  platform = null,
}: {
  reducedMotion: boolean
  pitchDeg?: number
  yawDeg?: number
  fitPoints: Float32Array | null     // must be fully visible in the default view (core, both layers, towers)
  islandPoints: Float32Array | null  // zoom-out floor: the whole land (all 5 boroughs)
  pivot: [number, number, number]    // rotation centre for parallax (core centre, mid-gap)
  startView?: { x: number; y: number; z: number; zoom: number } | null // ?cam= review close-up
  /** The trip (travel/TripLayer.tsx): its frame, evaluated earlier in the same frame. Inactive (pose 0/0/0)
   *  → the map view, untouched; active → travel/camera.ts tripCamera (side view, swoop, close view). */
  trip?: TripState | null
  /** The station dive (travel/dive.ts), blended after the trip: pose 0/0 → the camera above, untouched. */
  dive?: DiveState | null
  /** Map ↔ platform (travel/platform.ts, lane R4), after the dive: pose 0/0 → the camera above, untouched;
   *  otherwise the frame is drawn through platform.camera (CityRenderer) and this rig applies its
   *  orthographic equivalent (same look point, view and visible height) for everything that reads it. */
  platform?: PlatformState | null
}) {
  const { camera, gl, size } = useThree()
  const invalidate = useThree(s => s.invalidate)
  // `focus` is the world point drawn at the framing rect's centre (`anchor`, px from the
  // canvas centre). The camera looks at focus − anchor/zoom, so parallax rotates the city
  // in place and zoom-to-cursor keeps the point under the cursor fixed.
  const focus = useRef(new THREE.Vector3())
  const baseFocus = useRef(new THREE.Vector3())
  const anchor = useRef({ x: 0, y: 0 })
  const fitZoom = useRef(1)
  const userZoom = useRef(1)
  const minFactor = useRef(1) // zoom factor that shows the whole land (all 5 boroughs)
  const parallax = useRef({ yaw: 0, tilt: 0, tYaw: 0, tTilt: 0 })
  // Touch: pan / pinch / double tap (hooks/useTouchGestures). The input effect below fills the api.
  const touchApi = useRef<TouchGestureApi | null>(null)
  const fitted = useRef(false) // the default view has been fitted (getLabelRect needs real map params)
  const lastTouchMs = useTouchGestures(gl.domElement, touchApi)
  const pitch = pitchDeg * DEG
  const yaw = yawDeg * DEG
  // The map's fov (decision 77: perspective, CAMERA.fovDeg; ?ortho=1 dev flag: the orthographic look).
  const [mapFov] = useState(() => (typeof window === "undefined" ? CAMERA.fovDeg : mapFovFor(window.location.search)))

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
    // pivot = core centre at mid-gap (City.tsx), so the layer gap is 2 × pivot y.
    const pts = size.width < FRAMING.mobileBreakpointPx ? phoneFitPoints(fitPoints, pivot[1] * 2) : fitPoints
    const e = extent(pts)
    const zoom = Math.min(rw / ((e.maxU - e.minU) * FIT_MARGIN), rh / ((e.maxV - e.minV) * FIT_MARGIN))
    let fitZ = zoom
    // Focus = the content's camera-plane centre, placed at the pivot's depth.
    const [px, py, pz] = pivot
    const uP = px * _right.x + py * _right.y + pz * _right.z
    const vP = px * _up.x + py * _up.y + pz * _up.z
    const uc = (e.minU + e.maxU) / 2, vc = (e.minV + e.maxV) / 2
    baseFocus.current.set(px, py, pz).addScaledVector(_right, uc - uP).addScaledVector(_up, vc - vP)
    anchor.current = { x: (r.x0 + r.x1) / 2 - size.width / 2, y: (r.y0 + r.y1) / 2 - size.height / 2 }
    // Perspective map (decision 77): the same framing, refined through the perspective camera (nearer parts
    // draw larger, so the dolly backs off until the whole core fits the rect again).
    const persp = mapFov >= PERSPECTIVE_MIN_DEG
    if (persp) fitZ = perspectiveFit(pts, zoom, baseFocus.current, anchor.current.x, anchor.current.y, r, size.width, size.height, mapFov)
    fitZoom.current = fitZ
    fitted.current = true

    if (islandPoints) {
      const isl = extent(islandPoints)
      let islandZoom = Math.min(rw / ((isl.maxU - isl.minU) * FIT_MARGIN), rh / ((isl.maxV - isl.minV) * FIT_MARGIN))
      if (persp) islandZoom = perspectiveFit(islandPoints, islandZoom, baseFocus.current.clone(), anchor.current.x, anchor.current.y, r, size.width, size.height, mapFov)
      minFactor.current = Math.min(1, islandZoom / fitZ)
    }
    focus.current.copy(baseFocus.current)
    userZoom.current = 1
    // Published for other scene parts (subway √zoom width, label tiers, trains). `focus`
    // is the live world point framed at the view's centre (window-light distance fade).
    camera.userData.fitZoom = fitZ
    camera.userData.focus = focus.current
    if (startView) {
      focus.current.set(startView.x, startView.y, startView.z)
      userZoom.current = Math.min(ZOOM.maxOverCore, Math.max(minFactor.current, startView.zoom))
    }
    emitState()
  }, [camera, size, fitPoints, islandPoints, pivot, pitch, yaw, startView, mapFov]) // eslint-disable-line react-hooks/exhaustive-deps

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

    // Pan by a screen delta (CSS px): the map follows the pointer / finger.
    const panBy = (dx: number, dy: number) => {
      const z = effZoom()
      focus.current.addScaledVector(right(), -dx / z).addScaledVector(up(), dy / z)
    }
    touchApi.current = { zoomAt, panBy, isZoomed: () => userZoom.current > 1.001 }

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return // plain wheel scrolls the page
      e.preventDefault()
      zoomAt(e.clientX, e.clientY, Math.pow(WHEEL_STEP, -e.deltaY))
    }
    const onDblClick = (e: MouseEvent) => {
      if (fromTouch(lastTouchMs)) return // touch double tap is handled by useTouchGestures
      e.preventDefault(); zoomAt(e.clientX, e.clientY, 2)
    }

    // Drag to pan (only when zoomed past the default). Mouse and pen; touch is useTouchGestures.
    let dragging = false, lastX = 0, lastY = 0
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") return
      if (userZoom.current <= 1.001) return
      dragging = true; lastX = e.clientX; lastY = e.clientY
      el.setPointerCapture(e.pointerId)
    }
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return
      const dx = e.clientX - lastX, dy = e.clientY - lastY
      lastX = e.clientX; lastY = e.clientY
      panBy(dx, dy)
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
      touchApi.current = null
    }
  }, [camera, gl]) // eslint-disable-line react-hooks/exhaustive-deps

  // Mouse parallax targets. Off under reduced motion: the view snaps back to rest.
  useEffect(() => {
    const p = parallax.current
    if (reducedMotion) { p.yaw = p.tilt = p.tYaw = p.tTilt = 0; return }
    const onMove = (e: MouseEvent) => {
      if (fromTouch(lastTouchMs)) return // a tap's compatibility mousemove must not swing the city
      const nx = (e.clientX / window.innerWidth) * 2 - 1
      const ny = (e.clientY / window.innerHeight) * 2 - 1
      p.tYaw = nx * CAMERA.parallaxYawDeg * DEG
      p.tTilt = -ny * CAMERA.parallaxPitchDeg * DEG
    }
    window.addEventListener("mousemove", onMove)
    return () => window.removeEventListener("mousemove", onMove)
  }, [reducedMotion, lastTouchMs])

  // The trip's / dive's focus, published as camera.userData.focus while either runs (window-light fade).
  const rideFocus = useRef(new THREE.Vector3())

  // The dive's setters ask for frames (frameloop "demand" while a page's band region renders).
  useEffect(() => {
    if (!dive) return
    dive.invalidate = invalidate
    dive.canvas = gl.domElement
    return () => { dive.invalidate = null; dive.canvas = null }
  }, [dive, invalidate, gl])
  useEffect(() => {
    if (!platform) return
    // Dev review flags (travel/platform.ts): ?review=persp,… (a free perspective camera), ?mapcam=persp[,fov].
    platform.review = readReviewParam(window.location.search)
    platform.mapFovDeg = mapFov
    platform.invalidate = invalidate
    platform.canvas = gl.domElement
    return () => { platform.invalidate = null; platform.canvas = null; gl.domElement.style.pointerEvents = "" }
  }, [platform, invalidate, gl, mapFov])
  // S1's pure projection maths (getLabelRect / getStationRect, travel/dive.ts) follow the map's camera.
  useEffect(() => { setProjectionFov(mapFov >= PERSPECTIVE_MIN_DEG ? mapFov : 0) }, [mapFov])
  const onPlatform = useRef(false)

  // Apply zoom + placement (+ eased parallax) every frame. Refs only, no React state.
  useFrame(() => {
    const ortho = camera as OrthographicCamera
    const p = parallax.current
    if (!reducedMotion) {
      p.yaw += (p.tYaw - p.yaw) * CAMERA.lerp
      p.tilt += (p.tTilt - p.tilt) * CAMERA.lerp
    }
    // The map view's params; during a trip (lane C4) blended toward the trip camera.
    _map.zoom = Math.min(ZOOM.maxOverCore * fitZoom.current, Math.max(minFactor.current * fitZoom.current, effZoom()))
    _map.fx = focus.current.x; _map.fy = focus.current.y; _map.fz = focus.current.z
    _map.ax = anchor.current.x; _map.ay = anchor.current.y
    _map.pitch = pitch + p.tilt; _map.yaw = yaw + p.yaw
    const tf = trip?.frame ?? null
    const travelling = !!tf?.active && !!trip?.geom
    let r = _map
    if (travelling) {
      // From: an interrupted trip's camera, else (page → page, lane S1) the parked dive pose, else the map.
      const from = trip!.park ?? dive?.park ?? _map
      const rect = gl.domElement.getBoundingClientRect()
      _trip.width = size.width; _trip.height = size.height; _trip.left = rect.left; _trip.top = rect.top
      _trip.vw = window.innerWidth; _trip.vh = window.innerHeight
      _trip.phone = size.width < FRAMING.mobileBreakpointPx; _trip.fitZoom = fitZoom.current
      r = tripCamera(trip!.geom!, tf!, _map, from, _trip, _cam)
    }
    // The station dive (lane S1), after the trip: idle → `r` itself.
    let c = r
    if (dive) {
      let view = null
      if (diveNeedsView(dive)) {
        const rect = gl.domElement.getBoundingClientRect()
        const fr = framingRect(size.width, size.height)
        _view.width = size.width; _view.height = size.height; _view.rectWidth = fr.x1 - fr.x0
        _view.phone = size.width < FRAMING.mobileBreakpointPx
        _view.left = rect.left; _view.top = rect.top; _view.vw = window.innerWidth; _view.vh = window.innerHeight
        view = _view
      }
      c = stepDive(dive, r, travelling ? tf : null, view, _dive)
      publishCamera(dive, _map, c, size.width, size.height, pivot[1] * 2, fitted.current)
    }
    if (trip) Object.assign(trip.applied, c)
    // Map ↔ platform (lane R4), last: idle → `c` itself (the map exactly).
    if (platform) {
      _pview.width = size.width; _pview.height = size.height; _pview.phone = size.width < FRAMING.mobileBreakpointPx
      c = stepPlatform(platform, c, _pview, _plat)
      // Off the map, the canvas takes no input (no zoom / pan / zone clicks behind the platform's page).
      if (platform.active !== onPlatform.current) {
        onPlatform.current = platform.active
        gl.domElement.style.pointerEvents = platform.active ? "none" : ""
      }
    }
    const z = c.zoom
    if (Math.abs(ortho.zoom - z) > 1e-4) { ortho.zoom = z; ortho.updateProjectionMatrix() }
    camera.userData.zoomFactor = z / fitZoom.current
    camera.userData.focus = c !== _map ? rideFocus.current.set(c.fx, c.fy, c.fz) : focus.current
    basis(c.pitch, c.yaw)
    camera.quaternion.copy(_q)
    // Look point: offset from focus so focus lands on the framing rect's centre.
    _look.set(c.fx, c.fy, c.fz)
      .addScaledVector(_right, -c.ax / z)
      .addScaledVector(_up, c.ay / z)
    camera.position.copy(_look).addScaledVector(_dir, DIST)
    // This frame's drawing camera for everything sized in screen px (view.ts): the perspective map / platform
    // camera when it draws, else this orthographic one.
    camera.updateMatrixWorld()
    setViewCamera(platform?.active ? platform.camera : camera, gl)
  })

  return null
}
