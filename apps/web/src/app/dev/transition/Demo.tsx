"use client"
// /dev/transition demo (Lane S2): a fake map, a fake label slab, the real StationLayer and
// buildStationTimeline, driven by the stub camera. Dev only (page.tsx 404s in production).
// The panel rows are grey skeletons: real section bodies come from the pages lanes.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { gsap } from "gsap"
import type { SectionId, TransitionPhase } from "@dhruv/city"
import { COLORS, ZONES } from "@dhruv/city/constants"
import {
  POSE_OF, PAGE_TO_PAGE, RouteBullet, STATE_AFTER, StationLayer, applyStationState, bandRect, buildStationTimeline,
  createStubCamera, finishPhase, sequenceTo, type StationLayerHandle, type StationState,
} from "@dhruv/ui"

type Kind = "dive" | "fold" | "back" | "next"
const TARGET: Record<Exclude<Kind, "next">, StationState> = { dive: "dived", fold: "folded", back: "map" }

interface DemoApi {
  reset(state: StationState): void
  run(kind: Kind, opts?: { paused?: boolean }): { duration: number; labels: Record<string, number> } | null
  seek(time: number): void
  set(opts: { reducedMotion?: boolean; deepLink?: boolean }): void
}
declare global {
  interface Window { __stationDemo?: DemoApi }
}

const zoneOf = (id: SectionId) => ZONES.find((z) => z.id === id) ?? ZONES[0]!
const isZone = (v: string | null): v is SectionId => !!v && ZONES.some((z) => z.id === v)
const ANCHOR = { x: 0.62, y: 0.56 } // the station on screen in the map pose (viewport fractions)
const ROWS = Array.from({ length: 10 }, (_, i) => i)

// A deterministic fake street grid: 30 × 30 cells on a plane twice the viewport.
function useBlocks() {
  return useMemo(() => {
    let seed = 7
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const out: { x: number; y: number; w: number; h: number; tone: number }[] = []
    for (let i = 0; i < 30; i++) {
      for (let j = 0; j < 30; j++) {
        if (rand() > 0.42) continue
        const w = rand() > 0.7 ? 2 : 1
        out.push({ x: i * 10 + 1.4, y: j * 10 + 1.4, w: w * 10 - 2.8, h: 10 - 2.8, tone: rand() })
      }
    }
    return out
  }, [])
}

