"use client"
// Phone UI (< 768px). OWNED BY LANE S5 (docs/TRANSITIONS-RUN.md §B; decisions.md #9: this sheet IS the
// phone nav). Lane F mounts <PhoneNav /> once in the root layout, AFTER {children}: its in-flow spacer
// keeps the end of every page clear of the fixed sheet. Hidden from 768px up (md:hidden).
//
//   collapsed  a signage band at the bottom: grabber, white rule, six station chips (route bullet +
//              name, ZONES navOrder). A chip goes to /<id>; the current route is marked.
//   expanded   drag the sheet up or tap the grabber: one row per station with its place name.
//              Drag down, tap the grabber or the dimmed map, or press Escape to collapse.
//   pages      a "Back to map" pill (top left). The page shell adds swipe-down on its band with
//              useSwipeBack, and the system back gesture is plain history.
//   home       "/" is one screen (city final run, decision 2): no in-flow spacer there, the sheet
//              lies over the bottom of the map and the document never scrolls.
//   theme      the expanded sheet ends with the light/dark toggle row (lane C5, ThemeToggle).
//   ride       the `hud` slot (lane T4, t3-to-i #2): while a ride runs on a phone, <TravelRoot> passes
//              T3's <RideHud variant="phone"> and it sits here as the single "Next stop" strip above
//              the sheet. Chips and the back pill go through the travel function (lib/travel.ts).
// Grayscale except the route bullets (DESIGN.md §1–2). No blur, glow or shadow.
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type PointerEvent, type MouseEvent, type ReactNode } from "react"
import { RouteBullet } from "@dhruv/ui"
import { SECTIONS, type SectionId } from "@/lib/sections"
import { TravelLink } from "@/components/travel/TravelLink"
import { ThemeToggle } from "@/components/theme/ThemeToggle"
import {
  NEXT_STOP_PX, SHEET_PX, announceDiveOrigin, useBackNavigation, useMapGestures, useTrackNavigation,
} from "./navigation"

export { useSwipeBack, type SwipeBackOptions } from "./useSwipeBack"
export {
  SHEET_PX, NEXT_STOP_PX, DIVE_ORIGIN_EVENT, announceDiveOrigin, useBackNavigation,
  type BackNavigation, type DiveOrigin,
} from "./navigation"

// Interface labels from the spec (TRANSITIONS-RUN §B), not personal copy.
const LABELS = {
  stations: "Stations",
  open: "Show all stations",
  close: "Hide the station list",
  back: "Back to map",
} as const

const SAFE_BOTTOM = "env(safe-area-inset-bottom, 0px)"
const DRAG_START_PX = 8    // movement before a press on the sheet becomes a drag
const OPEN_DRAG_PX = 24    // drag up this far to expand
const CLOSE_DRAG_PX = 48   // drag down this far to collapse
const SWALLOW_CLICK_MS = 400

function activeSection(pathname: string): SectionId | null {
  return SECTIONS.find(s => pathname === `/${s.id}` || pathname.startsWith(`/${s.id}/`))?.id ?? null
}

const RM_QUERY = "(prefers-reduced-motion: reduce)"
function subscribeRm(cb: () => void) {
  const mq = window.matchMedia(RM_QUERY)
  mq.addEventListener("change", cb)
  return () => mq.removeEventListener("change", cb)
}
function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeRm, () => window.matchMedia(RM_QUERY).matches, () => false)
}

export interface PhoneNavProps {
  /** The ride HUD while a ride runs (lane T4 passes <RideHud ref={…} path={…} variant="phone" />).
   *  It sits in a fixed NEXT_STOP_PX strip right above the collapsed sheet. */
  hud?: ReactNode
}

