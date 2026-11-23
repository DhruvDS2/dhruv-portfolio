"use client"
// /dev/dive demo (lane S1). Its own live <City> (the persistent CityStage shows no map on dev routes
// other than /dev/ride, and that file is lane T4's), S2's real StationLayer over it, and ONE paused
// gsap timeline, scrubbable:
//   ride   C4's tripSchedule() + setTripPose (SEPARATE and REJOIN eased TRANSITION.easeInOut, RIDE ease
//          "none"; the layer split replaced T2's descend), nested at S2's "ride" label;
//   dive   S2's DIVE: setDivePose(id, { dive, band: 0 }) with the eased number it writes to the clip;
//          the clip grows from getStationRect (the arrival platform on screen, CityDiveExtras);
//   fold   S2's FOLD: setDivePose(id, { dive: 1, band }); frameBand at its start, setRenderRegion
//          (the 38vh band, 30 fps) at its end.
// BACK builds S2's unfold → undive and resets the ride at its start (the camera is fully dived then,
// so nothing moves: the rule T4 follows). DEEP LINK = deepLinkDive(), no animation.
// window.__diveDemo drives it from Playwright (docs/screens/s1/strips.mjs).
import dynamic from "next/dynamic"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { gsap } from "gsap"
import type { CityApi, CityProps, DivePose, ProjectStation, ScreenRect, SectionDef, SectionId, TravelPath, TravelTarget } from "@dhruv/city"
import { TRANSITION, ZONES } from "@dhruv/city/constants"
import { deepLinkDive, hasDiveExtras, loadTravel, tripSchedule, type TripSchedule, type TravelIndex } from "@dhruv/city/travel"
import { RouteBullet } from "@dhruv/ui"
import {
  StationLayer, applyStationState, buildStationTimeline, easeInOut, type StationCamera, type StationLayerHandle,
} from "@dhruv/ui/transition"
import { projects } from "@/content/projects"

const City = dynamic<CityProps>(() => import("@dhruv/city").then(m => ({ default: m.City })), {
  ssr: false,
  loading: () => <div style={{ width: "100%", height: "100%", background: "#050607" }} />,
})

// Same inputs as the persistent map (CityHero / the root layout).
const DATA: CityProps["data"] = { city: "/data/city.bin", subway: "/data/subway.json", boroughs: "/data/boroughs.json", zones: "/data/zones.json" }
const SECTIONS: SectionDef[] = [...ZONES].sort((a, b) => a.navOrder - b.navOrder).map(z => ({
  id: z.id, label: z.label, place: z.subtitle, lat: z.anchorLatLon[0], lon: z.anchorLatLon[1], letter: z.letter, accent: z.accent,
}))
const YEAR_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const PROJECTS: ProjectStation[] = projects.map(p => ({
  slug: p.slug, name: p.name, tagline: p.tagline, date: p.date && YEAR_MONTH.test(p.date) ? p.date : undefined, featured: p.featured !== undefined,
}))

interface Trip { id: string; label: string; from: SectionId; to: TravelTarget }
const TRIPS: Trip[] = [
  { id: "about>experience", label: "About → Experience", from: "about", to: "experience" },
  { id: "interests>life", label: "Interests → Life", from: "interests", to: "life" },
  ...(PROJECTS[0] ? [{ id: `about>project:${PROJECTS[0].slug}`, label: `About → project: ${PROJECTS[0].name}`, from: "about" as const, to: `project:${PROJECTS[0].slug}` as const }] : []),
]
const sectionOf = (t: TravelTarget): SectionId => (t.startsWith("project:") ? "projects" : (t as SectionId))
const zoneOf = (id: SectionId) => ZONES.find(z => z.id === id) ?? ZONES[0]!
const ROWS = Array.from({ length: 8 }, (_, i) => i)

interface Built { duration: number; labels: Record<string, number>; ride: { separate: number; ride: number; rejoin: number; total: number } }
interface DiveDemoApi {
  ready(): boolean
  trips(): string[]
  /** Build the forward timeline (ride → dive → fold), paused at 0 (the map). */
  select(id: string): Built | null
  seek(t: number): void
  /** Build BACK (unfold → undive) from the folded state, paused at 0. */
  back(): { duration: number; labels: Record<string, number> } | null
  seekBack(t: number): void
  deepLink(): void
  reset(): void
  pose(): { dive: number; band: number; region: ScreenRect | null }
  /** Perf comparison at the folded pose: the band region (true) or the full canvas (false). */
  setRegion(on: boolean): void
}
declare global {
  interface Window { __diveDemo?: DiveDemoApi }
}

