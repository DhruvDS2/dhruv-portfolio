"use client"
// About-page globe mount. OWNED BY THE GLOBE LANES (docs/GLOBE-RUN.md). Contract (frozen, G4 adds
// two optional props):
//   <AboutGlobe stops={…} activeId={…} onActiveChange={…} cards={…} labels={…} />
// - stops: the 10 cities in order (content/site.ts `places`), last one = "now"
// - activeId: the stop active at first (default: the "now" stop)
// - cards: one server-rendered chapter card per stop (GlobeCard), shown for the active stop
// - chapter sync: the About page renders each chapter with id `chapter-<stop.id>`. Scrolling a
//   chapter to the reading line (30–35% down the viewport) makes it active; making a stop active
//   here marks its chapter (`data-active`), and the card's city links to it.
//
// Layout: the globe stage (cropped by its bottom edge from 768 px, Dub-style; whole on phones),
// the World / USA chips, then the subway strip of the 10 stops (an <ol> of links to the chapters,
// so it is the plain-HTML content with no JS or WebGL), then the card (over the globe's right side
// from 1024 px). The canvas is lazy: next/dynamic({ ssr: false }), mounted once the stage is
// within 400 px of the viewport, and never when WebGL is missing (the strip + card stay).
//
// Selecting a stop on the globe, the strip or with the arrow keys flies the globe there
// (1.1 s; a cut when the stage is off-screen or under reduced motion) and slides the card in.
// It does not scroll the page away from the globe (docs/handoffs/g34-to-i.md §3); the card's
// city link and the strip links jump to the chapter.
import dynamic from "next/dynamic"
import {
  useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode,
} from "react"
import type { GlobeHandle } from "@dhruv/globe" // type only: three.js stays out of the eager JS
import { ABOUT_GLOBE_LABELS, type AboutGlobeLabels } from "./labels"

export interface GlobeStop { id: string; name: string; lat: number; lon: number; now?: boolean }

const Globe = dynamic(() => import("@dhruv/globe").then((m) => m.Globe), { ssr: false })

type Source = "globe" | "strip" | "key" | "scroll"
type Preset = "world" | "usa"
type Layout = "phone" | "tablet" | "wide"

const pad2 = (n: number) => String(n).padStart(2, "0")
const ACCENT = "#F6BC26"   // About's route color (decision 29), same as the globe's line and TheLine
const NOW_RED = "#D82233"
const MONO = "font-mono text-[11px] uppercase leading-[1.4] tracking-[0.08em]"

// Framing per layout: the crop puts the disc's centre 30% below the stage's middle (Dub); stop
// flights land the stop on the anchor (left of the card on wide screens).
const FRAMING = {
  phone: { radius: 0.44, offsetY: 0 },
  tablet: { radius: 0.62, offsetY: 0.3 },
  wide: { radius: 0.62, offsetY: 0.3 },
} as const
// Phones: stop flights zoom less (1.5) so the globe stays close to whole (GLOBE-RUN mobile).
const CONTROLS = {
  phone: { anchor: { x: 0.5, y: 0.5 }, stopZoom: 1.5 },
  tablet: { anchor: { x: 0.5, y: 0.5 } },
  wide: { anchor: { x: 0.38, y: 0.5 } },
} as const

function useLayout(): Layout | null {
  const [layout, setLayout] = useState<Layout | null>(null)
  useEffect(() => {
    const md = window.matchMedia("(min-width: 768px)")
    const lg = window.matchMedia("(min-width: 1024px)")
    const on = () => setLayout(lg.matches ? "wide" : md.matches ? "tablet" : "phone")
    on()
    md.addEventListener("change", on)
    lg.addEventListener("change", on)
    return () => {
      md.removeEventListener("change", on)
      lg.removeEventListener("change", on)
    }
  }, [])
  return layout
}

function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const on = () => setReduce(mq.matches)
    on()
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return reduce
}

