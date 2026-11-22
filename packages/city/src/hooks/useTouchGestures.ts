import { useEffect, useRef, type RefObject } from "react"

// Touch gestures on the map canvas (phones and touch screens; docs/TRANSITIONS-RUN.md §B, lane S5).
//   one finger   pans, but only past the default zoom (the desktop drag rule). At the default view a
//                one-finger drag belongs to the browser, so the page still scrolls.
//   two fingers  pinch zoom toward the midpoint, and the map follows the midpoint.
//   double tap   zoom 2× at the tap (the desktop double-click).
//   tap          left alone: the browser's click reaches r3f, so a tap on a slab or zone opens it
//                (tap replaces hover).
// Scroll is never hijacked. touch-action is "pan-y" at the default view and "none" only while the map
// is zoomed in. Content pages turn gestures off with <html data-city-gestures="off"> (touch-action
// "auto", every touch ignored) and fire "city:gestures" so the canvas re-syncs at once.
// Refs and DOM listeners only: no React state, nothing per frame.

export interface TouchGestureApi {
  zoomAt(clientX: number, clientY: number, factor: number): void // keeps the point under (x, y) fixed
  panBy(dxPx: number, dyPx: number): void                         // CSS px; the map follows the finger
  isZoomed(): boolean                                             // past the default view
}

/** `<html data-city-gestures="off">` turns map gestures off (content pages); this event re-syncs them. */
export const GESTURES_EVENT = "city:gestures"

const TAP_MOVE_PX = 10      // a touch that moves further is a drag, not a tap
const TAP_MS = 300          // max touch length of a tap
const DOUBLE_TAP_MS = 320   // max gap between the two taps' ends
const DOUBLE_TAP_PX = 32    // max distance between the two taps
const COMPAT_MOUSE_MS = 1000 // mouse events this soon after a touch are the browser's compatibility events

export function mapGesturesEnabled(): boolean {
  return typeof document === "undefined" || document.documentElement.dataset.cityGestures !== "off"
}

/**
 * Attaches the gestures to `el` (the r3f canvas). Returns a ref holding the time of the last touch
 * (performance.now()), so mouse-only behaviour (parallax, double-click) can skip the compatibility
 * mouse events a touch screen fires after a tap. See `fromTouch()`.
 */
export function useTouchGestures(el: HTMLElement | null, api: RefObject<TouchGestureApi | null>): RefObject<number> {
  const lastTouchMs = useRef(-Infinity)

  useEffect(() => {
    if (!el) return
    const prevTouchAction = el.style.touchAction
    const sync = () => {
      el.style.touchAction = !mapGesturesEnabled() ? "auto" : api.current?.isZoomed() ? "none" : "pan-y"
    }

    let tap: { x: number; y: number; t: number } | null = null // the current touch, while it may be a tap
    let lastTap: { x: number; y: number; t: number } | null = null
    let multi = false                    // a second finger joined this gesture
    let lastX = 0, lastY = 0             // one-finger pan
    let pinchDist = 0, midX = 0, midY = 0 // two-finger pinch

    const startPinch = (a: Touch, b: Touch) => {
      pinchDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      midX = (a.clientX + b.clientX) / 2
      midY = (a.clientY + b.clientY) / 2
    }

    const onStart = (e: TouchEvent) => {
      lastTouchMs.current = performance.now()
      if (!mapGesturesEnabled()) return
      const ts = e.touches
      if (ts.length === 1) {
        tap = { x: ts[0].clientX, y: ts[0].clientY, t: e.timeStamp }
        multi = false
        lastX = ts[0].clientX; lastY = ts[0].clientY
      } else if (ts.length >= 2) {
        multi = true; tap = null; lastTap = null
        if (e.cancelable) e.preventDefault() // the page must not scroll or zoom under a pinch
        startPinch(ts[0], ts[1])
      }
    }

    const onMove = (e: TouchEvent) => {
      lastTouchMs.current = performance.now()
      const a = api.current
      if (!a || !mapGesturesEnabled()) return
      const ts = e.touches
      if (ts.length >= 2) {
        if (e.cancelable) e.preventDefault()
        const p = ts[0], q = ts[1]
        const d = Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY)
        const mx = (p.clientX + q.clientX) / 2, my = (p.clientY + q.clientY) / 2
        if (pinchDist > 0 && d > 0) {
          a.panBy(mx - midX, my - midY)
          a.zoomAt(mx, my, d / pinchDist)
        }
        pinchDist = d; midX = mx; midY = my
        return
      }
      if (ts.length !== 1) return
      const t = ts[0]
      if (tap && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > TAP_MOVE_PX) tap = null
      // One finger pans only past the default view; otherwise the browser scrolls the page (pan-y).
      if (a.isZoomed()) {
        if (e.cancelable) e.preventDefault()
        a.panBy(t.clientX - lastX, t.clientY - lastY)
      }
      lastX = t.clientX; lastY = t.clientY
    }

    const onEnd = (e: TouchEvent) => {
      lastTouchMs.current = performance.now()
      if (!mapGesturesEnabled()) return
      const ts = e.touches
      if (ts.length === 1) { // pinch → one finger left: carry on as a pan from where it is
        lastX = ts[0].clientX; lastY = ts[0].clientY; pinchDist = 0
        return
      }
      if (ts.length > 1) { startPinch(ts[0], ts[1]); return }
      const c = e.changedTouches[0]
      if (c && tap && !multi && e.timeStamp - tap.t < TAP_MS) {
        const prev = lastTap
        if (prev && e.timeStamp - prev.t < DOUBLE_TAP_MS && Math.hypot(c.clientX - prev.x, c.clientY - prev.y) < DOUBLE_TAP_PX) {
          if (e.cancelable) e.preventDefault() // no click / dblclick for the second tap
          api.current?.zoomAt(c.clientX, c.clientY, 2)
          lastTap = null
        } else {
          lastTap = { x: c.clientX, y: c.clientY, t: e.timeStamp }
        }
      } else {
        lastTap = null
      }
      tap = null; multi = false; pinchDist = 0
      sync()
    }

    const onCancel = () => {
      tap = null; lastTap = null; multi = false; pinchDist = 0
      sync()
    }

    sync()
    el.addEventListener("touchstart", onStart, { passive: false })
    el.addEventListener("touchmove", onMove, { passive: false })
    el.addEventListener("touchend", onEnd, { passive: false })
    el.addEventListener("touchcancel", onCancel)
    window.addEventListener("city:viewstate", sync) // zoom changed by wheel, double-click, reset or a resize
    window.addEventListener(GESTURES_EVENT, sync)
    return () => {
      el.removeEventListener("touchstart", onStart)
      el.removeEventListener("touchmove", onMove)
      el.removeEventListener("touchend", onEnd)
      el.removeEventListener("touchcancel", onCancel)
      window.removeEventListener("city:viewstate", sync)
      window.removeEventListener(GESTURES_EVENT, sync)
      el.style.touchAction = prevTouchAction
    }
  }, [el, api])

  return lastTouchMs
}

/** True for the compatibility mouse events a touch screen fires right after a touch. */
export function fromTouch(lastTouchMs: RefObject<number>): boolean {
  return performance.now() - lastTouchMs.current < COMPAT_MOUSE_MS
}
