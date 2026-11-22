"use client"
// <RideHud>: the subway ride's "Next stop" strip (Lane T3, docs/TRAVEL-HUD.md).
//
// Driven from outside: T4's master timeline calls the handle every frame (setRidePose /
// setRide / setReveal). Per frame the HUD only writes two CSS custom properties on its root
// (--ride, --reveal); React state changes ONLY when the shown stop changes (HudState.key), so
// the parent never re-renders per frame and there are no timers. A `ride` prop exists for
// low-frequency, declarative use (a slider, a static frame).
//
//   desktop  signage band: 1.5px white rule, route bullet(s), NEXT STOP + stop counter in mono,
//            the station name in bold sans, and a strip map of the trip with a position mark.
//   phone    one 44px line (S5's NEXT_STOP_PX): bullet(s), NEXT STOP, name, counter, and a 2px
//            progress hairline in the route colour along the top.
//   auto     both, switched by CSS at 768px (Tailwind md = TRANSITION.phoneBreakpointPx).
//
// The name swaps like a sign rolling over (Monolith's clipped line, ±105%): ~0.3 s, shortened
// to follow the ride when stops come faster. Reduced motion: instant swap, reveal by opacity.
// Accessibility: one visually hidden polite live region announces each new stop once; the
// visual strip is aria-hidden. Positioning is the parent's job (fixed, absolute, in flow).
import {
  useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type Ref,
} from "react"
import type { RidePose, TravelPath } from "@dhruv/city"
import { TRANSITION } from "@dhruv/city/constants"
import { RouteBullet } from "../signage"
import { hudStateAt, legRanges, routeSign, stopCounter, tripStops, type HudState, type RouteSign } from "./state"

/** Interface labels (spec wording, docs/RIDE-RUN.md); override for other languages. */
export interface RideHudLabels {
  nextStop: string
  /** Shown once ride reaches 1 (the train is at the final stop). */
  thisStop: string
  transfer: string
  /** Live-region prefix before the route letter: "Transfer to the" + " 6". */
  transferTo: string
}
export const RIDE_HUD_LABELS: Readonly<RideHudLabels> = {
  nextStop: "Next stop",
  thisStop: "This stop",
  transfer: "Transfer",
  transferTo: "Transfer to the",
}

/** Timing of the name swap (measured references in docs/TRAVEL-HUD.md §1). */
export const RIDE_HUD_MOTION = {
  /** Full swap: Monolith 0.3/0.4 s, TitanGate 0.32 s, Bürocratik's event swap 0.25–0.45 s. */
  swapMs: 300,
  /** When stops come faster than swapMs, a swap takes this share of the time since the last one… */
  swapFollow: 0.8,
  /** …but never less than this. */
  swapMinMs: 90,
  /** Travel of each line through its mask, % of its own height (Monolith ContentMask). */
  travelPct: 105,
  /** TRANSITION.easeOut, the project's ease-out (close to Monolith's (.16,1,.3,1)). */
  ease: `cubic-bezier(${TRANSITION.easeOut.join(", ")})`,
} as const

export interface RideHudHandle {
  /** Per frame: ride 0..1 along the whole trip (legs concatenated by lengthM). */
  setRide(ride: number): void
  /** Per frame: 0 hidden … 1 shown (the strip rises out of its baseline; opacity under reduced motion). */
  setReveal(amount: number): void
  /** The pose T4 already passes to CityApi.setRidePose: reveal follows `descend`, progress follows `ride`. */
  setRidePose(pose: Readonly<RidePose>): void
}

export interface RideHudProps {
  /** The trip; null renders an empty, hidden strip (the live region stays mounted). */
  path: TravelPath | null
  /** Declarative progress for low-frequency updates (slider, static frame). Per frame, use the handle. */
  ride?: number
  /** Declarative reveal, 0..1 (default: shown). */
  reveal?: number
  variant?: "auto" | "desktop" | "phone"
  /** Defaults to the user's prefers-reduced-motion. */
  reducedMotion?: boolean
  labels?: Partial<RideHudLabels>
  className?: string
  ref?: Ref<RideHudHandle>
}

