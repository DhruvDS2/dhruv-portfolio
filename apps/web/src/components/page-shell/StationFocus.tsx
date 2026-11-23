"use client"
// h1 focus island (Lane S3). Renders nothing. After a client-side navigation into or between
// section pages it moves focus to the station sign's <h1> (Next 16 leaves focus where it was).
// Not on the first document load: a deep link keeps the browser's default focus (and its #hash).
//
// Timing contract with the station-dive timeline (S2/S4), see ./contract.ts:
//   - no transition running (no <html data-station-phase>)  → focus on the next frame
//   - transition running → wait for `window` event "station:fold-end" (FOLD_END_EVENT),
//     with a FOCUS_FALLBACK_MS safety net
//   - the event always focuses the h1, so S2 can also fire it after a same-route replay
// Focus uses preventScroll: the shell never moves the page on its own.
// Lane T4: it also tells the travel function (lib/travel.ts) that this route has rendered, before
// paint, so a trip holding at FOLD start goes on and a page that mounts mid-FOLD is placed at once.
import { useEffect, useLayoutEffect, useRef } from "react"
import { usePathname } from "next/navigation"
import { routeCommitted } from "@/lib/travel"
import { FOCUS_FALLBACK_MS, FOLD_END_EVENT, PHASE_ATTR, STATION_H1_ID, focusStationHeading } from "./contract"

// The first mount in this tab is a deep link only if the document was loaded at this path.
// (The (sections) layout also mounts fresh on a client navigation from "/", so a plain
// "first render" flag would skip exactly the map → page case.)
let initialLoadHandled = false
function isInitialDocumentLoad(): boolean {
  if (initialLoadHandled) return false
  initialLoadHandled = true
  const nav = performance.getEntriesByType("navigation")[0]
  if (!nav) return true // can't tell: don't steal focus
  try {
    return new URL(nav.name).pathname === window.location.pathname
  } catch {
    return true
  }
}

export function StationFocus() {
  const pathname = usePathname()
  // One decision per pathname, reused when StrictMode (dev) re-runs the effect.
  const decision = useRef<{ path: string; focus: boolean } | null>(null)

  useLayoutEffect(() => { if (pathname) routeCommitted(pathname) }, [pathname])

  // The timeline's FOLD-end signal always focuses the h1.
  useEffect(() => {
    const onFoldEnd = () => { focusStationHeading() }
    window.addEventListener(FOLD_END_EVENT, onFoldEnd)
    return () => window.removeEventListener(FOLD_END_EVENT, onFoldEnd)
  }, [])

  useEffect(() => {
    if (decision.current?.path !== pathname) {
      const firstInMount = decision.current === null
      decision.current = { path: pathname, focus: !(firstInMount && isInitialDocumentLoad()) }
    }
    if (!decision.current.focus) return
    if (document.documentElement.hasAttribute(PHASE_ATTR)) {
      // A transition owns the timing; FOLD_END_EVENT (handled above) moves focus. The fallback is
      // only for a FOLD end that never comes: it is cancelled by FOLD_END_EVENT, and it never takes
      // focus from something the user moved to meanwhile (lane P3: it used to pull focus back to
      // the h1 ~2 s after a trip, after the user had already tabbed on).
      const startedOn = document.activeElement
      const fallback = window.setTimeout(() => {
        const a = document.activeElement
        const untouched = !a || a === document.body || a === startedOn || !a.isConnected
        if (a?.id !== STATION_H1_ID && untouched) focusStationHeading()
      }, FOCUS_FALLBACK_MS)
      const cancel = () => window.clearTimeout(fallback)
      window.addEventListener(FOLD_END_EVENT, cancel, { once: true })
      return () => {
        cancel()
        window.removeEventListener(FOLD_END_EVENT, cancel)
      }
    }
    const raf = requestAnimationFrame(() => { focusStationHeading() })
    return () => cancelAnimationFrame(raf)
  }, [pathname])

  return null
}
