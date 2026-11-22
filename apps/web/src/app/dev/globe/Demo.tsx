"use client"
// /dev/globe demo: the real <Globe> with a stop selector and view presets. Dev only (page.tsx
// 404s in production). The controls are a test harness, not the About page's UI (that's G4).
import dynamic from "next/dynamic"
import { useEffect, useRef, useState } from "react"
import { VIEW_PRESETS, type GlobeHandle, type GlobeQuality, type GlobeStop } from "@dhruv/globe"

export type DemoStop = GlobeStop

// The scene is client-only and lazy (CLAUDE.md gotchas).
const Globe = dynamic(() => import("@dhruv/globe").then((m) => m.Globe), { ssr: false })

declare global {
  interface Window { __globe?: GlobeHandle }
}

type PresetName = keyof typeof VIEW_PRESETS
const PRESETS = Object.keys(VIEW_PRESETS) as PresetName[]
const QUALITIES: GlobeQuality[] = ["auto", "high", "mobile", "low"]

const btn = "border border-[rgba(255,255,255,0.16)] px-2 py-1 font-mono text-[11px] uppercase tracking-[0.08em] text-[#7C828C] hover:text-[#EDEDED] aria-pressed:border-[#EDEDED] aria-pressed:text-[#EDEDED]"

interface Params { stop?: number; view: PresetName; crop: boolean; progress?: number; intro: boolean; rm?: boolean; quality: GlobeQuality; ctl: boolean }

function readParams(): Params {
  const q = new URLSearchParams(window.location.search)
  const num = (k: string) => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : undefined)
  const view = q.get("view")
  const quality = q.get("quality")
  return {
    stop: num("stop"),
    view: view && view in VIEW_PRESETS ? (view as PresetName) : "world",
    crop: q.get("crop") === "1",
    progress: num("progress"),
    intro: q.get("intro") === "1",
    rm: q.has("rm") ? q.get("rm") === "1" : undefined,
    quality: QUALITIES.includes(quality as GlobeQuality) ? (quality as GlobeQuality) : "auto",
    ctl: q.get("ctl") === "1",
  }
}

export function GlobeDemo({ stops }: { stops: DemoStop[] }) {
  const nowIndex = Math.max(0, stops.findIndex((s) => s.now))
  const [params, setParams] = useState<Params | null>(null)
  const [active, setActive] = useState(nowIndex)
  const [preset, setPreset] = useState<PresetName>("world")
  const [hover, setHover] = useState<number | null>(null)
  const handle = useRef<GlobeHandle>(null)
  const [handleReady, setHandleReady] = useState(false)

  useEffect(() => {
    const p = readParams()
    setParams(p)
    setPreset(p.view)
    if (p.stop && p.stop >= 1 && p.stop <= stops.length) setActive(p.stop - 1)
  }, [stops.length])

  // Shows (bottom-right) that the imperative handle reached the page through next/dynamic.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (handle.current) {
        window.__globe = handle.current // for scripted checks (click, hover, cursor lift)
        setHandleReady(true)
        window.clearInterval(id)
      }
    }, 200)
    return () => window.clearInterval(id)
  }, [])

  // intro=1: draw the line leg by leg through the handle (no React re-render per frame).
  // With ctl=1 the package's own intro (G3) runs instead.
  useEffect(() => {
    if (!params?.intro || params.rm || params.ctl) return
    const legs = stops.length - 1
    const t0 = performance.now()
    let raf = 0
    const tick = () => {
      const p = Math.min(legs, (performance.now() - t0) / 250)
      handle.current?.setDrawProgress(p)
      if (p < legs) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [params, stops.length])

  if (!params) return <main className="fixed inset-0 bg-[#050607]" />

  const framing = params.crop ? { radius: 0.62, offsetY: 0.3 } : undefined
  return (
    <main className="fixed inset-0 overflow-hidden bg-[#050607] text-[#EDEDED]">
      <section className={params.crop ? "absolute inset-x-0 bottom-[10vh] top-[18vh] overflow-hidden border-b border-[rgba(255,255,255,0.16)]" : "absolute inset-0"}>
        <Globe
          ref={handle}
          stops={stops}
          view={params.ctl ? undefined : VIEW_PRESETS[preset]}
          framing={framing}
          activeStop={active}
          drawProgress={params.intro && !params.ctl ? 0 : params.progress}
          quality={params.quality}
          reducedMotion={params.rm}
          controls={params.ctl ? (params.crop ? { anchor: { x: 0.4, y: 0.5 } } : true) : undefined}
          intro={params.ctl && params.intro}
          onStopClick={(i) => { setActive(i); if (params.ctl) void handle.current?.focusStop(i) }}
          onStopHover={setHover}
        />
      </section>
      <div className="absolute inset-x-0 top-0 flex flex-wrap items-center gap-1.5 p-3">
        <span className="mr-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[#7C828C]">/dev/globe</span>
        {stops.map((s, i) => (
          <button key={s.id} type="button" className={btn} aria-pressed={i === active} onClick={() => { setActive(i); if (params.ctl) void handle.current?.focusStop(i) }} title={s.name}>
            {String(i + 1).padStart(2, "0")}
          </button>
        ))}
        <span className="mx-1" />
        {PRESETS.map((p) => (
          <button key={p} type="button" className={btn} aria-pressed={p === preset} onClick={() => { setPreset(p); if (params.ctl) void handle.current?.flyToPreset(p) }}>
            {p}
          </button>
        ))}
      </div>
      <p className="absolute bottom-3 left-3 m-0 font-mono text-[11px] uppercase tracking-[0.08em] text-[#7C828C]">
        {String(active + 1).padStart(2, "0")} {stops[active]?.name}
        {hover !== null && hover !== active ? ` · hover ${String(hover + 1).padStart(2, "0")} ${stops[hover]?.name}` : ""}
      </p>
      <p className="absolute bottom-3 right-3 m-0 font-mono text-[11px] uppercase tracking-[0.08em] text-[#7C828C]">
        {preset} · {params.quality}{params.crop ? " · crop" : ""}{handleReady ? " · handle ok" : ""}
      </p>
    </main>
  )
}