interface View { st: HudState | null; prevName: string | null; seq: number }

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
const pct = (v: number) => `${(clamp01(v) * 100).toFixed(3)}%`

const RM_QUERY = "(prefers-reduced-motion: reduce)"
function subscribeRm(cb: () => void) {
  const mq = window.matchMedia(RM_QUERY)
  mq.addEventListener("change", cb)
  return () => mq.removeEventListener("change", cb)
}
function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeRm, () => window.matchMedia(RM_QUERY).matches, () => false)
}

/** What the live region says for a state: the stop, plus the transfer. Unchanged on arrival. */
function announcement(st: HudState, L: RideHudLabels): string {
  const to = st.transfer && st.toLeg ? `. ${L.transferTo} ${routeSign(st.toLeg).letter}` : ""
  return `${L.nextStop}: ${st.nextStop}${to}`
}

export function RideHud({
  path, ride, reveal, variant = "auto", reducedMotion, labels, className, ref,
}: RideHudProps) {
  const systemRm = usePrefersReducedMotion()
  const rm = reducedMotion ?? systemRm
  const L = useMemo(() => ({ ...RIDE_HUD_LABELS, ...labels }), [labels])

  const rootRef = useRef<HTMLDivElement>(null)
  const liveRef = useRef<HTMLParagraphElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const pathRef = useRef(path)
  const rideRef = useRef(clamp01(ride ?? 0))
  const keyRef = useRef("")
  const rmRef = useRef(rm)
  useLayoutEffect(() => { rmRef.current = rm }, [rm])

  const [view, setView] = useState<View>(() => ({ st: path ? hudStateAt(path, rideRef.current) : null, prevName: null, seq: 0 }))

  // ── per-frame entry points (no React state unless the stop changes) ──
  const apply = useCallback((r: number) => {
    const v = clamp01(r)
    rideRef.current = v
    rootRef.current?.style.setProperty("--ride", String(v))
    const p = pathRef.current
    if (!p) return
    const st = hudStateAt(p, v)
    if (!st || st.key === keyRef.current) return
    keyRef.current = st.key
    setView((prev) => ({
      st,
      prevName: prev.st && prev.st.nextStop !== st.nextStop ? prev.st.nextStop : null,
      seq: prev.seq + 1,
    }))
  }, [])

  const revealRef = useRef(1)
  const applyReveal = useCallback((a: number) => {
    const v = clamp01(a)
    revealRef.current = v
    rootRef.current?.style.setProperty("--reveal", String(v))
    // Hide the strip itself, never the root: the live region must stay in the accessibility tree.
    if (panelRef.current) panelRef.current.style.visibility = v <= 0 ? "hidden" : ""
  }, [])

  useImperativeHandle(ref, () => ({
    setRide: apply,
    setReveal: applyReveal,
    setRidePose: (pose) => { applyReveal(pose.descend); apply(pose.ride) },
  }), [apply, applyReveal])

  // A new trip: reset without a swap (the first stop just appears).
  useLayoutEffect(() => {
    pathRef.current = path
    const st = path ? hudStateAt(path, rideRef.current) : null
    keyRef.current = st?.key ?? ""
    setView((prev) => (prev.st?.leg === st?.leg && prev.st?.key === st?.key ? prev : { st, prevName: null, seq: prev.seq + 1 }))
    rootRef.current?.style.setProperty("--ride", String(rideRef.current))
  }, [path])

  useLayoutEffect(() => { if (ride !== undefined) apply(ride) }, [ride, apply])
  // Re-applied when the strip mounts (a new trip may arrive while the HUD is hidden).
  const hasStop = view.st !== null
  useLayoutEffect(() => { applyReveal(reveal ?? revealRef.current) }, [reveal, applyReveal, hasStop])

  // ── the name swap (Web Animations; runs only when the stop changed) ──
  const anims = useRef<Animation[]>([])
  const lastSwapAt = useRef(Number.NEGATIVE_INFINITY)
  useLayoutEffect(() => {
    const root = rootRef.current
    for (const a of anims.current) a.cancel()
    anims.current = []
    if (!root) return
    const prevEls = root.querySelectorAll<HTMLElement>("[data-hud-prev]")
    const curEls = root.querySelectorAll<HTMLElement>("[data-hud-cur]")
    const now = performance.now()
    const since = now - lastSwapAt.current
    lastSwapAt.current = now
    if (!view.prevName || rmRef.current || typeof root.animate !== "function") {
      prevEls.forEach((el) => { el.style.visibility = "" })
      return
    }
    const M = RIDE_HUD_MOTION
    const duration = Math.round(Math.min(M.swapMs, Math.max(M.swapMinMs, since * M.swapFollow)))
    const opts: KeyframeAnimationOptions = { duration, easing: M.ease }
    curEls.forEach((el) => {
      anims.current.push(el.animate([{ transform: `translateY(${M.travelPct}%)` }, { transform: "translateY(0)" }], opts))
    })
    prevEls.forEach((el) => {
      el.style.visibility = "visible"
      const a = el.animate([{ transform: "translateY(0)" }, { transform: `translateY(-${M.travelPct}%)` }], opts)
      a.onfinish = () => { el.style.visibility = "" }
      anims.current.push(a)
    })
  }, [view.seq])
  useEffect(() => () => { for (const a of anims.current) a.cancel() }, [])

  // ── live region: once per new stop (not on arrival, not per frame) ──
  const live = view.st ? announcement(view.st, L) : ""
  useEffect(() => {
    const el = liveRef.current
    if (el && el.textContent !== live) el.textContent = live
  }, [live])

  const st = view.st
  const trip = useMemo(() => (path ? { stops: tripStops(path), ranges: legRanges(path) } : null), [path])
  const showDesktop = variant === "desktop" ? "block" : variant === "phone" ? "hidden" : "hidden md:block"
  const showPhone = variant === "phone" ? "block" : variant === "desktop" ? "hidden" : "block md:hidden"

  return (
    <div
      ref={rootRef}
      data-ride-hud=""
      data-ride-stop={st?.key ?? ""}
      className={className ? `relative overflow-hidden ${className}` : "relative overflow-hidden"}
    >
      <p ref={liveRef} role="status" aria-live="polite" aria-atomic="true" className="sr-only" />
      {st && trip && (
        <div
          ref={panelRef}
          aria-hidden="true"
          style={rm
            ? { opacity: "var(--reveal, 1)" }
            : { transform: "translateY(calc((1 - var(--reveal, 1)) * 100%))" }}
        >
          <div className={showDesktop}>
            <DesktopStrip st={st} prevName={view.prevName} trip={trip} path={path!} L={L} />
          </div>
          <div className={showPhone}>
            <PhoneStrip st={st} prevName={view.prevName} L={L} />
          </div>
        </div>
      )}
    </div>
  )
}

