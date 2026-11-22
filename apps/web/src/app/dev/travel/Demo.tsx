"use client"
// /dev/travel demo (Lane T3). The real <RideHud> over the GTFS fixture trips in ./fixtures.ts,
// a flat diagram of the trip (route-coloured legs, stations, the train), and a stand-in for
// T4's master timeline: DESCEND → one eased move per leg → a 150 ms hold at each transfer,
// with RIDE's durations. Like the real timeline, the loop writes through refs only: per frame it
// calls hud.setRidePose() and moves the train mark; React state changes on user input only.
//
// Query parameters (for the screenshot harness): trip=<fixture id>, ride=0..1, play=1 (autoplay),
// speed=<×>, rm=1 (force reduced motion), variant=auto|desktop|phone, specimen=1 (a grid of states).
//
// TODO(I): import from "@dhruv/ui/travel" once the subpath export lands (handoff t3-to-i #1);
// until then the package source is imported by path.
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react"
import type { RidePose, TravelPath } from "@dhruv/city"
import { RIDE, TRANSITION } from "@dhruv/city/constants"
import {
  RideHud, hudStateAt, legRanges, locateRide, tripLengthM, type RideHudHandle,
} from "../../../../../../packages/ui/src/travel"
import { FIXTURES, type TravelFixture } from "./fixtures"

type Variant = "auto" | "desktop" | "phone"
const MONO = "font-mono text-[11px] uppercase leading-none tracking-[0.08em]"

// ── a tiny cubic-bezier solver for TRANSITION.easeInOut (dev only) ──
function bezier([x1, y1, x2, y2]: readonly [number, number, number, number] | readonly number[]) {
  const cx = 3 * x1!, bx = 3 * (x2! - x1!) - cx, ax = 1 - cx - bx
  const cy = 3 * y1!, by = 3 * (y2! - y1!) - cy, ay = 1 - cy - by
  const X = (t: number) => ((ax * t + bx) * t + cx) * t
  const Y = (t: number) => ((ay * t + by) * t + cy) * t
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let lo = 0, hi = 1, t = x
    for (let i = 0; i < 30; i++) { const v = X(t); if (Math.abs(v - x) < 1e-6) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2 }
    return Y(t)
  }
}
const easeInOut = bezier(TRANSITION.easeInOut)

// ── the stand-in master timeline ──
interface Seg { dur: number; pose: (u: number) => RidePose }
const LENGTHS = FIXTURES.map((f) => tripLengthM(f.path))
const MIN_L = Math.min(...LENGTHS), MAX_L = Math.max(...LENGTHS)

/** RIDE: ride time linear in length between the shortest and longest trip (here: of the fixtures),
 *  × mobileScale on phones, one eased move per leg, transferPause at each transfer. */
function buildTimeline(path: TravelPath, phone: boolean): { segs: Seg[]; total: number } {
  const f = MAX_L > MIN_L ? (tripLengthM(path) - MIN_L) / (MAX_L - MIN_L) : 1
  const rideS = (RIDE.rideMin + (RIDE.rideMax - RIDE.rideMin) * f) * (phone ? RIDE.mobileScale : 1)
  const segs: Seg[] = [{ dur: RIDE.descend, pose: (u) => ({ descend: easeInOut(u), ride: 0 }) }]
  const ranges = legRanges(path)
  ranges.forEach((r, i) => {
    segs.push({ dur: rideS * (r.ride1 - r.ride0), pose: (u) => ({ descend: 1, ride: r.ride0 + (r.ride1 - r.ride0) * easeInOut(u) }) })
    if (i < ranges.length - 1) segs.push({ dur: RIDE.transferPause, pose: () => ({ descend: 1, ride: r.ride1 }) })
  })
  segs.push({ dur: 0.6, pose: () => ({ descend: 1, ride: 1 }) }) // arrival hold (the dive would start here)
  return { segs, total: segs.reduce((s, x) => s + x.dur, 0) }
}
function poseAt(tl: { segs: Seg[] }, t: number): RidePose {
  let acc = 0
  for (const s of tl.segs) {
    if (t <= acc + s.dur) return s.pose(s.dur > 0 ? (t - acc) / s.dur : 1)
    acc += s.dur
  }
  return { descend: 1, ride: 1 }
}