export function PhoneNav({ hud = null }: PhoneNavProps) {
  const pathname = usePathname() ?? "/"
  const onMap = pathname === "/"
  const active = activeSection(pathname)
  const nav = useBackNavigation()
  const reducedMotion = useReducedMotion()
  useTrackNavigation(pathname)
  useMapGestures(onMap) // map gestures only on the map; never on content pages

  // Open state remembers the route it was opened on, so any navigation collapses the sheet.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname
  const setOpen = useCallback((v: boolean) => setOpenOn(v ? pathname : null), [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, setOpen])

  // Drag up / down on the sheet. Refs and inline transforms only while the finger is down.
  const sheetRef = useRef<HTMLElement>(null)
  const drag = useRef<{ id: number; y0: number; dy: number; moved: boolean } | null>(null)
  const swallowUntil = useRef(0)
  const settle = () => {
    const el = sheetRef.current
    if (el) { el.style.transition = ""; el.style.transform = "" }
  }
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return
    drag.current = { id: e.pointerId, y0: e.clientY, dy: 0, moved: false }
  }
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    d.dy = e.clientY - d.y0
    if (!d.moved) {
      if (Math.abs(d.dy) < DRAG_START_PX) return
      d.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    const el = sheetRef.current
    if (!el || reducedMotion) return
    // Follow the finger: the open sheet slides down with it; the collapsed one lifts a little.
    const off = open ? Math.max(0, d.dy) : Math.max(-16, Math.min(0, d.dy * 0.25))
    el.style.transition = "none"
    el.style.transform = `translateY(${off}px)`
  }
  const onPointerEnd = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    settle()
    if (!d.moved || e.type === "pointercancel") return
    swallowUntil.current = performance.now() + SWALLOW_CLICK_MS // the release must not tap a chip
    if (!open && d.dy <= -OPEN_DRAG_PX) setOpen(true)
    else if (open && d.dy >= CLOSE_DRAG_PX) setOpen(false)
  }
  // Keyboard focus leaving the open sheet (Tab past the last row, Shift+Tab back into the page)
  // collapses it, so focus never lands on content hidden under the dim layer (WCAG 2.4.11, lane P3).
  const onSheetBlur = (e: FocusEvent<HTMLElement>) => {
    const to = e.relatedTarget as Node | null
    if (open && to && !e.currentTarget.contains(to)) setOpen(false)
  }
  const onClickCapture = (e: MouseEvent) => {
    if (performance.now() < swallowUntil.current) { e.preventDefault(); e.stopPropagation() }
  }

  return (
    <div className="md:hidden">
      {/* In-flow spacer: page content ends above the fixed sheet. Not on the map: "/" never scrolls. */}
      {!onMap && <div aria-hidden="true" style={{ height: `calc(${SHEET_PX}px + ${SAFE_BOTTOM})` }} />}

      {!onMap && (
        // nav.toMap(): history back to the map when that's where we came from (popstate becomes the
        // reverse trip), else travelToMap(). data-travel="off": the delegated link handler skips it.
        <Link
          href="/"
          data-travel="off"
          onClick={(e) => { e.preventDefault(); nav.toMap() }}
          className="fixed left-3 top-[calc(env(safe-area-inset-top,0px)+12px)] z-50 inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--sg-chip-line)] bg-[var(--sg-bg)] pl-3.5 pr-4 text-[14px] font-medium leading-none text-[var(--sg-ink)] no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sg-ink)]"
        >
          <span aria-hidden="true">←</span>
          {LABELS.back}
        </Link>
      )}

      {hud && (
        <div
          className="pointer-events-none fixed inset-x-0 z-50"
          style={{ bottom: `calc(${SHEET_PX}px + ${SAFE_BOTTOM})`, height: NEXT_STOP_PX }}
        >
          {hud}
        </div>
      )}

      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-[var(--sg-scrim)] transition-opacity duration-300 starting:opacity-0"
        />
      )}

      <nav
        ref={sheetRef}
        aria-label={LABELS.stations}
        data-phone-sheet={open ? "open" : "collapsed"}
        className="fixed inset-x-0 bottom-0 z-50 touch-none select-none bg-[var(--sg-bg)] text-[var(--sg-ink)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ paddingBottom: SAFE_BOTTOM }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={onClickCapture}
        onBlur={onSheetBlur}
      >
        {/* Grabber: a 14px strip above the signage rule; the hit area reaches 30px up over the map. */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls="phone-stations"
          aria-label={open ? LABELS.close : LABELS.open}
          onClick={() => setOpen(!open)}
          className="relative flex h-[14px] w-full cursor-pointer items-start justify-center border-0 bg-transparent p-0 before:absolute before:inset-x-[28%] before:-top-[30px] before:bottom-0 before:content-[''] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sg-ink)]"
        >
          <span aria-hidden="true" className="mt-[5px] block h-[3px] w-8 rounded-full bg-[var(--sg-ink-2)]" />
        </button>

        <div className="border-t-[1.5px] border-[var(--sg-rule)]" id="phone-stations">
          {open ? (
            <StationList active={active} />
          ) : (
            <ul className="m-0 grid list-none grid-cols-6 gap-0 px-1 pb-[2.5px] pt-1">
              {SECTIONS.map(s => (
                <li key={s.id}>
                  <TravelLink
                    href={`/${s.id}`}
                    source="chip"
                    aria-current={active === s.id ? "page" : undefined}
                    onClick={(e) => { announceDiveOrigin(s.id, e.currentTarget) }}
                    className="group flex h-[50px] min-w-11 flex-col items-center justify-center gap-[5px] rounded-[20px] text-[var(--sg-ink)] no-underline [--bullet-size:26px] aria-[current=page]:bg-[var(--sg-raised)] aria-[current=page]:ring-1 aria-[current=page]:ring-inset aria-[current=page]:ring-[var(--sg-chip-line)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sg-ink)]"
                  >
                    <RouteBullet letter={s.bullet} color={s.accent} />
                    <span className="whitespace-nowrap text-[clamp(10.5px,2.95vw,11.5px)] font-medium leading-none tracking-[0.01em] decoration-2 underline-offset-[3px] group-aria-[current=page]:underline">
                      {s.label}
                    </span>
                  </TravelLink>
                </li>
              ))}
            </ul>
          )}
        </div>
      </nav>
    </div>
  )
}

