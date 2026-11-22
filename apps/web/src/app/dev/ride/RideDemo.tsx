"use client"
// /dev/ride demo (lane T2). The real persistent map (CityStage → useCityApi), the real trips
// (travel.json via CityApi.getTravelPath), one gsap timeline built from rideSchedule(): DESCEND
// (RIDE.descend, TRANSITION.easeInOut) then RIDE (schedule.ride, ease "none": the speed profile is in
// the mapping). The timeline calls setRidePose on every update, so the slider scrubs the camera.
// window.__rideDemo drives it from Playwright (docs/screens/t2/strips.mjs).
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { gsap } from "gsap"
import type { SectionId, TravelPath, TravelTarget } from "@dhruv/city"
import { TRANSITION } from "@dhruv/city/constants"
import { useCityApi } from "@/components/hero/CityStage"
import { projects } from "@/content/projects"
// The pure ride module isn't exported from @dhruv/city yet (docs/handoffs/t2-to-i.md #1).
import { loadTravel, nextStop, rideCursor, rideSchedule, type RideSchedule, type TravelIndex } from "../../../../../../packages/city/src/travel"

interface Trip { id: string; label: string; from: SectionId; to: TravelTarget }
const TRIPS: Trip[] = [
  { id: "about>experience", label: "About → Experience", from: "about", to: "experience" },
  { id: "interests>life", label: "Interests → Life (cross-town transfers)", from: "interests", to: "life" },
  { id: "experience>say-hi", label: "Experience → Say hi (U-turn at Chambers)", from: "experience", to: "say-hi" },
  ...(projects[0] ? [{ id: `about>project:${projects[0].slug}`, label: `About → project: ${projects[0].name}`, from: "about" as const, to: `project:${projects[0].slug}` as const }] : []),
]

// TRANSITION.easeInOut as a function (gsap core has no cubic-bezier ease).
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const bx = (t: number) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t
  const by = (t: number) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let lo = 0, hi = 1
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (bx(m) < x) lo = m; else hi = m }
    return by((lo + hi) / 2)
  }
}
const [e1, e2, e3, e4] = TRANSITION.easeInOut
const EASE_IN_OUT = cubicBezier(e1, e2, e3, e4)

interface RideDemoApi {
  ready(): boolean
  trips(): string[]
  select(id: string): { duration: number; schedule: RideSchedule; legs: string[] } | null
  seek(seconds: number): void
  duration(): number
}
declare global {
  interface Window { __rideDemo?: RideDemoApi }
}