// ── pieces ──────────────────────────────────────────────────────────────────

function Bullet({ sign, size }: { sign: RouteSign; size: number }) {
  const ink = sign.ink === "#0B0B0B" ? "text-[#0B0B0B]" : "text-[#FFFFFF]"
  const small = sign.letter.length > 1 ? " [font-size:calc(var(--bullet-size,28px)*0.36)]" : ""
  return <RouteBullet letter={sign.letter} color={sign.color} size={size} className={ink + small} />
}

/** The current route's bullet; during a transfer, an arrow and the next route's bullet too. */
function Bullets({ st, size }: { st: HudState; size: number }) {
  const to = st.toLeg ? routeSign(st.toLeg) : null
  return (
    <span className="flex flex-none items-center gap-1.5">
      <Bullet sign={routeSign(st.leg)} size={size} />
      {to && (
        <>
          <span className="font-mono text-[12px] leading-none text-[var(--sg-ink-2)]">→</span>
          <Bullet sign={to} size={size} />
        </>
      )}
    </span>
  )
}

/** The station name in a clipping mask; the previous name sits on top to roll out. */
function Ticker({ name, prevName, className }: { name: string; prevName: string | null; className: string }) {
  return (
    <span className={`relative block min-w-0 overflow-hidden ${className}`}>
      <span data-hud-cur="" className="block truncate">{name}</span>
      {prevName !== null && (
        <span data-hud-prev="" className="invisible absolute inset-0 block truncate">{prevName}</span>
      )}
    </span>
  )
}

