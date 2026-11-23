"use client"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react"
import type { CityApi, ProjectStation, SectionId } from "@dhruv/city"
import { TRANSITION } from "@dhruv/city/constants"
import { sectionForPath } from "@/lib/sections"
import { openProject, openSection, travelToMap } from "@/lib/travel"
import { useTheme } from "@/lib/theme"
import { CityHero } from "./CityHero"
import { ZoneKeys } from "./ZoneKeys"

/**
 * The persistent map (zones v2 Lane F, needed by the station dive). Mounted ONCE in the root
 * layout, outside {children}, so the WebGL context survives client navigations between "/" and
 * the section pages under app/(sections)/ (use next/link or router.push, never a plain <a>).
 *
 *   "/"                      home: absolute, the whole viewport (the page never scrolls, city final
 *                            run decision 2). Keyboard zone layer + RESET VIEW chip.
 *   "/about", "/projects/x"  section: fixed behind the page. The page's transparent header band
 *                            (S3, TRANSITION.bandVh / bandVhPhone) shows it; pauses once the
 *                            band has scrolled away. Esc goes back to "/".
 *   anything else            off: hidden + paused (and never loaded if no map route was visited).
 *
 * Same box (full width × 100svh) in every mode, so switching never resizes the canvas.
 * The page content sits above it in `.sg-page` (globals.css); `data-city-stage` exposes the mode.
 *
 * Theme (lane C5): <html data-theme> (lib/theme.ts useTheme) goes down as CityProps.theme.
 *
 * CityApi (lane T2): the stage owns <City>'s ref and publishes it through useCityApi() / getCityApi()
 * below. A module store rather than a React context: the stage is a sibling of the pages in the
 * root layout, not their ancestor, and a context would mean wrapping {children} in layout.tsx.
 */
type StageMode = "home" | "section" | "dev" | "off"

// Dev-only proof routes that drive the persistent map through useCityApi() (e.g. /dev/ride, lane T2).
const DEV_MAP_ROUTES = process.env.NODE_ENV !== "production" ? ["/dev/ride"] : []

function modeFor(pathname: string | null): StageMode {
  if (pathname === "/") return "home"
  if (pathname && DEV_MAP_ROUTES.includes(pathname)) return "dev"
  return sectionForPath(pathname) ? "section" : "off"
}

// ── CityApi store ────────────────────────────────────────────────────────────
let cityApi: CityApi | null = null
const apiListeners = new Set<() => void>()
function publishCityApi(api: CityApi | null) {
  if (api === cityApi) return
  cityApi = api
  for (const l of apiListeners) l()
}
const subscribeCityApi = (l: () => void) => { apiListeners.add(l); return () => { apiListeners.delete(l) } }

/** The live map's CityApi, for code outside React (S4/T4's travelTo, lib/travel.ts). null until the scene has loaded. */
export function getCityApi(): CityApi | null { return cityApi }
/** The live map's CityApi; re-renders when the scene mounts or unmounts. null before the lazy scene has loaded. */
export function useCityApi(): CityApi | null {
  return useSyncExternalStore(subscribeCityApi, getCityApi, () => null)
}

// "/": the stage scrolls with the document, so an IntersectionObserver tells us when it's gone.
function useStageOnScreen(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  const [onScreen, setOnScreen] = useState(true)
  useEffect(() => {
    const el = ref.current
    if (!enabled || !el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, enabled])
  return onScreen
}

// Section pages: the stage is fixed, so "off-screen" means the band has scrolled out of view.
function useBandVisible(enabled: boolean) {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    if (!enabled) return
    const update = () => {
      const vh = window.innerWidth < TRANSITION.phoneBreakpointPx ? TRANSITION.bandVhPhone : TRANSITION.bandVh
      setVisible(window.scrollY < (window.innerHeight * vh) / 100)
    }
    update()
    window.addEventListener("scroll", update, { passive: true })
    window.addEventListener("resize", update)
    return () => {
      window.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
    }
  }, [enabled])
  return visible
}

// Esc on a section page closes it (back to the map). Skipped while typing, inside an open
// dialog, or when someone else already handled the key. On "/" CameraRig's Esc resets the view.
function useEscapeToMap(enabled: boolean, close: () => void) {
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return
      const t = e.target as HTMLElement | null
      if (t?.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return
      if (document.querySelector("dialog[open], [aria-modal='true']")) return
      close()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [enabled, close])
}

export interface CityStageProps {
  layerGap: number
  verticalScale: number
  projects: ProjectStation[]
}

export function CityStage({ layerGap, verticalScale, projects }: CityStageProps) {
  const pathname = usePathname()
  const mode = modeFor(pathname)
  const ref = useRef<HTMLDivElement>(null)
  const [zoneFocus, setZoneFocus] = useState<SectionId | null>(null)
  const theme = useTheme()

  // Load the scene on the first map route only; after that it stays mounted (hidden when "off").
  const [loaded, setLoaded] = useState(mode !== "off")
  useEffect(() => { if (mode !== "off") setLoaded(true) }, [mode])

  // <City>'s imperative handle (React 19 callback ref, through CityHero and next/dynamic).
  const setCityRef = useCallback((api: CityApi | null) => publishCityApi(api), [])

  const onScreen = useStageOnScreen(ref, mode === "home")
  const bandVisible = useBandVisible(mode === "section")
  const paused = mode === "off" || (mode === "home" && !onScreen) || (mode === "section" && !bandVisible)

  // Zone and project-station clicks are subway trips (lane T4, lib/travel.ts travelTo); Esc on a
  // page is the reverse trip (UNFOLD → UNDIVE). Each falls back to a plain client navigation.
  const onSectionOpen = openSection
  const onProjectOpen = openProject
  const toMap = useCallback(() => { void travelToMap({ source: "esc" }) }, [])
  useEscapeToMap(mode === "section", toMap)

  useEffect(() => { if (mode !== "home") setZoneFocus(null) }, [mode])

  const position = mode === "home" || mode === "dev" ? "absolute" : "fixed"
  return (
    <>
      <div
        ref={ref}
        data-city-stage={mode}
        aria-hidden={mode === "off" ? true : undefined}
        className={`${position} inset-x-0 top-0 z-0 h-svh ${mode === "off" ? "invisible" : ""}`}
      >
        {loaded && (
          <CityHero
            layerGap={layerGap}
            verticalScale={verticalScale}
            projects={projects}
            focus={zoneFocus}
            theme={theme}
            paused={paused}
            showReset={mode === "home"}
            onSectionOpen={onSectionOpen}
            onProjectOpen={onProjectOpen}
            cityRef={setCityRef}
          />
        )}
      </div>
      {/* Above the page layer (the hero fade is z-1) so the keys are never dimmed; click-through
          except the keys themselves. Before {children} in the DOM, so Tab reaches them first. */}
      {mode === "home" && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-svh">
          <ZoneKeys onZoneFocus={setZoneFocus} />
        </div>
      )}
    </>
  )
}
