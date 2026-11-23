"use client"
// Adaptive resolution (city final run, decision 5; lane C2): drei's <AdaptiveDpr> and
// <PerformanceMonitor> over r3f's own performance store, nothing hand-rolled:
//
//   - While the camera moves (pan, zoom, parallax easing, a trip's camera), this calls r3f's
//     performance.regress() every moving frame: performance.current drops to `min` and comes back to
//     `max` DEBOUNCE_MS after the last call. <AdaptiveDpr> sets the canvas DPR to current × the initial
//     DPR, so a moving camera renders at MOVE × the DPR (slightly softer, cheaper fill) and the frame
//     at rest is full resolution again.
//   - <PerformanceMonitor> watches the frame rate; if it stays under its bounds it lowers `max` (and
//     `current`) to DECLINED, so the canvas keeps a slightly lower DPR at rest too; if it recovers, back
//     to 1. Three flip-flops at most, then it stays declined.
//   - Never below 1 device px per CSS px: on a 1× screen (desktop) there is nothing to drop, so motion
//     never regresses there and a decline can't blur it.
//   - Both start SETTLE_S after the buildings first draw (<html data-city="drawn">): the start-up frames
//     (program links, staged mounts) would read as a decline, and a canvas resize then is wasted work.
// Every pixel-snapped effect (windows, street/car lights) reads the renderer's pixel ratio per frame,
// so they stay crisp at either DPR.
import { useEffect, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { AdaptiveDpr, PerformanceMonitor } from "@react-three/drei"
import * as THREE from "three"

const MOVE = 0.75          // × DPR while the camera moves
const DECLINED = 0.75      // × DPR at rest after PerformanceMonitor declines
const DEBOUNCE_MS = 250    // full resolution this long after the camera stops
const MOVE_PX = 0.5        // CSS px of camera motion per frame that counts as moving
const CAMERA_DIST = 3000   // CameraRig's DIST: a rotation by θ moves the focus θ × this
// fps bounds for PerformanceMonitor: decline under 40 (60 on ≥ 100 Hz screens), incline from 90% of the
// refresh rate (drei's default upper bound, 60, is rarely reached on a 60 Hz screen).
const BOUNDS = (hz: number): [number, number] => (hz > 100 ? [60, 0.9 * hz] : [40, 54])
const SETTLE_S = 3

const _pos = new THREE.Vector3()
const _q = new THREE.Quaternion()

export function AdaptiveResolution() {
  const set = useThree(s => s.set)
  const initialDpr = useThree(s => s.viewport.initialDpr)
  const floor = initialDpr > 0 ? Math.min(1, 1 / initialDpr) : 1 // the factor that gives DPR 1
  const level = (max: number) => set(s => ({
    performance: { ...s.performance, max, current: max, min: Math.max(floor, Math.min(max, MOVE)), debounce: DEBOUNCE_MS },
  }))
  useEffect(() => { level(1) }, [initialDpr]) // eslint-disable-line react-hooks/exhaustive-deps

  const last = useRef<{ pos: THREE.Vector3; q: THREE.Quaternion; zoom: number } | null>(null)
  const [on, setOn] = useState(false)
  const drawnAt = useRef<number | null>(null)
  useFrame(({ camera, size, performance, clock }) => {
    if (!on) {
      if (drawnAt.current === null && document.documentElement.getAttribute("data-city") === "drawn") drawnAt.current = clock.elapsedTime
      if (drawnAt.current !== null && clock.elapsedTime - drawnAt.current > SETTLE_S) setOn(true)
      return
    }
    const o = camera as THREE.OrthographicCamera
    _pos.setFromMatrixPosition(camera.matrixWorld)
    _q.setFromRotationMatrix(camera.matrixWorld)
    const zoom = o.isOrthographicCamera ? o.zoom : 1
    const prev = last.current
    if (!prev) { last.current = { pos: _pos.clone(), q: _q.clone(), zoom }; return }
    // CSS px per world unit (ortho), then how far the picture moved this frame.
    const ppu = o.isOrthographicCamera ? (zoom * size.height) / Math.max(1e-6, o.top - o.bottom) : 1
    const moved = _pos.distanceTo(prev.pos) * ppu
      + prev.q.angleTo(_q) * CAMERA_DIST * ppu
      + (Math.abs(zoom - prev.zoom) / Math.max(1e-6, prev.zoom)) * Math.max(size.width, size.height) * 0.5
    prev.pos.copy(_pos); prev.q.copy(_q); prev.zoom = zoom
    if (moved > MOVE_PX && performance.min < performance.max) performance.regress()
  })

  if (!on) return null
  return (
    <>
      <PerformanceMonitor flipflops={3} bounds={BOUNDS} onDecline={() => level(Math.max(floor, DECLINED))} onIncline={() => level(1)}
        onFallback={() => level(Math.max(floor, DECLINED))} />
      <AdaptiveDpr />
    </>
  )
}
