"use client"
// Lane MB spike (spike/mapbox, never merged): Mapbox GL JS v3, Standard style, night preset, recreating
// About → Experience (Times Sq-42 St → Wall St on the 2, real GTFS shape from public/data/travel.json).
// One gsap timeline is the clock: camera calls, route draw, train dot, HUD, and (split=1) the building lift.
//
// Query: cam=fly (default: one map.flyTo Times Sq → Wall St during the ride) | cam=track (jumpTo follows
// the train every frame); split=1 (layer-split fake: Standard's 3D off, our own fill-extrusions from
// mapbox-streets-v8 lifted off the ground); ride=0..1 (static frame, no timeline); view=overview|times|wall.
// Harness: window.__mb = { ready, start(), done, frames }.
// The token is read ONLY from process.env.NEXT_PUBLIC_MAPBOX_TOKEN (apps/web/.env.local, gitignored).
import { useEffect, useRef, useState } from "react"
import mapboxgl from "mapbox-gl"
import "mapbox-gl/dist/mapbox-gl.css"
import gsap from "gsap"
import type { TravelData, TravelPath } from "@dhruv/city"
import { RideHud, type RideHudHandle } from "@dhruv/ui/travel"

// Inverse of scripts/data/projection.mjs (scene x/z → lon/lat). Keep in sync with LON0/LAT0/K there.
const LON0 = -73.9855, LAT0 = 40.758, K = 111320, COS_LAT = Math.cos((LAT0 * Math.PI) / 180)
const toLngLat = ([x, z]: [number, number]): [number, number] => [x / (COS_LAT * K) + LON0, LAT0 - z / K]

const ROUTE_RED = "#D82233"         // GTFS route_color for the 1/2/3
const BEARING = 32                  // ≈ our CAMERA.yawDeg (−32) / Manhattan's grid
const T = { separate: 1.1, ride: 2.6, rejoin: 1.4 } // decision 4 phase lengths (ride = the long end)
const LIFT_M = 40                   // split=1: ≈ a midrise block

type Cam = { center: [number, number]; zoom: number; pitch: number; bearing: number }
// Our home frames Manhattan below ~60th in the right half (hero copy on the left): same here via padding.
const OVERVIEW: Cam = { center: [-73.9925, 40.7300], zoom: 13.1, pitch: 60, bearing: BEARING }
const OVERVIEW_PAD = { left: 560, right: 0, top: 0, bottom: 0 }

function cumulative(pts: [number, number][]) {
  const c = [0]
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]))
  return c
}
/** The route's scene points up to `frac` of its length (+ the interpolated head). */
function slice(pts: [number, number][], cum: number[], frac: number): [number, number][] {
  const target = Math.max(0, Math.min(1, frac)) * cum[cum.length - 1]!
  const out: [number, number][] = [pts[0]!]
  for (let i = 1; i < pts.length; i++) {
    if (cum[i]! <= target) { out.push(pts[i]!); continue }
    const u = (target - cum[i - 1]!) / (cum[i]! - cum[i - 1]!)
    out.push([pts[i - 1]![0] + (pts[i]![0] - pts[i - 1]![0]) * u, pts[i - 1]![1] + (pts[i]![1] - pts[i - 1]![1]) * u])
    break
  }
  return out
}
const line = (coords: [number, number][]) => ({ type: "Feature" as const, properties: {}, geometry: { type: "LineString" as const, coordinates: coords } })
const point = (c: [number, number]) => ({ type: "Feature" as const, properties: {}, geometry: { type: "Point" as const, coordinates: c } })

declare global { interface Window { __mb?: { ready: boolean; done: boolean; start: () => void; frames: number; renders: number } } }