export function RideDemo() {
  const api = useCityApi()
  const [index, setIndex] = useState<TravelIndex | null>(null)
  const [tripId, setTripId] = useState(TRIPS[0]!.id)
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [info, setInfo] = useState("loading the map…")
  const tlRef = useRef<gsap.core.Timeline | null>(null)
  const pathRef = useRef<TravelPath | null>(null)
  const schedRef = useRef<RideSchedule | null>(null)
  const sliderRef = useRef<HTMLInputElement>(null)
  const readoutRef = useRef<HTMLPreElement>(null)
  const builtRef = useRef<string | null>(null)

  useEffect(() => { loadTravel().then(setIndex) }, [])

  // The map's travel data loads after its own data settles: wait until the api can answer.
  useEffect(() => {
    if (!api || ready) return
    const id = window.setInterval(() => {
      if (api.getTravelPath("about", "experience")) { setReady(true); window.clearInterval(id) }
    }, 200)
    return () => window.clearInterval(id)
  }, [api, ready])

  const readout = useCallback((pose: { descend: number; ride: number }, t: number) => {
    const path = pathRef.current, s = schedRef.current, el = readoutRef.current
    if (!path || !s || !el) return
    let where = "map"
    if (pose.descend > 0 && pose.ride <= 0) where = `descend ${(pose.descend * 100).toFixed(0)}%`
    if (pose.ride > 0) {
      const c = rideCursor(s, pose.ride, path)
      const leg = path.legs[c.leg]!
      where = c.kind === "transfer"
        ? `transfer ${leg.routeId} → ${path.legs[c.leg + 1]!.routeId}`
        : `leg ${c.leg + 1}/${path.legs.length} · ${leg.routeId} · ${Math.round(c.legM)} / ${Math.round(leg.lengthM)} m`
    }
    const next = pose.ride > 0 || pose.descend > 0 ? nextStop(s, path, pose.ride) : null
    el.textContent = `t ${t.toFixed(2)} / ${s.total.toFixed(2)} s   ${where}${next ? `   next stop: ${next.name}` : ""}`
    if (sliderRef.current && document.activeElement !== sliderRef.current) sliderRef.current.value = String(t / s.total)
  }, [])

  const build = useCallback((id: string) => {
    if (!api || !index) return null
    const trip = TRIPS.find(t => t.id === id) ?? TRIPS[0]!
    builtRef.current = trip.id
    tlRef.current?.kill()
    const path = api.getTravelPath(trip.from, trip.to)
    if (!path) { setInfo(`no path for ${trip.id}`); return null }
    const phone = window.innerWidth < TRANSITION.phoneBreakpointPx
    const s = rideSchedule(path, { phone, range: index.range })
    pathRef.current = path
    schedRef.current = s
    const pose = { descend: 0, ride: 0 }
    const apply = () => { api.setRidePose(path, pose); readout(pose, tl.time()) }
    const tl = gsap.timeline({ paused: true, onUpdate: apply, onComplete: () => setPlaying(false) })
    tl.to(pose, { descend: 1, duration: s.descend, ease: EASE_IN_OUT })
    tl.to(pose, { ride: 1, duration: s.ride, ease: "none" })
    tlRef.current = tl
    api.setRidePose(path, pose)
    readout(pose, 0)
    const legs = path.legs.map(l => `${l.routeId}: ${l.stationNames[0]} → ${l.stationNames.at(-1)} (${Math.round(l.lengthM)} m)`)
    setInfo([
      `${trip.label}  ·  ${Math.round(path.lengthM)} m  ·  ${s.transfers} transfer${s.transfers === 1 ? "" : "s"}${phone ? "  ·  phone ×0.7" : ""}`,
      `descend ${s.descend.toFixed(2)} s + ride ${s.ride.toFixed(2)} s (moving ${s.moving.toFixed(2)} s) = ${s.total.toFixed(2)} s`,
      ...legs,
    ].join("\n"))
    return { duration: s.total, schedule: s, legs }
  }, [api, index, readout])

  useEffect(() => { if (ready && index && builtRef.current !== tripId) build(tripId) }, [ready, index, tripId, build])
  // Leaving the route: back to the map view (pose 0/0).
  useEffect(() => () => {
    tlRef.current?.kill()
    if (api && pathRef.current) api.setRidePose(pathRef.current, { descend: 0, ride: 0 })
  }, [api])

  const demo = useMemo<RideDemoApi>(() => ({
    ready: () => ready && !!index && !!tlRef.current,
    trips: () => TRIPS.map(t => t.id),
    select: (id) => { setPlaying(false); setTripId(id); return build(id) },
    seek: (sec) => { const tl = tlRef.current; if (tl) { tl.pause(); tl.seek(sec, false); setPlaying(false) } },
    duration: () => tlRef.current?.duration() ?? 0,
  }), [ready, index, build])
  useEffect(() => { window.__rideDemo = demo; return () => { delete window.__rideDemo } }, [demo])

  const play = () => {
    const tl = tlRef.current
    if (!tl) return
    if (tl.isActive()) { tl.pause(); setPlaying(false); return }
    if (tl.progress() >= 1) tl.seek(0, false)
    tl.play(); setPlaying(true)
  }

  return (
    // Phones: at the top, under the back pill, so the lead light (62% down the frame) stays visible.
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 p-4 font-mono text-[11px] leading-[1.5] text-[#EDEDED] max-md:bottom-auto max-md:top-[88px] max-md:p-2 max-md:text-[10px]">
      <div className="pointer-events-auto ml-auto max-w-[560px] rounded border border-[#2A2E35] bg-[rgba(5,6,7,0.88)] p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <select
            aria-label="Trip"
            className="rounded border border-[#2A2E35] bg-[#0C0E10] px-2 py-1"
            value={tripId}
            onChange={(e) => { setPlaying(false); setTripId(e.target.value) }}
          >
            {TRIPS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <button type="button" className="rounded border border-[#2A2E35] px-2 py-1" onClick={play} disabled={!ready}>
            {playing ? "Pause" : "Play"}
          </button>
          <button type="button" className="rounded border border-[#2A2E35] px-2 py-1" disabled={!ready}
            onClick={() => { tlRef.current?.pause(); tlRef.current?.seek(0, false); setPlaying(false) }}>
            Map (0/0)
          </button>
        </div>
        <input
          ref={sliderRef}
          aria-label="Scrub the ride"
          type="range" min={0} max={1} step={0.001} defaultValue={0}
          className="mb-2 w-full accent-[#E8A33D]"
          disabled={!ready}
          onInput={(e) => {
            const tl = tlRef.current
            if (!tl) return
            tl.pause(); setPlaying(false)
            tl.progress(Number((e.target as HTMLInputElement).value), false)
          }}
        />
        <pre ref={readoutRef} className="m-0 whitespace-pre-wrap text-[#EDEDED]" aria-live="off" />
        <pre className="m-0 mt-1 whitespace-pre-wrap text-[#7C828C] max-md:hidden">{ready ? info : "loading the map…"}</pre>
      </div>
    </div>
  )
}