// ── the trip diagram: scene [x, z] → % of a box with the trip's aspect ratio ──
interface Diagram {
  aspect: number
  viewBox: string
  legs: { color: string; d: string }[]
  stops: { name: string; x: number; y: number; transfer: boolean }[]
  at: (ride: number) => { x: number; y: number }
}
function cumulative(pts: [number, number][]): number[] {
  const out = [0]
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]))
  return out
}
function pointAlong(pts: [number, number][], cum: number[], frac: number): [number, number] {
  const target = Math.min(1, Math.max(0, frac)) * cum[cum.length - 1]!
  for (let i = 1; i < pts.length; i++) {
    if (cum[i]! >= target) {
      const seg = cum[i]! - cum[i - 1]!, t = seg > 0 ? (target - cum[i - 1]!) / seg : 0
      return [pts[i - 1]![0] + (pts[i]![0] - pts[i - 1]![0]) * t, pts[i - 1]![1] + (pts[i]![1] - pts[i - 1]![1]) * t]
    }
  }
  return pts[pts.length - 1]!
}
function buildDiagram(path: TravelPath): Diagram {
  const all = path.legs.flatMap((l) => l.points)
  const pad = 260 // metres around the trip
  const minX = Math.min(...all.map((p) => p[0])) - pad, maxX = Math.max(...all.map((p) => p[0])) + pad
  const minZ = Math.min(...all.map((p) => p[1])) - pad, maxZ = Math.max(...all.map((p) => p[1])) + pad
  const W = maxX - minX, H = maxZ - minZ
  const u = (p: [number, number]) => ({ x: ((p[0] - minX) / W) * 100, y: ((p[1] - minZ) / H) * 100 })
  const cums = path.legs.map((l) => cumulative(l.points))
  return {
    aspect: W / H,
    viewBox: `0 0 ${W.toFixed(1)} ${H.toFixed(1)}`, // metres from (minX, minZ)
    legs: path.legs.map((l) => ({ color: l.color, d: l.points.map((p, i) => `${i ? "L" : "M"}${(p[0] - minX).toFixed(1)} ${(p[1] - minZ).toFixed(1)}`).join("") })),
    stops: path.legs.flatMap((l, i) => l.stationNames.map((name, k) => ({ name, k, i }))
      .filter((s) => !(s.i > 0 && s.k === 0))
      .map((s) => ({ name: s.name, transfer: s.k === l.stationNames.length - 1 && i < path.legs.length - 1,
        ...u(pointAlong(l.points, cums[i]!, l.lengthM > 0 ? (l.stationM[s.k] ?? 0) / l.lengthM : 0)) }))),
    at: (ride) => {
      const pos = locateRide(path, ride)
      if (!pos) return { x: 0, y: 0 }
      const l = path.legs[pos.legIndex]!
      return u(pointAlong(l.points, cums[pos.legIndex]!, l.lengthM > 0 ? pos.m / l.lengthM : 0))
    },
  }
}

