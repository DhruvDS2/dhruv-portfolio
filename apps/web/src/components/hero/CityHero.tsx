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

export function CityHero() {
  const rm = useReducedMotion()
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
      />
    </div>
  )
}
