"use client"
// Phone navigation helpers (lane S5, docs/TRANSITIONS-RUN.md §B). No copy here, only behaviour.
import { useEffect, useMemo } from "react"
// Constants-only subpath: the "@dhruv/city" index would pull three.js into the eager bundle.
import { FRAMING, TRANSITION } from "@dhruv/city/constants"
import type { ScreenRect, SectionId } from "@dhruv/city"
import { travelToMap } from "@/lib/travel"

/** Collapsed height of the bottom sheet in CSS px, without the safe-area inset. The map's phone
 *  framing keeps this much room at the bottom (CameraRig PHONE_SHEET_PX; FRAMING.phoneSheetPx once
 *  docs/handoffs/s5-to-i.md lands). */
export const SHEET_PX = FRAMING.phoneSheetPx
/** Height of the "Next stop" strip that sits on top of the collapsed sheet during a ride. */
export const NEXT_STOP_PX = 44

// ── In-app history ──────────────────────────────────────────────────────────
// A deep link has nothing in-app to go back to, so "back" would leave the site. PhoneNav (mounted once
// in the root layout) records route changes here; the back helpers fall back to "/" without them.
let navCount = 0
let prevPath: string | null = null
let curPath: string | null = null

export function useTrackNavigation(pathname: string): void {
  useEffect(() => {
    if (curPath !== null && curPath !== pathname) { prevPath = curPath; navCount++ }
    curPath = pathname
  }, [pathname])
}

export interface BackNavigation {
  /** One step back (system-back semantics), or the map on a deep link. */
  back(): void
  /** Back to the map: history.back() when the previous page was the map, otherwise "/". */
  toMap(): void
}

// Both ways are subway trips (lane T4): lib/travel.ts turns the popstate of history.back() into the
// reverse trip, and travelToMap() runs UNFOLD → UNDIVE (or a plain push when the map isn't live).
export function useBackNavigation(): BackNavigation {
  return useMemo(() => ({
    back: () => { if (navCount > 0) window.history.back(); else void travelToMap({ source: "back" }) },
    toMap: () => { if (navCount > 0 && prevPath === "/") window.history.back(); else void travelToMap({ source: "back" }) },
  }), [])
}

// ── Map gestures ────────────────────────────────────────────────────────────
// The canvas sits behind section pages, so its touch gestures (pan, pinch, double tap) must be off
// there. Contract with @dhruv/city hooks/useTouchGestures: <html data-city-gestures="off"> turns them
// off and the "city:gestures" event re-syncs the canvas's touch-action at once.
export function useMapGestures(enabled: boolean): void {
  useEffect(() => {
    const root = document.documentElement
    if (enabled) delete root.dataset.cityGestures
    else root.dataset.cityGestures = "off"
    window.dispatchEvent(new Event("city:gestures"))
  }, [enabled])
}

// ── Dive origin ─────────────────────────────────────────────────────────────
// On phones the station dive grows from the tapped station: the chip's own rect with a
// TRANSITION.phoneDiveRadiusPx (20px) corner radius. The chip announces its rect; lib/travel.ts
// (lane T4, via <TravelRoot>) grows the next phone DIVE from it.
export interface DiveOrigin { id: SectionId; rect: ScreenRect; radiusPx: number }
export const DIVE_ORIGIN_EVENT = "city:dive-origin"

export function announceDiveOrigin(id: SectionId, el: Element): DiveOrigin {
  const r = el.getBoundingClientRect()
  const detail: DiveOrigin = {
    id,
    rect: { x: r.left, y: r.top, width: r.width, height: r.height },
    radiusPx: TRANSITION.phoneDiveRadiusPx,
  }
  window.dispatchEvent(new CustomEvent<DiveOrigin>(DIVE_ORIGIN_EVENT, { detail }))
  return detail
}