export function MapboxDemo() {
  const boxRef = useRef<HTMLDivElement>(null)
  const hudRef = useRef<RideHudHandle>(null)
  const [path, setPath] = useState<TravelPath | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN
    if (!token) { setErr("NEXT_PUBLIC_MAPBOX_TOKEN missing (apps/web/.env.local)"); return }
    const q = new URLSearchParams(window.location.search)
    const split = q.get("split") === "1"
    const cam = q.get("cam") === "track" ? "track" : "fly"
    const staticRide = q.has("ride") ? Number(q.get("ride")) : null
    const view = q.get("view")
    const harness = { ready: false, done: false, frames: 0, renders: 0, start: () => {} }
    window.__mb = harness
    let map: mapboxgl.Map | null = null
    let tl: gsap.core.Timeline | null = null
    let raf = 0
    let cancelled = false
    const tick = () => { harness.frames++; raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)

    fetch("/data/travel.json").then((r) => r.json()).then((data: TravelData) => {
      if (cancelled) return
      const p = data.paths.find((x) => x.from === "about" && x.to === "experience")!
      setPath(p)
      const pts = p.legs.flatMap((l, i) => (i === 0 ? l.points : l.points.slice(1)))
      const cum = cumulative(pts)
      const ll = pts.map(toLngLat)
      const from = toLngLat([data.stations.find((s) => s.id === "about")!.x, data.stations.find((s) => s.id === "about")!.z])
      const to = toLngLat([data.stations.find((s) => s.id === "experience")!.x, data.stations.find((s) => s.id === "experience")!.z])
      const TIMES: Cam = { center: from, zoom: 15.6, pitch: 64, bearing: BEARING }
      const WALL: Cam = { center: to, zoom: 16.2, pitch: 66, bearing: BEARING }
      // side: decision 4's side-oblique (our RIDE_SPLIT sideCam: yaw +70°), as low as Mapbox allows (maxPitch 85)
      const SIDE: Cam = { center: toLngLat([-330, 600]), zoom: 16.4, pitch: 82, bearing: BEARING + 70 }
      const start: Cam = view === "times" ? TIMES : view === "wall" ? WALL : view === "side" ? SIDE : OVERVIEW

      mapboxgl.accessToken = token
      map = new mapboxgl.Map({
        container: boxRef.current!,
        style: "mapbox://styles/mapbox/standard",
        config: { basemap: { lightPreset: "night", show3dObjects: !split, showPointOfInterestLabels: false, showTransitLabels: false } },
        ...start,
        ...(start === OVERVIEW ? { padding: OVERVIEW_PAD } : {}),
        antialias: true,
        maxPitch: 85,
      })
      const m = map
      m.on("render", () => { harness.renders++ })
      m.on("style.load", () => {
        m.addSource("route-full", { type: "geojson", data: line(ll) })
        m.addSource("route-drawn", { type: "geojson", data: line([ll[0]!, ll[0]!]) })
        m.addSource("train", { type: "geojson", data: point(ll[0]!) })
        m.addSource("stops", { type: "geojson", data: { type: "FeatureCollection", features: [point(from), point(to)] } })
        if (split) {
          m.addSource("streets", { type: "vector", url: "mapbox://mapbox.mapbox-streets-v8" })
          m.addLayer({
            id: "lifted", type: "fill-extrusion", source: "streets", "source-layer": "building", slot: "middle",
            filter: ["==", ["get", "extrude"], "true"],
            paint: {
              "fill-extrusion-color": "#3a3d44",
              "fill-extrusion-height": ["get", "height"],
              "fill-extrusion-base": ["get", "min_height"],
              "fill-extrusion-opacity": 0.92,
              "fill-extrusion-emissive-strength": 0.35,
            },
          })
        }
        m.addLayer({ id: "route-full", type: "line", source: "route-full", slot: "middle",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": ROUTE_RED, "line-width": 2, "line-opacity": 0, "line-emissive-strength": 1 } })
        m.addLayer({ id: "route-drawn", type: "line", source: "route-drawn", slot: "middle",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": ROUTE_RED, "line-width": 5, "line-emissive-strength": 1 } })
        m.setPaintProperty("route-drawn", "line-occlusion-opacity", 0.45)
        m.addLayer({ id: "stops", type: "circle", source: "stops", slot: "top",
          paint: { "circle-radius": 5, "circle-color": "#F5A524", "circle-stroke-color": "#111", "circle-stroke-width": 1.5, "circle-emissive-strength": 1 } })
        m.addLayer({ id: "train", type: "circle", source: "train", slot: "top",
          paint: { "circle-radius": 5, "circle-color": "#FFFFFF", "circle-stroke-color": ROUTE_RED, "circle-stroke-width": 2, "circle-emissive-strength": 1, "circle-opacity": 0, "circle-stroke-opacity": 0 } })

        const drawn = m.getSource("route-drawn") as mapboxgl.GeoJSONSource
        const train = m.getSource("train") as mapboxgl.GeoJSONSource
        const st = { ride: 0, lift: 0, net: 0 }
        let lastLift = -1
        const apply = () => {
          const s = slice(pts, cum, st.ride).map(toLngLat)
          const head = s[s.length - 1]!
          drawn.setData(line(s.length > 1 ? s : [head, head]))
          train.setData(point(head))
          m.setPaintProperty("route-full", "line-opacity", 0.45 * st.net)
          m.setPaintProperty("train", "circle-opacity", st.net)
          m.setPaintProperty("train", "circle-stroke-opacity", st.net)
          if (split && Math.abs(st.lift - lastLift) > 0.002) {
            lastLift = st.lift
            const L = st.lift * LIFT_M
            m.setPaintProperty("lifted", "fill-extrusion-height", ["+", ["get", "height"], L])
            m.setPaintProperty("lifted", "fill-extrusion-base", ["+", ["get", "min_height"], L])
          }
          hudRef.current?.setRidePose({ descend: st.net, ride: st.ride })
          if (cam === "track" && st.ride > 0 && st.ride < 1) m.jumpTo({ center: head, zoom: 14.6, pitch: 62, bearing: BEARING })
        }

        if (staticRide !== null) {
          st.ride = staticRide; st.net = 1; st.lift = split ? 1 : 0
          if (staticRide > 0 && staticRide < 1 && !view) {
            const head = slice(pts, cum, staticRide).map(toLngLat).pop()!
            m.jumpTo({ center: head, zoom: 14.6, pitch: 62, bearing: BEARING })
          }
          apply()
        } else {
          apply()
        }
        harness.start = () => {
          tl?.kill()
          st.ride = 0; st.lift = 0; st.net = 0; apply()
          harness.done = false
          tl = gsap.timeline({ onUpdate: apply, onComplete: () => { harness.done = true } })
          // a. SEPARATE: ease in to Times Sq, network fades in, (split) the city lifts
          tl.call(() => { m.easeTo({ ...TIMES, padding: { left: 0, right: 0, top: 0, bottom: 0 }, duration: T.separate * 1000, essential: true }) }, [], 0)
          tl.to(st, { net: 1, duration: T.separate, ease: "power2.out" }, 0)
          if (split) tl.to(st, { lift: 1, duration: T.separate, ease: "power2.inOut" }, 0)
          // b. RIDE: the route draws, the train runs, the camera flies (or tracks)
          if (cam === "fly") tl.call(() => { m.flyTo({ center: to, zoom: 14.8, pitch: 60, bearing: BEARING, duration: T.ride * 1000, essential: true }) }, [], T.separate)
          tl.to(st, { ride: 1, duration: T.ride, ease: "power1.inOut" }, T.separate)
          // c. REJOIN + SWOOP: down to Wall St, (split) the city lowers, lines fade
          tl.call(() => { m.easeTo({ ...WALL, duration: T.rejoin * 1000, essential: true }) }, [], T.separate + T.ride)
          if (split) tl.to(st, { lift: 0, duration: T.rejoin, ease: "power2.inOut" }, T.separate + T.ride)
          tl.to(st, { net: 0, duration: T.rejoin * 0.8, ease: "power1.in" }, T.separate + T.ride + T.rejoin * 0.2)
        }
        m.once("idle", () => { harness.ready = true })
      })
      m.on("error", (e) => { console.warn("[mb] map error:", (e as { error?: Error }).error?.message) })
    }).catch((e: Error) => setErr(e.message))

    return () => { cancelled = true; cancelAnimationFrame(raf); tl?.kill(); map?.remove() }
  }, [])

  return (
    <main className="fixed inset-0 z-[60] bg-black">
      {/* inline style: mapbox-gl.css is unlayered, so its `.mapboxgl-map { position: relative }` beats Tailwind's layered `absolute` */}
      <div ref={boxRef} style={{ position: "absolute", inset: 0 }} />
      {err && <p className="absolute left-4 top-4 font-mono text-xs text-white">{err}</p>}
      {/* Where our HUD sits on desktop: bottom-left at the 80px inset (as /dev/travel). */}
      <div className="pointer-events-none fixed bottom-10 left-20 w-[440px]">
        <RideHud ref={hudRef} path={path} variant="desktop" />
      </div>
    </main>
  )
}