function TripDiagram({ dg, markRef }: { dg: Diagram; markRef: RefObject<HTMLSpanElement | null> }) {
  return (
    <div className="relative h-full max-w-full" style={{ aspectRatio: `${dg.aspect}` }} aria-hidden="true">
      <svg className="absolute inset-0 h-full w-full" viewBox={dg.viewBox} preserveAspectRatio="none">
        {dg.legs.map((l, i) => (
          <path key={i} d={l.d} fill="none" stroke={l.color} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {dg.stops.map((s, i) => (
        <span key={i} className="absolute flex -translate-x-[5px] -translate-y-1/2 items-center gap-2" style={{ left: `${s.x}%`, top: `${s.y}%` }}>
          <span className={`block rounded-full border-[1.5px] border-[#050607] bg-[#EDEDED] ${s.transfer ? "size-3" : "size-2.5"}`} />
          <span className="whitespace-nowrap font-mono text-[11px] leading-none text-[var(--sg-ink-2)]">{s.name}</span>
        </span>
      ))}
      <span ref={markRef} className="absolute left-0 top-0 block size-0">
        <span className="absolute -left-[6px] -top-[6px] block size-3 border-2 border-[#EDEDED] bg-[#050607]" />
      </span>
    </div>
  )
}

function readParams() {
  const q = new URLSearchParams(window.location.search)
  // The last value wins: the harness appends --variants after --params, which may repeat a key.
  const get = (k: string) => q.getAll(k).at(-1) ?? null
  const num = (k: string) => { const v = get(k); return v !== null && Number.isFinite(Number(v)) ? Number(v) : null }
  const v = get("variant")
  return {
    trip: get("trip"),
    ride: num("ride"),
    play: get("play") === "1",
    speed: num("speed"),
    rm: get("rm") === "1",
    variant: (v === "desktop" || v === "phone" || v === "auto" ? v : null) as Variant | null,
    specimen: get("specimen") === "1",
  }
}

export function TravelDemo() {
  const [fixture, setFixture] = useState<TravelFixture>(FIXTURES[1] ?? FIXTURES[0]!)
  const [variant, setVariant] = useState<Variant>("auto")
  const [forceRm, setForceRm] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [specimen, setSpecimen] = useState(false)
  const [initialRide, setInitialRide] = useState(0)

  const hudRef = useRef<RideHudHandle>(null)
  const markRef = useRef<HTMLSpanElement>(null)
  const sliderRef = useRef<HTMLInputElement>(null)
  const readoutRef = useRef<HTMLSpanElement>(null)
  const rideRef = useRef(0)
  const path = fixture.path
  const dg = useMemo(() => buildDiagram(path), [path])
  const dgRef = useRef<Diagram | null>(null)

  /** Everything a frame touches, through refs (no React state). */
  const show = useCallback((pose: RidePose) => {
    rideRef.current = pose.ride
    hudRef.current?.setRidePose(pose)
    const dg = dgRef.current, mark = markRef.current
    if (dg && mark) {
      const p = dg.at(pose.ride)
      mark.style.left = `${p.x}%`
      mark.style.top = `${p.y}%`
    }
    if (sliderRef.current) sliderRef.current.value = String(pose.ride)
    if (readoutRef.current) readoutRef.current.textContent = pose.ride.toFixed(3)
  }, [])

  // Query parameters, once.
  useEffect(() => {
    const p = readParams()
    const f = FIXTURES.find((x) => x.id === p.trip)
    if (f) setFixture(f)
    if (p.variant) setVariant(p.variant)
    if (p.rm) setForceRm(true)
    if (p.speed) setSpeed(p.speed)
    if (p.specimen) setSpecimen(true)
    if (p.ride !== null) setInitialRide(Math.min(1, Math.max(0, p.ride)))
    if (p.play) setPlaying(true)
  }, [])

  // New trip or a ride from the URL: draw that static frame.
  useEffect(() => { dgRef.current = dg; show({ descend: 1, ride: initialRide }) }, [dg, initialRide, show])

  // The stand-in master timeline.
  useEffect(() => {
    if (!playing) return
    const phone = window.innerWidth < TRANSITION.phoneBreakpointPx
    const tl = buildTimeline(path, phone)
    let t = 0
    let last = performance.now()
    let raf = requestAnimationFrame(function frame(now) {
      t += ((now - last) / 1000) * speed
      last = now
      show(poseAt(tl, t))
      if (t >= tl.total) { setPlaying(false); return }
      raf = requestAnimationFrame(frame)
    })
    return () => cancelAnimationFrame(raf)
  }, [playing, path, speed, show])

  const rm = forceRm ? true : undefined

  if (specimen) return <Specimen rm={rm} variant={variant} />

  return (
    <main className="relative min-h-dvh overflow-hidden bg-[var(--sg-bg)] text-[var(--sg-ink)]">
      {/* Controls */}
      <section className="relative z-10 flex flex-col gap-3 p-4 md:absolute md:left-20 md:top-10 md:w-[360px] md:p-0">
        <h1 className={`${MONO} m-0 text-[var(--sg-ink-2)]`}>Ride HUD · dev · GTFS fixtures</h1>
        <div className="flex flex-wrap gap-1.5">
          {FIXTURES.map((f) => (
            <button key={f.id} type="button" aria-pressed={f.id === fixture.id}
              onClick={() => { setPlaying(false); setInitialRide(0); setFixture(f) }}
              className="sg-chip aria-pressed:border-[var(--sg-ink)]">
              {f.title}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <button type="button" className="sg-chip min-w-20" onClick={() => {
            if (!playing) show({ descend: 0, ride: 0 }) // every play is the whole trip: descend → ride → arrive
            setPlaying((p) => !p)
          }}>{playing ? "Stop" : "Play"}</button>
          <input ref={sliderRef} type="range" min={0} max={1} step={0.001} defaultValue={0} aria-label="Ride progress"
            className="min-w-0 flex-1 accent-[#EDEDED]"
            onInput={(e) => { setPlaying(false); show({ descend: 1, ride: Number(e.currentTarget.value) }) }} />
          <span ref={readoutRef} className={`${MONO} w-10 text-right tabular-nums text-[var(--sg-ink-2)]`}>0.000</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(["auto", "desktop", "phone"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={variant === v} onClick={() => setVariant(v)} className="sg-chip aria-pressed:border-[var(--sg-ink)]">{v}</button>
          ))}
          <button type="button" aria-pressed={forceRm} onClick={() => setForceRm((x) => !x)} className="sg-chip aria-pressed:border-[var(--sg-ink)]">reduced motion</button>
          <button type="button" aria-pressed={speed !== 1} onClick={() => setSpeed((s) => (s === 1 ? 0.25 : 1))} className="sg-chip aria-pressed:border-[var(--sg-ink)]">{speed === 1 ? "1×" : `${speed}×`}</button>
        </div>
        <p className={`${MONO} m-0 normal-case tracking-normal text-[var(--sg-ink-2)]`}>
          {fixture.source.map((s, i) => `${path.legs[i]?.routeId}: shape ${s.shapeId}, ${s.trips} weekday trips`).join(" · ")}
        </p>
      </section>

      {/* The trip */}
      <div className="absolute inset-x-0 bottom-[150px] top-[340px] flex justify-center md:bottom-[190px] md:left-[480px] md:top-10 md:justify-start">
        <TripDiagram key={fixture.id} dg={dg} markRef={markRef} />
      </div>

      {/* Where the HUD would sit: desktop bottom-left at the 80px inset; phone above S5's 72px sheet. */}
      <div className={variant === "phone" ? "fixed inset-x-0 bottom-[72px]" : variant === "desktop" ? "fixed bottom-10 left-20 w-[440px]" : "fixed inset-x-0 bottom-[72px] md:inset-x-auto md:bottom-10 md:left-20 md:w-[440px]"}>
        <RideHud ref={hudRef} path={path} variant={variant} reducedMotion={rm} />
      </div>
      <div className={`fixed inset-x-0 bottom-0 flex h-[72px] items-center justify-center border-t-[1.5px] border-[var(--sg-rule)] bg-[var(--sg-bg)] ${variant === "desktop" ? "hidden" : variant === "phone" ? "" : "md:hidden"}`}>
        <span className={`${MONO} text-[var(--sg-ink-2)]`}>S5 station sheet (72px)</span>
      </div>
    </main>
  )
}

// ── specimen: every state at once (static rides), for the screenshot grid ──
const SPECIMENS: { trip: string; ride: number; note: string }[] = [
  { trip: "about-experience", ride: 0, note: "boarding" },
  { trip: "about-experience", ride: 0.42, note: "mid-ride" },
  { trip: "interests-life", ride: 0.43, note: "transfer 1 → S" },
  { trip: "interests-life", ride: legEnd("interests-life", 0), note: "transfer pause (leg boundary)" },
  { trip: "interests-life", ride: 0.53, note: "shuttle, transfer S → 6" },
  { trip: "interests-life", ride: 0.8, note: "on the 6" },
  { trip: "interests-life", ride: 1, note: "arrived" },
  { trip: "interests-say-hi", ride: 0.62, note: "long leg" },
]
function legEnd(trip: string, leg: number): number {
  const f = FIXTURES.find((x) => x.id === trip)
  return f ? legRanges(f.path)[leg]?.ride1 ?? 0 : 0
}

function Specimen({ rm, variant }: { rm: boolean | undefined; variant: Variant }) {
  return (
    <main className="min-h-dvh bg-[#101216] px-4 py-6 text-[var(--sg-ink)] md:px-20 md:py-10">
      <h1 className={`${MONO} m-0 mb-5 text-[var(--sg-ink-2)]`}>Ride HUD · specimen · GTFS fixtures</h1>
      <ul className="m-0 grid list-none grid-cols-1 gap-x-10 gap-y-4 p-0 md:grid-cols-2">
        {SPECIMENS.map((s, i) => {
          const f = FIXTURES.find((x) => x.id === s.trip)!
          const st = hudStateAt(f.path, s.ride)
          return (
            <li key={i} className="flex flex-col gap-2">
              <span className={`${MONO} normal-case tracking-normal text-[var(--sg-ink-2)]`}>
                {f.title} · ride {s.ride.toFixed(3)} · {s.note}{st ? ` · key ${st.key}` : ""}
              </span>
              <div className="w-full md:w-[440px]">
                <RideHud path={f.path} ride={s.ride} variant={variant} reducedMotion={rm} />
              </div>
            </li>
          )
        })}
      </ul>
    </main>
  )
}
