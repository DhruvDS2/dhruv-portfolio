"use client"
import dynamic from "next/dynamic"
import { useEffect, useState } from "react"
import type { CityProps, SectionDef } from "@dhruv/city"

const City = dynamic<CityProps>(
  () => import("@dhruv/city").then(m => ({ default: m.City })),
  { ssr: false, loading: () => <div style={{ width: "100%", height: "100%", background: "#050607" }} /> }
)

const SECTIONS: SectionDef[] = [
  { id: "about",      label: "About",      borough: "Manhattan",      anchor: [-73.9857, 40.758], accent: "#0039A6" },
  { id: "projects",   label: "Projects",   borough: "Brooklyn",       anchor: [-73.990,  40.692], accent: "#FF6319" },
  { id: "experience", label: "Experience", borough: "The Bronx",      anchor: [-73.907,  40.837], accent: "#00933C" },
  { id: "travel",     label: "Travel",     borough: "Queens",         anchor: [-73.794,  40.728], accent: "#B933AD" },
  { id: "interests",  label: "Interests",  borough: "Staten Island",  anchor: [-74.151,  40.579], accent: "#808183" },
  { id: "sayhi",      label: "Say hi",     borough: "Last stop",      anchor: [-73.990,  40.750], accent: "#FCCC0A" },
]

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

export function CityHero() {
  const rm = useReducedMotion()
  const zoomed = useViewZoomed()
  const gap = useGapOverride()
  return (
    <div style={{ width: "100vw", height: "100vh", position: "relative", overflow: "hidden" }}>
      <City
        data={{
          city: "/data/city.bin",
          subway: "/data/subway.json",
          boroughs: "/data/boroughs.json",
        }}
        sections={SECTIONS}
        reducedMotion={rm}
        layerGap={gap}
      />
      {zoomed && (
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("city:reset-view"))}
          style={{
            position: "absolute", right: 24, bottom: 24, zIndex: 10,
            padding: "8px 14px", border: "1px solid #2A2E35", borderRadius: 6,
            background: "rgba(5,6,7,0.8)", color: "#EDEDED",
            font: "500 12px/1 ui-monospace, 'JetBrains Mono', monospace", letterSpacing: "0.04em",
            cursor: "pointer", backdropFilter: "blur(4px)",
          }}
        >
          RESET VIEW
        </button>
      )}
    </div>
  )
}