const LABEL = "font-mono text-[11px] uppercase leading-none tracking-[0.08em] text-[var(--sg-ink-2)]"

function DesktopStrip({ st, prevName, trip, path, L }: {
  st: HudState; prevName: string | null; path: TravelPath
  trip: { stops: ReturnType<typeof tripStops>; ranges: ReturnType<typeof legRanges> }; L: RideHudLabels
}) {
  return (
    <div className="bg-[var(--sg-bg)] pt-[10px] text-[var(--sg-ink)]">
      <div className="border-t-[1.5px] border-[var(--sg-rule)] px-4 pb-3.5 pt-3">
        <div className="flex items-center gap-3.5">
          <Bullets st={st} size={34} />
          <div className="min-w-0 flex-1">
            <div className={`flex items-baseline gap-2 ${LABEL}`}>
              <span>{st.arrived ? L.thisStop : L.nextStop}</span>
              {st.transfer && <span className="text-[var(--sg-ink)]">· {L.transfer}</span>}
              <span className="ml-auto tabular-nums">{stopCounter(st)}</span>
            </div>
            <Ticker name={st.nextStop} prevName={prevName} className="mt-1.5 text-[22px] font-bold leading-[1.2] tracking-[-0.01em]" />
          </div>
        </div>
        <StripMap path={path} trip={trip} />
      </div>
    </div>
  )
}

/** The trip on one line: route-coloured legs, white station dots, a dim veil over what's passed, a white mark. */
function StripMap({ path, trip }: {
  path: TravelPath; trip: { stops: ReturnType<typeof tripStops>; ranges: ReturnType<typeof legRanges> }
}) {
  return (
    <div className="mt-3.5 px-[5px]">
      <div className="relative h-[13px]">
        {trip.ranges.map((r, i) => (
          <span
            key={`l${i}`}
            className="absolute top-[5px] h-[3px]"
            style={{ left: pct(r.ride0), width: pct(r.ride1 - r.ride0), background: path.legs[i]!.color }}
          />
        ))}
        {trip.stops.map((s, i) => (
          <span
            key={`s${i}`}
            className={`absolute -translate-x-1/2 rounded-full border-[1.5px] border-[var(--sg-bg)] bg-[var(--sg-ink)] ${
              s.transfer ? "top-[1px] h-[11px] w-[11px]" : "top-[2.5px] h-2 w-2"}`}
            style={{ left: pct(s.ride) }}
          />
        ))}
        <span className="absolute inset-y-0 -left-[5px] w-[calc(100%+5px)] origin-left bg-[rgba(5,6,7,0.62)]"
          style={{ transform: "scaleX(var(--ride, 0))" }} />
        <span className="absolute inset-y-0 left-0 w-full" style={{ transform: "translateX(calc(var(--ride, 0) * 100%))" }}>
          <span className="absolute -left-px -top-[2px] h-[17px] w-[2px] bg-[var(--sg-ink)]" />
        </span>
      </div>
    </div>
  )
}

function PhoneStrip({ st, prevName, L }: { st: HudState; prevName: string | null; L: RideHudLabels }) {
  return (
    <div className="relative flex h-11 items-center gap-2.5 border-t border-[var(--sg-chip-line)] bg-[var(--sg-bg)] px-4 text-[var(--sg-ink)]">
      <span className="absolute inset-x-0 top-0 h-[2px] origin-left"
        style={{ background: st.leg.color, transform: "scaleX(var(--ride, 0))" }} />
      <Bullets st={st} size={22} />
      <span className={`flex-none ${LABEL}`}>{st.arrived ? L.thisStop : L.nextStop}</span>
      <Ticker name={st.nextStop} prevName={prevName} className="flex-1 text-[15px] font-bold leading-[1.25]" />
      {/* During a transfer the second bullet takes the counter's room, so the station name fits at 390px. */}
      {!st.transfer && <span className={`flex-none tabular-nums ${LABEL}`}>{stopCounter(st)}</span>}
    </div>
  )
}