// Expanded sheet: one row per station, place name in mono underneath. Rows enter with the
// TRANSITION.easeOut curve; reduced motion turns every transition off (ui styles.css).
function StationList({ active }: { active: SectionId | null }) {
  return (
    <div className="pb-2">
      <p className="m-0 px-4 pb-1 pt-3 font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--sg-ink-2)]">
        {LABELS.stations}
      </p>
      <ul className="m-0 list-none p-0 px-2">
        {SECTIONS.map((s, i) => (
          <li
            key={s.id}
            className="transition-[opacity,translate] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] starting:translate-y-[14px] starting:opacity-0"
            style={{ transitionDelay: `${i * 35}ms` }}
          >
            <TravelLink
              href={`/${s.id}`}
              source="chip"
              aria-current={active === s.id ? "page" : undefined}
              onClick={(e) => { announceDiveOrigin(s.id, e.currentTarget) }}
              className="group flex min-h-14 items-center gap-3.5 rounded-[20px] px-3 text-[var(--sg-ink)] no-underline [--bullet-size:28px] aria-[current=page]:bg-[var(--sg-raised)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sg-ink)]"
            >
              <RouteBullet letter={s.bullet} color={s.accent} />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="text-[17px] font-bold leading-none decoration-2 underline-offset-4 group-aria-[current=page]:underline">
                  {s.label}
                </span>
                <span className="truncate font-mono text-[12px] leading-none text-[var(--sg-ink-2)]">{s.sub}</span>
              </span>
            </TravelLink>
          </li>
        ))}
      </ul>
      <div className="mx-2 mt-1 border-t border-[rgb(var(--sg-line-rgb)/0.16)] px-3 pt-1">
        <ThemeToggle variant="row" />
      </div>
    </div>
  )
}
