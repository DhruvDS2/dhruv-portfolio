"use client"
import dynamic from "next/dynamic"
import { useEffect, useState, type Ref } from "react"
import type { CityApi, CityProps, ProjectStation, SectionDef, SectionId, ThemeName } from "@dhruv/city"
import { ZONES } from "@dhruv/city/constants"

const City = dynamic<CityProps>(
  () => import("@dhruv/city").then(m => ({ default: m.City })),
  { ssr: false, loading: () => <div style={{ width: "100%", height: "100%", background: "var(--sg-bg)" }} /> }
)

// Section anchors come from the zones v2 contract (ZONES in @dhruv/city/constants).
const SECTIONS: SectionDef[] = [...ZONES].sort((a, b) => a.navOrder - b.navOrder).map(z => ({
  id: z.id, label: z.label, place: z.subtitle, lat: z.anchorLatLon[0], lon: z.anchorLatLon[1], letter: z.letter, accent: z.accent,
}))

// Zone polygons (Lane D). The Zones mount ignores the URL until Lane E lands.
const DATA: CityProps["data"] = {
  city: "/data/city.bin",
  subway: "/data/subway.json",
  boroughs: "/data/boroughs.json",
  zones: "/data/zones.json",
}

export function useReducedMotion() {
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
    const onState = (e: Event) => setZoomed(!(e as CustomEvent<{ atDefault?: boolean }>).detail?.atDefault)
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
  /** LAYERS.gapDefault from "@dhruv/city/constants" (passed in by the server layout). `?gap=N` overrides it. */
  layerGap: number
  /** VERTICAL.scaleDefault from "@dhruv/city/constants". */
  verticalScale: number
  /** Stations for the project line (Lane C), mapped from content/projects.ts by the server layout. */
  projects: ProjectStation[]
  /** Zone highlighted by the keyboard layer (Lane E renders it once zones land). */
  focus: SectionId | null
  /** Light/dark (lane C5): <html data-theme>, from <CityStage>. */
  theme: ThemeName
  /** Owned by <CityStage>: true off-screen, scrolled past the band, or on a route without the map. */
  paused: boolean
  /** RESET VIEW chip: only on "/" (on section pages the band frames the station instead). */
  showReset: boolean
  onSectionOpen: (id: SectionId) => void
  onProjectOpen: (slug: string) => void
  /** The scene's CityApi (React 19 ref-as-prop through next/dynamic), owned by <CityStage> (lane T2). */
  cityRef?: Ref<CityApi>
}

// The constants are imported by the (server) layout and passed down as props, so this client island
// never imports "@dhruv/city" by value; the scene (three.js) stays in the lazy chunk above.
export function CityHero({ layerGap, verticalScale, projects, focus, theme, paused, showReset, onSectionOpen, onProjectOpen, cityRef }: CityHeroProps) {
  const rm = useReducedMotion()
  const zoomed = useViewZoomed()
  const gap = useGapOverride()
  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* The canvas is decorative for assistive tech: every zone is also a real link (ZoneKeys,
          the nav, the HTML index), so only the map's box is hidden, not the RESET VIEW button. */}
      <div aria-hidden="true" className="absolute inset-0">
      <City
        ref={cityRef}
        data={DATA}
        sections={SECTIONS}
        focus={focus}
        theme={theme}
        onSectionOpen={onSectionOpen}
        projects={projects}
        onProjectOpen={onProjectOpen}
        reducedMotion={rm}
        paused={paused}
        layerGap={gap ?? layerGap}
        verticalScale={verticalScale}
      />
      </div>
      {showReset && zoomed && (
        <button
          type="button"
          className="sg-chip absolute bottom-6 right-6 z-10 max-md:bottom-[calc(var(--sheet-px,72px)+12px+env(safe-area-inset-bottom,0px))]"
          onClick={() => window.dispatchEvent(new CustomEvent("city:reset-view"))}
        >
          RESET VIEW
        </button>
      )}
    </div>
  )
}
