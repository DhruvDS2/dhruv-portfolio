"use client"
import { useRef, type RefObject } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { COLORS } from "../constants"

// ?perf overlay without a dependency (the orchestrator chose this over r3f-perf).
// <PerfProbe> lives inside the Canvas and reads renderer.info in useFrame (refs only);
// <PerfOverlay> is a plain DOM box outside the Canvas (never drei <Html>).
// Also publishes window.__cityPerf = { calls, triangles, fps } for the screenshot harness.

export interface CityPerf { calls: number; triangles: number; fps: number }
declare global {
  interface Window { __cityPerf?: CityPerf }
}

const SAMPLE_MS = 500

export function PerfProbe({ overlay }: { overlay: RefObject<HTMLDivElement | null> }) {
  const gl = useThree(s => s.gl)
  const acc = useRef({ t0: 0, frames: 0 })
  useFrame(() => {
    // renderer.info auto-resets at the start of each render, so before this frame's
    // render it still holds the previous frame's totals.
    const { calls, triangles } = gl.info.render
    const now = performance.now()
    const a = acc.current
    if (!a.t0) a.t0 = now
    a.frames++
    const dt = now - a.t0
    if (dt < SAMPLE_MS) return
    const fps = Math.round((a.frames * 1000) / dt)
    a.t0 = now
    a.frames = 0
    window.__cityPerf = { calls, triangles, fps }
    const el = overlay.current
    if (el) el.textContent = `${calls} calls · ${(triangles / 1000).toFixed(0)}k tris · ${fps} fps`
  })
  return null
}

export function PerfOverlay({ overlay }: { overlay: RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={overlay}
      aria-hidden
      data-city-perf
      style={{
        position: "absolute", right: 24, bottom: 72, zIndex: 20, pointerEvents: "none",
        padding: "6px 10px", border: "1px solid #2A2E35", borderRadius: 4,
        background: "rgba(5,6,7,0.85)", color: COLORS.ink,
        font: "500 11px/1.4 'JetBrains Mono', ui-monospace, monospace", letterSpacing: "0.02em",
        whiteSpace: "pre",
      }}
    >
      perf…
    </div>
  )
}