export function TransitionDemo() {
  const [id, setId] = useState<SectionId>("about")
  const [state, setState] = useState<StationState>("map")
  const [phase, setPhase] = useState("idle")
  const [url, setUrl] = useState("")
  const [log, setLog] = useState<string[]>([])
  const [reducedMotion, setReducedMotion] = useState(false)
  const [deepLink, setDeepLink] = useState(false)

  const idRef = useRef(id)
  const stateRef = useRef<StationState>("map")
  const rmRef = useRef(false)
  const deepRef = useRef(false)
  const tlRef = useRef<gsap.core.Timeline | null>(null)
  const layerRef = useRef<StationLayerHandle>(null)
  const planeRef = useRef<HTMLDivElement>(null)
  const slabRef = useRef<HTMLDivElement>(null)
  const followRef = useRef<HTMLDivElement>(null)
  const h1Ref = useRef<HTMLHeadingElement>(null)
  const blocks = useBlocks()

  const push = (line: string) => setLog((l) => [line, ...l].slice(0, 7))

  const camera = useMemo(() => createStubCamera({
    plane: () => planeRef.current,
    slab: () => slabRef.current,
    follow: () => followRef.current,
    anchor: () => ({ x: window.innerWidth * ANCHOR.x, y: window.innerHeight * ANCHOR.y }),
    onCall: (name, detail) => push(`${name} ${detail}`),
  }), [])

  const zone = zoneOf(id)

  // ── Running sequences ────────────────────────────────────────────────────
  const settle = (next: StationState) => {
    stateRef.current = next
    setState(next)
  }

  const start = (phases: TransitionPhase[], opts: { paused?: boolean; toId?: SectionId; initialLoad?: boolean } = {}) => {
    const fromId = idRef.current
    const toId = opts.toId ?? fromId
    const deep = deepRef.current || !!opts.initialLoad
    window.scrollTo({ top: 0, behavior: "instant" })
    const tl = buildStationTimeline({
      gsap,
      phase: phases,
      id: toId,
      fromId,
      label: zoneOf(toId).label,
      fromRect: () => camera.mapRect(idRef.current),
      camera,
      layer: () => layerRef.current?.elements() ?? null,
      rows: () => layerRef.current?.rows() ?? [],
      reducedMotion: rmRef.current,
      deepLink: deep,
      paused: opts.paused,
      onPhase: (ph, edge) => {
        setPhase(`${ph} · ${edge}`)
        push(`onPhase ${ph} ${edge}`)
        if (edge === "start") {
          if (ph === "ride") {
            // Stub ride = an instant cut (decision #10); the next station's text renders now.
            idRef.current = toId
            flushSync(() => setId(toId))
          }
          if (ph === "fold" && !opts.initialLoad) {
            window.history.replaceState(null, "", `?at=${toId}`)
            setUrl(`?at=${toId}`)
          }
          if (ph === "unfold") {
            window.history.replaceState(null, "", window.location.pathname)
            setUrl("")
          }
        } else {
          settle(STATE_AFTER[ph])
          if (ph === "fold" && !opts.initialLoad) h1Ref.current?.focus({ preventScroll: true })
        }
      },
    })
    tlRef.current = tl
    return tl
  }

  const run = (kind: Kind, opts: { paused?: boolean } = {}) => {
    // Interrupt: finish the current phase, then retarget from where the layer rests.
    const current = tlRef.current
    if (current && current.isActive()) {
      const rest = finishPhase(current)
      if (rest) settle(rest)
    }
    current?.kill()
    if (kind === "next") {
      if (stateRef.current !== "folded") return null
      const i = ZONES.findIndex((z) => z.id === idRef.current)
      const next = ZONES[(i + 1) % ZONES.length]!.id
      return start([...PAGE_TO_PAGE], { ...opts, toId: next })
    }
    const phases = sequenceTo(stateRef.current, TARGET[kind])
    return phases.length ? start(phases, opts) : null
  }

  const reset = (to: StationState) => {
    tlRef.current?.kill()
    tlRef.current = null
    const els = layerRef.current?.elements()
    if (els) applyStationState(els, to, { rows: layerRef.current?.rows(), label: zoneOf(idRef.current).label })
    const W = window.innerWidth
    const H = window.innerHeight
    if (to === "folded") void camera.frameBand(idRef.current, bandRect(W, H, els?.window?.offsetHeight))
    camera.setDivePose(idRef.current, POSE_OF[to])
    camera.setRenderRegion(to === "folded" ? bandRect(W, H, els?.window?.offsetHeight) : null)
    settle(to)
  }

  // Deep link on load: /dev/transition?at=about renders the folded page with no animation.
  const [boot, setBoot] = useState<SectionId | null>(null)
  useLayoutEffect(() => {
    rmRef.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    setReducedMotion(rmRef.current)
    const at = new URLSearchParams(window.location.search).get("at")
    camera.setDivePose(idRef.current, POSE_OF.map)
    if (isZone(at)) {
      idRef.current = at
      setId(at)
      setUrl(`?at=${at}`)
      setBoot(at)
    }
  }, [camera])
  useLayoutEffect(() => {
    if (!boot) return
    start(["dive", "fold"], { initialLoad: true })
    setBoot(null)
  })

  useEffect(() => {
    window.__stationDemo = {
      reset,
      run: (kind, opts) => {
        const tl = run(kind, opts)
        return tl ? { duration: tl.duration(), labels: { ...tl.labels } } : null
      },
      seek: (time) => { tlRef.current?.seek(time) },
      set: (o) => {
        if (o.reducedMotion !== undefined) { rmRef.current = o.reducedMotion; setReducedMotion(o.reducedMotion) }
        if (o.deepLink !== undefined) { deepRef.current = o.deepLink; setDeepLink(o.deepLink) }
      },
    }
    return () => { delete window.__stationDemo }
  })

  const pick = (next: SectionId) => {
    if (stateRef.current !== "map") return
    idRef.current = next
    setId(next)
  }

  // ── Render ───────────────────────────────────────────────────────────────
  const st = { x: (ANCHOR.x + 0.5) * 150, y: (ANCHOR.y + 0.5) * 150 } // station in plane viewBox units (0..300)

  return (
    <>
      {/* Fake map (the live canvas stand-in), transformed only by the stub camera. */}
      <div aria-hidden="true" className="fixed inset-0 overflow-hidden" style={{ backgroundColor: COLORS.bg }}>
        <div
          ref={planeRef}
          className="absolute will-change-transform"
          style={{
            left: "-50%", top: "-50%", width: "200%", height: "200%",
            backgroundImage:
              "linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
            backgroundSize: "3.3333% 3.3333%",
          }}
        >
          <svg viewBox="0 0 300 300" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            {blocks.map((b, i) => (
              <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h}
                fill={b.tone > 0.8 ? COLORS.top : b.tone > 0.4 ? COLORS.sideA : COLORS.sideB}
                stroke="rgba(255,255,255,0.08)" strokeWidth={0.15} />
            ))}
            <polyline points={`0,${st.y + 40} ${st.x},${st.y} 300,${st.y - 30}`} fill="none" stroke={zone.accent} strokeWidth={0.9} opacity={0.85} />
            <rect x={st.x - 1.6} y={st.y - 1.6} width={3.2} height={3.2} fill="none" stroke={COLORS.entrance} strokeWidth={0.35} strokeDasharray="0.8 0.5" />
          </svg>
        </div>
        {/* Fake zone label slab: screen-aligned above the station, follows it during the dolly. */}
        <div ref={followRef} className="absolute h-0 w-0" style={{ left: `${ANCHOR.x * 100}%`, top: `${ANCHOR.y * 100}%` }}>
          <div className="absolute bottom-3 left-0 flex w-0 justify-center">
            <div
              ref={slabRef}
              className="whitespace-nowrap rounded-[4px] px-2.5 py-1.5 font-mono text-[12px] uppercase leading-none tracking-[0.08em]"
              style={{ backgroundColor: COLORS.slab, color: COLORS.ink }}
            >
              {zone.label}
            </div>
          </div>
        </div>
      </div>

      <StationLayer
        ref={layerRef}
        label={zone.label}
        initial="map"
        band={
          <button
            type="button"
            onClick={() => run("back")}
            className="absolute bottom-4 left-5 rounded-full border border-white/30 bg-black/70 px-4 py-2 font-mono text-[12px] text-[#EDEDED] hover:bg-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-white md:left-20"
          >
            ← Back to map
          </button>
        }
      >
        <div className="px-5 pb-24 pt-8 md:px-20 md:pt-10">
          <div data-station-row="" className="flex items-center gap-4">
            <RouteBullet letter={zone.letter} color={zone.accent} size={44} />
            <div>
              <h1 ref={h1Ref} tabIndex={-1} className="text-[48px] font-bold leading-none tracking-[-0.045em] text-[#EDEDED] outline-none md:text-[72px]">
                {zone.label}
              </h1>
              <p className="mt-2 font-mono text-[13px] text-[#7C828C]">{zone.subtitle}</p>
            </div>
          </div>
          <p data-station-row="" className="mt-8 font-mono text-[12px] text-[#7C828C]">
            Demo content: skeleton rows. The section bodies come from the pages lanes.
          </p>
          <ul className="mt-4">
            {ROWS.map((i) => (
              <li key={i} data-station-row="" className="flex items-center gap-6 border-t border-white/10 py-5">
                <span className="w-14 font-mono text-[12px] text-[#7C828C]">ROW {String(i + 1).padStart(2, "0")}</span>
                <span className="h-3 rounded-sm bg-white/15" style={{ width: `${30 + ((i * 37) % 45)}%` }} />
                <span className="h-3 rounded-sm bg-white/[0.07]" style={{ width: `${10 + ((i * 23) % 20)}%` }} />
              </li>
            ))}
          </ul>
        </div>
      </StationLayer>

      {/* Dev controls (not part of the transition). */}
      <aside className="fixed bottom-4 right-4 z-50 w-[300px] border border-white/15 bg-black/90 p-3 font-mono text-[12px] text-[#EDEDED]">
        <p className="mb-2 text-[#7C828C]">station dive · stub camera</p>
        <label className="mb-2 flex items-center justify-between gap-2">
          <span>station</span>
          <select
            value={id}
            disabled={state !== "map"}
            onChange={(e) => { if (isZone(e.target.value)) pick(e.target.value) }}
            className="border border-white/20 bg-black px-1 py-0.5"
          >
            {ZONES.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
          </select>
        </label>
        <div className="mb-2 grid grid-cols-4 gap-1">
          {(["dive", "fold", "back", "next"] as const).map((k) => (
            <button key={k} type="button" onClick={() => run(k)}
              className="border border-white/25 px-1 py-1 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
              {k}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={reducedMotion} onChange={(e) => { rmRef.current = e.target.checked; setReducedMotion(e.target.checked) }} />
          reduced motion (200 ms crossfade)
        </label>
        <label className="mb-2 flex items-center gap-2">
          <input type="checkbox" checked={deepLink} onChange={(e) => { deepRef.current = e.target.checked; setDeepLink(e.target.checked) }} />
          deep link (end state, no animation)
        </label>
        <dl className="grid grid-cols-[64px_1fr] gap-x-2 text-[11px] leading-[1.5]">
          <dt className="text-[#7C828C]">state</dt><dd>{state}</dd>
          <dt className="text-[#7C828C]">phase</dt><dd>{phase}</dd>
          <dt className="text-[#7C828C]">url</dt><dd>/dev/transition{url}</dd>
        </dl>
        <ol className="mt-2 border-t border-white/10 pt-2 text-[11px] leading-[1.5] text-[#7C828C]">
          {log.map((l, i) => <li key={i} className="truncate">{l}</li>)}
        </ol>
      </aside>
    </>
  )
}
