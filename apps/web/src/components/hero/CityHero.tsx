"use client"
import dynamic from "next/dynamic"
import { useEffect, useState } from "react"
import type { CityProps, SectionDef } from "@dhruv/city"
import { ZONES } from "@dhruv/city/constants"

const City = dynamic<CityProps>(
  () => import("@dhruv/city").then(m => ({ default: m.City })),
  { ssr: false, loading: () => <div style={{ width: "100%", height: "100%", background: "#050607" }} /> }
)

// Section anchors come from the zones v2 contract (ZONES in @dhruv/city/constants).
const SECTIONS: SectionDef[] = [...ZONES].sort((a, b) => a.navOrder - b.navOrder).map(z => ({
  id: z.id, label: z.label, place: z.subtitle, lat: z.anchorLatLon[0], lon: z.anchorLatLon[1], letter: z.letter, accent: z.accent,
}))

function useReducedMotion() {
  const [rm, setRm] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    setRm(mq.matches)
    const handler = (e: MediaQueryListEvent) => setRm(e.matches)
    mq.addEventListener("change", handler)
    return () => mq.removeEventListener("change", handler)
  }, [])
  return rm
}

function useViewZoomed() {
  const [zoomed, setZoomed] = useState(false)
  useEffect(() => {
    const onState = (e: Event) => setZoomed(!(e as CustomEvent).detail?.atDefault)
    window.addEventListener("city:viewstate", onState)
    return () => window.removeEventListener("city:viewstate", onState)
  }, [])
  return zoomed
}

function useGapOverride() {
  const [gap, setGap] = useState<number | undefined>(undefined)
  useEffect(() => {
    const g = Number(new URLSearchParams(window.location.search).get("gap"))
    if (g > 0) setGap(g)
  }, [])
  return gap
}

export interface CityHeroProps {
  /** LAYERS.gapDefault from "@dhruv/city" (passed in by the server page). `?gap=N` overrides it for now;
   *  Lane A adds a city-side override and the integrator reconciles the two. */
  layerGap: number
  /** VERTICAL.scaleDefault from "@dhruv/city". */
  verticalScale: number
}

// The constants are imported by the (server) page and passed down as props, so this client island
// never imports "@dhruv/city" by value; the scene (three.js) stays in the lazy chunk above.
export function CityHero({ layerGap, verticalScale }: CityHeroProps) {
  const rm = useReducedMotion()
  const zoomed = useViewZoomed()
  const gap = useGapOverride()
  return (
    <div className="absolute inset-0 z-0 overflow-hidden">
      <City
        data={{
          city: "/data/city.bin",
          subway: "/data/subway.json",
          boroughs: "/data/boroughs.json",
        }}
        sections={SECTIONS}
        reducedMotion={rm}
        layerGap={gap ?? layerGap}
        verticalScale={verticalScale}
      />
      {zoomed && (
        <button
          type="button"
          className="sg-chip absolute bottom-6 right-6 z-10"
          onClick={() => window.dispatchEvent(new CustomEvent("city:reset-view"))}
        >
          RESET VIEW
        </button>
      )}
    </div>
  )
}