export function DiveDemo() {
  const [api, setApi] = useState<CityApi | null>(null)
  const [index, setIndex] = useState<TravelIndex | null>(null)
  const [ready, setReady] = useState(false)
  const [tripId, setTripId] = useState(TRIPS[0]!.id)
  const [section, setSection] = useState<SectionId>(sectionOf(TRIPS[0]!.to))
  const [playing, setPlaying] = useState(false)
  const [info, setInfo] = useState("loading the map…")

  const layerRef = useRef<StationLayerHandle>(null)
  const tlRef = useRef<gsap.core.Timeline | null>(null)
  const backRef = useRef<gsap.core.Timeline | null>(null)
  const pathRef = useRef<TravelPath | null>(null)
  const tripRef = useRef<Trip>(TRIPS[0]!)
  const poseRef = useRef<DivePose>({ dive: 0, band: 0 })
  const regionRef = useRef<ScreenRect | null>(null)
  const phaseRef = useRef("map")
  const readoutRef = useRef<HTMLPreElement>(null)
  const sliderRef = useRef<HTMLInputElement>(null)
  const builtRef = useRef<string | null>(null)

  const onCity = useCallback((a: CityApi | null) => setApi(a), [])
  useEffect(() => { loadTravel().then(setIndex) }, [])
  // The map's travel data loads after its own data settles: wait until the api can answer.
  useEffect(() => {
    if (!api || ready) return
    const id = window.setInterval(() => { if (api.getTravelPath("about", "experience")) { setReady(true); window.clearInterval(id) } }, 200)
    return () => window.clearInterval(id)
  }, [api, ready])

  // The camera the timeline drives = the CityApi, recording the pose for the readout.
  const camera = useMemo<StationCamera | null>(() => api && {
    getLabelRect: (id) => api.getLabelRect(id),
    frameBand: (id, r) => api.frameBand(id, r),
    setRenderRegion: (r) => { regionRef.current = r; api.setRenderRegion(r) },
    setDivePose: (id, p) => { poseRef.current = { dive: p.dive, band: p.band }; api.setDivePose(id, p) },
  }, [api])

  const readout = useCallback((tl: gsap.core.Timeline | null) => {
    const el = readoutRef.current
    if (!el) return
    const p = poseRef.current, r = regionRef.current
    const t = tl ? `t ${tl.time().toFixed(2)} / ${tl.duration().toFixed(2)} s` : "deep link"
    el.textContent = `${t}   ${phaseRef.current}   dive ${p.dive.toFixed(3)}  band ${p.band.toFixed(3)}   region ${r ? `${Math.round(r.width)}×${Math.round(r.height)} @30fps` : "full canvas"}`
    if (tl === tlRef.current && tl && sliderRef.current && document.activeElement !== sliderRef.current) sliderRef.current.value = String(tl.progress())
  }, [])

  const layer = useCallback(() => layerRef.current?.elements() ?? null, [])
  const rows = useCallback(() => layerRef.current?.rows() ?? [], [])
  const onPhase = useCallback((ph: string, edge: string) => { phaseRef.current = `${ph} ${edge}` }, [])

  const toMap = useCallback(() => {
    tlRef.current?.kill(); backRef.current?.kill()
    tlRef.current = backRef.current = null
    if (!api || !camera) return
    window.scrollTo({ top: 0, behavior: "instant" })
    if (pathRef.current) api.setTripPose(pathRef.current, { separate: 0, ride: 0, rejoin: 0 })
    camera.setDivePose(sectionOf(tripRef.current.to), { dive: 0, band: 0 })
    camera.setRenderRegion(null)
    const els = layer()
    if (els) applyStationState(els, "map", { rows: rows() })
    phaseRef.current = "map"
  }, [api, camera, layer, rows])

  const build = useCallback((id: string): Built | null => {
    if (!api || !index || !camera) return null
    const trip = TRIPS.find(t => t.id === id) ?? TRIPS[0]!
    tripRef.current = trip
    builtRef.current = trip.id
    toMap()
    const path = api.getTravelPath(trip.from, trip.to)
    if (!path) { setInfo(`no path for ${trip.id}`); return null }
    pathRef.current = path
    const to = sectionOf(trip.to)
    setSection(to)
    if (hasDiveExtras(api)) api.setDiveStation(trip.to.startsWith("project:") ? trip.to : null)

    const phone = window.innerWidth < TRANSITION.phoneBreakpointPx
    const s: TripSchedule = tripSchedule(path, { phone, range: index.range })
    const pose = { separate: 0, ride: 0, rejoin: 0 }
    const set = () => api.setTripPose(path, pose)
    const ride = gsap.timeline()
    ride.to(pose, { separate: 1, duration: s.separate, ease: easeInOut, onUpdate: set })
    ride.to(pose, { ride: 1, duration: s.ride, ease: "none", onUpdate: set })
    ride.to(pose, { rejoin: 1, duration: s.rejoin, ease: easeInOut, onUpdate: set })
    const tl = buildStationTimeline({
      gsap, phase: ["ride", "dive", "fold"], id: to, fromId: trip.from, label: zoneOf(to).label, camera,
      // After a trip: grow the clip from the arrival station (the close view's centre).
      fromRect: () => (hasDiveExtras(api) ? api.getStationRect(to) : null),
      layer, rows, ride, paused: true, onPhase,
    })
    tl.eventCallback("onUpdate", () => readout(tl))
    tl.eventCallback("onComplete", () => setPlaying(false))
    tlRef.current = tl
    readout(tl)
    setInfo([
      `${trip.label} · ${Math.round(path.lengthM)} m · ${path.legs.map(l => l.routeId).join(" > ")}${phone ? " · phone" : ""}`,
      `ride ${s.total.toFixed(2)} s + dive ${TRANSITION.dive} s + fold ${TRANSITION.fold} s (+ row tail) = ${tl.duration().toFixed(2)} s`,
    ].join("\n"))
    return { duration: tl.duration(), labels: { ...tl.labels }, ride: { separate: s.separate, ride: s.ride, rejoin: s.rejoin, total: s.total } }
  }, [api, index, camera, toMap, layer, rows, onPhase, readout])

  const buildBack = useCallback(() => {
    if (!api || !camera) return null
    tlRef.current?.pause()
    backRef.current?.kill()
    const to = sectionOf(tripRef.current.to), path = pathRef.current
    const tl = buildStationTimeline({ gsap, phase: ["unfold", "undive"], id: to, camera, layer, rows, paused: true, onPhase })
    // Fully dived at unfold's start: reset the ride now (invisible), so UNDIVE returns to the map.
    tl.call(() => { if (path) api.setTripPose(path, { separate: 0, ride: 0, rejoin: 0 }) }, [], 0)
    tl.eventCallback("onUpdate", () => readout(tl))
    tl.eventCallback("onComplete", () => { setPlaying(false); tlRef.current?.kill(); tlRef.current = null; phaseRef.current = "map" })
    backRef.current = tl
    return tl
  }, [api, camera, layer, rows, onPhase, readout])

  const deepLink = useCallback(() => {
    if (!api || !camera) return
    toMap()
    const to = sectionOf(tripRef.current.to)
    setSection(to)
    const els = layer()
    if (els) applyStationState(els, "folded", { rows: rows(), label: zoneOf(to).label })
    const band = { x: 0, y: 0, width: window.innerWidth, height: els?.window?.offsetHeight ?? Math.round(window.innerHeight * 0.38) }
    deepLinkDive(api, tripRef.current.to, { band })
    poseRef.current = { dive: 1, band: 1 }
    regionRef.current = band
    phaseRef.current = "deep link (folded)"
    readout(null)
  }, [api, camera, toMap, layer, rows, readout])

  useEffect(() => { if (ready && index && builtRef.current !== tripId) build(tripId) }, [ready, index, tripId, build])
  useEffect(() => () => { tlRef.current?.kill(); backRef.current?.kill() }, [])

  const demo = useMemo<DiveDemoApi>(() => ({
    ready: () => ready && !!index && !!tlRef.current,
    trips: () => TRIPS.map(t => t.id),
    select: (id) => { setPlaying(false); setTripId(id); return build(id) },
    seek: (t) => { const tl = tlRef.current; if (tl) { tl.pause(); tl.seek(t, false); setPlaying(false) } },
    back: () => { const tl = buildBack(); return tl ? { duration: tl.duration(), labels: { ...tl.labels } } : null },
    seekBack: (t) => { const tl = backRef.current; if (tl) { tl.pause(); tl.seek(t, false) } },
    deepLink,
    reset: () => { toMap(); tlRef.current = null },
    pose: () => ({ ...poseRef.current, region: regionRef.current }),
    setRegion: (on) => {
      const h = layer()?.window?.offsetHeight ?? Math.round(window.innerHeight * 0.38)
      camera?.setRenderRegion(on ? { x: 0, y: 0, width: window.innerWidth, height: h } : null)
    },
  }), [ready, index, build, buildBack, deepLink, toMap, layer, camera])
  useEffect(() => { window.__diveDemo = demo; return () => { delete window.__diveDemo } }, [demo])

  const play = () => {
    let tl = tlRef.current
    if (!tl) { build(tripRef.current.id); tl = tlRef.current }
    if (!tl) return
    if (tl.isActive()) { tl.pause(); setPlaying(false); return }
    if (tl.progress() >= 1) { toMap(); build(tripRef.current.id); tl = tlRef.current! }
    tl.play(); setPlaying(true)
  }
  const back = () => {
    const folded = tlRef.current ? tlRef.current.progress() >= 1 : poseRef.current.band >= 1
    if (!folded) return
    const tl = buildBack()
    if (tl) { tl.play(); setPlaying(true) }
  }

  const zone = zoneOf(section)
  return (
    <div className="relative">
      {/* The live map, fixed behind the page (as CityStage on section routes). */}
      <div className="fixed inset-0 z-0">
        <City ref={onCity} data={DATA} sections={SECTIONS} projects={PROJECTS} />
      </div>

      <div className="relative z-[1]">
        <StationLayer
          ref={layerRef}
          label={zone.label}
          initial="map"
          band={
            <button
              type="button"
              onClick={back}
              className="absolute bottom-4 left-5 rounded-full border border-white/30 bg-black/70 px-4 py-2 font-mono text-[12px] text-[#EDEDED] hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-white md:left-20"
            >
              ← Back to map
            </button>
          }
        >
          <div className="px-5 pb-24 pt-8 md:px-20 md:pt-10">
            <div data-station-row="" className="flex items-center gap-4">
              <RouteBullet letter={zone.letter} color={zone.accent} size={44} />
              <h1 tabIndex={-1} className="text-[48px] font-bold leading-none tracking-[-0.045em] text-[#EDEDED] outline-none md:text-[72px]">
                {zone.label}
              </h1>
            </div>
            <p data-station-row="" className="mt-8 font-mono text-[12px] text-[#7C828C]">
              Demo content: skeleton rows. The section bodies come from the pages lanes.
            </p>
            <ul className="mt-4">
              {ROWS.map(i => (
                <li key={i} data-station-row="" className="flex items-center gap-6 border-t border-white/10 py-5">
                  <span className="w-14 font-mono text-[12px] text-[#7C828C]">ROW {String(i + 1).padStart(2, "0")}</span>
                  <span className="h-3 rounded-sm bg-white/15" style={{ width: `${30 + ((i * 37) % 45)}%` }} />
                </li>
              ))}
            </ul>
            {/* Room to scroll the band off-screen (the region render then pauses). */}
            <div aria-hidden="true" className="h-[100vh]" />
          </div>
        </StationLayer>
      </div>

      {/* Dev controls (not part of the transition). */}
      <aside data-dive-controls="" className="fixed bottom-4 left-4 z-50 w-[360px] max-w-[calc(100vw-32px)] border border-white/15 bg-black/90 p-3 font-mono text-[11px] leading-[1.5] text-[#EDEDED] max-md:bottom-auto max-md:top-[72px]">
        <p className="mb-2 text-[#7C828C]">station dive · live camera (S1) + page layer (S2)</p>
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Trip"
            className="border border-white/20 bg-black px-1 py-0.5"
            value={tripId}
            disabled={!ready}
            onChange={(e) => { setPlaying(false); setTripId(e.target.value) }}
          >
            {TRIPS.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <button type="button" className="border border-white/25 px-2 py-0.5 hover:bg-white/10" disabled={!ready} onClick={play}>{playing ? "Pause" : "Play"}</button>
          <button type="button" className="border border-white/25 px-2 py-0.5 hover:bg-white/10" disabled={!ready} onClick={back}>Back</button>
          <button type="button" className="border border-white/25 px-2 py-0.5 hover:bg-white/10" disabled={!ready} onClick={deepLink}>Deep link</button>
          <button type="button" className="border border-white/25 px-2 py-0.5 hover:bg-white/10" disabled={!ready} onClick={() => { setPlaying(false); build(tripRef.current.id) }}>Map</button>
        </div>
        <input
          ref={sliderRef}
          aria-label="Scrub ride, dive and fold"
          type="range" min={0} max={1} step={0.001} defaultValue={0}
          className="mb-2 w-full accent-[#E8A33D]"
          disabled={!ready}
          onInput={(e) => {
            let tl = tlRef.current
            if (!tl) { build(tripRef.current.id); tl = tlRef.current }
            if (!tl) return
            tl.pause(); setPlaying(false)
            tl.progress(Number((e.target as HTMLInputElement).value), false)
          }}
        />
        <pre ref={readoutRef} className="m-0 whitespace-pre-wrap" aria-live="off" />
        <pre className="m-0 mt-1 whitespace-pre-wrap text-[#7C828C]">{ready ? info : "loading the map…"}</pre>
      </aside>
    </div>
  )
}