/** WebGL available? (null until checked on the client). The probe context is released at once. */
function useWebGL(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null)
  useEffect(() => {
    let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null
    try {
      const c = document.createElement("canvas")
      gl = c.getContext("webgl2") ?? c.getContext("webgl")
    } catch {
      gl = null
    }
    setOk(!!gl)
    gl?.getExtension("WEBGL_lose_context")?.loseContext()
  }, [])
  return ok
}

export function AboutGlobe({ stops, activeId, onActiveChange, cards, labels }: {
  stops: GlobeStop[]
  activeId?: string
  onActiveChange?: (id: string) => void
  cards?: ReactNode[]
  labels?: Partial<AboutGlobeLabels>
}) {
  const L = { ...ABOUT_GLOBE_LABELS, ...labels }
  const n = stops.length
  const nowIndex = stops.findIndex((s) => s.now)
  const initial = Math.max(0, activeId ? stops.findIndex((s) => s.id === activeId) : nowIndex >= 0 ? nowIndex : n - 1)

  const [active, setActive] = useState(initial)
  const [announce, setAnnounce] = useState("")
  const [preset, setPreset] = useState<Preset | null>(null)
  const [mount, setMount] = useState(false)
  const [ready, setReady] = useState(false)
  const [enhanced, setEnhanced] = useState(false)
  const layout = useLayout()
  const webgl = useWebGL()
  const reduced = useReducedMotion()

  const handleRef = useRef<GlobeHandle | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const stripRef = useRef<HTMLOListElement>(null)
  const linkRefs = useRef<(HTMLAnchorElement | null)[]>([])
  const activeRef = useRef(initial)
  const stageVisible = useRef(false)
  const syncPausedUntil = useRef(0)
  const latest = useRef({ stops, onActiveChange, L })
  latest.current = { stops, onActiveChange, L }

  useEffect(() => setEnhanced(true), [])

  const select = useCallback((index: number, source: Source) => {
    const { stops: list, onActiveChange: cb, L: labels } = latest.current
    const i = Math.min(list.length - 1, Math.max(0, index))
    const stop = list[i]
    if (!stop) return
    activeRef.current = i
    setActive(i)
    setPreset(null)
    cb?.(stop.id)
    if (source !== "scroll") {
      setAnnounce(`${labels.stop} ${i + 1} ${labels.of} ${list.length}: ${stop.name}${stop.now ? ` (${labels.now})` : ""}`)
    }
    void handleRef.current?.focusStop(i, stageVisible.current ? undefined : { duration: 0 })
  }, [])

  // Lazy mount: the canvas chunk (three.js) loads only near the viewport. stageVisible decides
  // between a flight and a cut.
  const webglOk = webgl !== false
  useEffect(() => {
    const el = stageRef.current
    if (!el || !webgl) return
    const near = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setMount(true)
        near.disconnect()
      }
    }, { rootMargin: "400px 0px" })
    const vis = new IntersectionObserver((entries) => {
      const e = entries[entries.length - 1]
      if (e) stageVisible.current = e.isIntersecting
    })
    near.observe(el)
    vis.observe(el)
    return () => {
      near.disconnect()
      vis.disconnect()
    }
  }, [webgl])

  // The handle arrives through next/dynamic once the chunk has loaded.
  const onHandle = useCallback((h: GlobeHandle | null) => {
    handleRef.current = h
    if (!h) return
    setReady(true)
    // A chapter became active before the globe existed (deep link, fast scroll): show it, and
    // skip the intro (the handle's focusStop hands the camera over).
    const i = activeRef.current
    const now = latest.current.stops.findIndex((s) => s.now)
    if (i !== (now >= 0 ? now : latest.current.stops.length - 1)) void h.focusStop(i, { duration: 0 })
  }, [])

  // Chapters → active: the chapter crossing the reading line (30–35% down) wins. Paused briefly
  // after a jump to a chapter so the smooth scroll doesn't step through the ones in between.
  useEffect(() => {
    const els = stops
      .map((s) => document.getElementById(`chapter-${s.id}`))
      .filter((e): e is HTMLElement => !!e)
    if (els.length === 0) return
    const io = new IntersectionObserver((entries) => {
      if (performance.now() < syncPausedUntil.current) return
      for (const e of entries) {
        if (!e.isIntersecting) continue
        const i = latest.current.stops.findIndex((s) => `chapter-${s.id}` === e.target.id)
        if (i >= 0 && i !== activeRef.current) select(i, "scroll")
      }
    }, { rootMargin: "-30% 0px -65% 0px" })
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [stops, select])

  // Active → chapter (data-active) and → strip (scrolled into view sideways, never vertically).
  useEffect(() => {
    const id = stops[active]?.id
    document.querySelectorAll("[data-chapter][data-active]").forEach((el) => {
      if (el.id !== `chapter-${id}`) el.removeAttribute("data-active")
    })
    if (id) document.getElementById(`chapter-${id}`)?.setAttribute("data-active", "")
    const ol = stripRef.current
    const li = linkRefs.current[active]?.parentElement
    if (ol && li && ol.scrollWidth > ol.clientWidth + 1) {
      const left = li.offsetLeft - (ol.clientWidth - li.offsetWidth) / 2
      ol.scrollTo({ left, behavior: reduced ? "auto" : "smooth" })
    }
  }, [active, stops, reduced])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if ((e.target as Element).closest("[data-globe-card]")) return // the card re-mounts on change
    const inStrip = !!stripRef.current?.contains(document.activeElement)
    let next = -1
    const cur = activeRef.current
    if (e.key === "ArrowRight") next = cur + 1
    else if (e.key === "ArrowLeft") next = cur - 1
    else if (inStrip && e.key === "Home") next = 0
    else if (inStrip && e.key === "End") next = n - 1
    else return
    e.preventDefault()
    if (next < 0 || next >= n) return
    select(next, "key")
    if (inStrip) linkRefs.current[next]?.focus({ preventScroll: true })
  }

  const onStripClick = (i: number) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return // new tab etc.
    e.preventDefault()
    select(i, "strip")
  }

  // The card's city link jumps to its chapter (plain anchor); hold the scroll sync meanwhile.
  const onCardClick = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as Element).closest("a[data-chapter-link]")
    if (a) syncPausedUntil.current = performance.now() + 1500
  }

  const flyPreset = (p: Preset) => {
    setPreset(p)
    void handleRef.current?.flyToPreset(p)
  }

  const showStage = webglOk
  const card = cards?.[active]
  const chip = `min-h-9 border bg-[var(--sg-bg)] px-2.5 ${MONO} md:min-h-8 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sg-ink)]`

  return (
    <div data-about-globe className="relative" onKeyDown={onKeyDown}>
      {showStage && (
        // data-theme="dark": the globe keeps its night palette in both themes (lane C5). Its canvas
        // colours (GLOBE_COLORS: land points, the label knockout, the ribbon casing) are tuned for the
        // night background, so in light mode the stage is a night panel and its chips and hint use the
        // night tokens with it.
        <div
          ref={stageRef}
          data-globe-stage
          data-theme="dark"
          className="relative aspect-square w-full overflow-hidden bg-[var(--sg-bg)] text-[var(--sg-ink)] md:aspect-auto md:h-[480px] lg:h-[520px]"
        >
          {mount && layout && (
            <Globe
              ref={onHandle}
              stops={stops}
              activeStop={active}
              framing={FRAMING[layout]}
              controls={CONTROLS[layout]}
              intro
              onStopClick={(i) => select(i, "globe")}
              onInteract={() => setPreset(null)}
              className="absolute inset-0 opacity-0 transition-opacity duration-500 data-[globe-ready]:opacity-100 motion-reduce:transition-none"
            />
          )}
          {ready && (
            <div role="group" aria-label={L.views} className="absolute left-0 top-0 flex gap-1.5">
              {(["world", "usa"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={preset === p}
                  onClick={() => flyPreset(p)}
                  className={`${chip} ${preset === p ? "border-[var(--sg-ink)] text-[var(--sg-ink)]" : "border-[rgb(var(--sg-line-rgb)/0.16)] text-[var(--sg-ink-2)] hover:text-[var(--sg-ink)]"}`}
                >
                  {p === "world" ? L.world : L.usa}
                </button>
              ))}
            </div>
          )}
          {ready && (
            <p className="pointer-events-none absolute bottom-2 left-0 m-0 max-w-[60%] font-mono text-[11px] leading-[1.4] tracking-[0.02em] text-[var(--sg-ink-2)]">
              <span className="pointer-coarse:hidden">{L.hintPointer}</span>
              <span className="hidden pointer-coarse:inline">{L.hintTouch}</span>
            </p>
          )}
        </div>
      )}

      {/* The subway strip: the stops as a list of links to their chapters (the plain-HTML content). */}
      <ol
        ref={stripRef}
        aria-label={L.list}
        className="relative m-0 flex list-none snap-x snap-mandatory overflow-x-auto border-t border-[rgb(var(--sg-line-rgb)/0.16)] p-0 [scrollbar-width:none] md:snap-none md:overflow-visible [&::-webkit-scrollbar]:hidden"
      >
        {stops.map((s, i) => {
          const on = i === active
          return (
            <li key={s.id} className="min-w-[84px] flex-1 snap-center md:min-w-0">
              <a
                ref={(el) => { linkRefs.current[i] = el }}
                href={`#chapter-${s.id}`}
                aria-current={on ? "step" : undefined}
                tabIndex={enhanced ? (on ? 0 : -1) : undefined}
                onClick={onStripClick(i)}
                className="group flex flex-col items-center gap-2 px-1 pb-3 pt-3 text-center no-underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sg-ink)]"
              >
                <span aria-hidden="true" className={`${MONO} ${on ? "text-[var(--sg-ink)]" : "text-[var(--sg-ink-2)]"}`}>{pad2(i + 1)}</span>
                <span aria-hidden="true" className="relative block h-[18px] w-full">
                  {i > 0 && (
                    <span
                      className={`absolute left-0 right-1/2 top-1/2 h-[3px] -translate-y-1/2 ${i > active ? "opacity-30" : ""}`}
                      style={{ background: ACCENT }}
                    />
                  )}
                  {i < n - 1 && (
                    <span
                      className={`absolute left-1/2 right-0 top-1/2 h-[3px] -translate-y-1/2 ${i >= active ? "opacity-30" : ""}`}
                      style={{ background: ACCENT }}
                    />
                  )}
                  <span
                    className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[var(--sg-bg)] bg-white ${on ? "size-[18px]" : "size-[14px]"}`}
                    style={s.now ? { boxShadow: `0 0 0 2px ${NOW_RED}` } : undefined}
                  />
                </span>
                <span className={`${MONO} ${on ? "text-[var(--sg-ink)]" : "text-[var(--sg-ink-2)] group-hover:text-[var(--sg-ink)]"}`}>
                  {s.name}
                  {s.now && <span className="sr-only"> ({L.now})</span>}
                </span>
              </a>
            </li>
          )
        })}
      </ol>

      {card && (
        <div
          data-globe-card
          onClickCapture={onCardClick}
          className={showStage
            ? "mt-4 md:max-w-[420px] lg:absolute lg:right-0 lg:top-0 lg:mt-0 lg:w-[272px] lg:max-w-none"
            : "mt-4 md:max-w-[420px]"}
        >
          <div
            key={active}
            className="transition-[opacity,translate] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] starting:translate-x-3 starting:opacity-0 motion-reduce:transition-none"
          >
            {card}
          </div>
        </div>
      )}

      <p aria-live="polite" className="sr-only">{announce}</p>
      {/* No JS: no canvas will come, so don't hold its space. */}
      <noscript>
        <style>{"[data-globe-stage]{display:none}"}</style>
      </noscript>
    </div>
  )
}
