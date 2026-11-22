"use client"
import { useEffect, useRef, type RefObject } from "react"
import { useBackNavigation } from "./navigation"

// Swipe down to go back (docs/TRANSITIONS-RUN.md §B). Lane S3 attaches it to the page's header band:
//   const band = useRef<HTMLDivElement>(null)
//   useSwipeBack(band, { onProgress: p => ... })   // optional feedback, 0..1 while pulling
// A one-finger downward swipe on the element goes back, but only while the page is scrolled to the
// top. Anywhere else a downward swipe is a scroll up, and the hook never touches scroll: it decides
// on the first 10px of movement and only cancels the touch (no pull-to-refresh, no bounce) when it
// is a pull at the top. Touch only; mouse and keyboard users have the "Back to map" pill.

export interface SwipeBackOptions {
  /** Default: one step back in the site's history (system back), or "/" after a deep link. */
  onBack?: () => void
  /** Pull distance that goes back, CSS px. Default 72. */
  thresholdPx?: number
  /** 0..1 while pulling, 0 again on release or cancel. The hook never styles the element itself. */
  onProgress?: (p: number) => void
  enabled?: boolean
}

const DECIDE_PX = 10      // movement before the gesture is classified
const FLICK_PX_PER_MS = 0.6

// Nearest scrolling ancestor's offset (or the window's): the swipe only counts at the top.
function scrolledFromTop(el: HTMLElement): number {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p.scrollTop
  }
  return window.scrollY
}

export function useSwipeBack(ref: RefObject<HTMLElement | null>, opts: SwipeBackOptions = {}): void {
  const nav = useBackNavigation()
  const latest = useRef({ opts, nav })
  useEffect(() => { latest.current = { opts, nav } })
  const enabled = opts.enabled ?? true

  useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return
    let x0 = 0, y0 = 0, t0 = 0, dy = 0
    let state: "idle" | "deciding" | "pulling" | "ignored" = "idle"
    const threshold = () => latest.current.opts.thresholdPx ?? 72
    const progress = (p: number) => latest.current.opts.onProgress?.(p)

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) { if (state === "pulling") progress(0); state = "ignored"; return }
      const t = e.touches[0]
      x0 = t.clientX; y0 = t.clientY; t0 = e.timeStamp; dy = 0
      state = scrolledFromTop(el) <= 0 ? "deciding" : "ignored"
    }
    const onMove = (e: TouchEvent) => {
      if (state === "idle" || state === "ignored" || e.touches.length !== 1) return
      const t = e.touches[0]
      const dx = t.clientX - x0
      dy = t.clientY - y0
      if (state === "deciding") {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE_PX) return
        state = dy > 0 && dy > Math.abs(dx) * 1.5 ? "pulling" : "ignored"
        if (state === "ignored") return
      }
      if (e.cancelable) e.preventDefault() // a pull at the top: no pull-to-refresh, no overscroll bounce
      progress(Math.min(1, Math.max(0, dy) / threshold()))
    }
    const onEnd = (e: TouchEvent) => {
      if (state === "pulling") {
        progress(0)
        const v = dy / Math.max(1, e.timeStamp - t0)
        if (dy >= threshold() || (dy >= threshold() / 2 && v > FLICK_PX_PER_MS)) {
          const { opts: o, nav: n } = latest.current
          ;(o.onBack ?? n.back)()
        }
      }
      if (e.touches.length === 0) state = "idle"
    }
    const onCancel = () => { if (state === "pulling") progress(0); state = "idle" }

    el.addEventListener("touchstart", onStart, { passive: true })
    el.addEventListener("touchmove", onMove, { passive: false })
    el.addEventListener("touchend", onEnd, { passive: true })
    el.addEventListener("touchcancel", onCancel, { passive: true })
    return () => {
      el.removeEventListener("touchstart", onStart)
      el.removeEventListener("touchmove", onMove)
      el.removeEventListener("touchend", onEnd)
      el.removeEventListener("touchcancel", onCancel)
    }
  }, [ref, enabled])
}
