import { useState } from "react"
import { LAYERS, VERTICAL } from "../constants"

// Dev / review URL params, read once on mount. URL values override <City> props.
//   ?gap=<n>   layer gap in scene units (clamped to LAYERS.gapMin..gapMax)
//   ?vs=<n>    vertical exaggeration (clamped to VERTICAL.min..max)
//   ?perf      draw-call / triangle / FPS overlay + window.__cityPerf
//   ?tune      Leva tuning panel (dev builds only; loaded on demand)
//   ?cam=lon,lat,zoom[,heightM]  start view for review close-ups: centre the framing rect
//              on that point (street level + heightM × verticalScale) at zoom × the default
export interface DevCam { lon: number; lat: number; zoom: number; heightM: number }
export interface DevParams {
  gap?: number
  vs?: number
  perf: boolean
  tune: boolean
  cam?: DevCam
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

function num(q: URLSearchParams, key: string): number | undefined {
  const raw = q.get(key)
  if (raw === null || raw.trim() === "") return undefined
  const v = Number(raw)
  return Number.isFinite(v) ? v : undefined
}

export function readDevParams(search: string): DevParams {
  const q = new URLSearchParams(search)
  const gap = num(q, "gap")
  const vs = num(q, "vs")
  return {
    gap: gap === undefined ? undefined : clamp(gap, LAYERS.gapMin, LAYERS.gapMax),
    vs: vs === undefined ? undefined : clamp(vs, VERTICAL.min, VERTICAL.max),
    perf: q.has("perf"),
    tune: q.has("tune"),
    cam: readCam(q.get("cam")),
  }
}

function readCam(raw: string | null): DevCam | undefined {
  if (!raw) return undefined
  const [lon, lat, zoom = 3, heightM = 0] = raw.split(",").map(Number)
  if (![lon, lat, zoom, heightM].every(Number.isFinite)) return undefined
  return { lon, lat, zoom: clamp(zoom, 0.25, 6), heightM }
}

// <City> is client-only (next/dynamic ssr:false), so reading location in the
// initializer is safe and avoids a first frame with the wrong gap.
export function useDevParams(): DevParams {
  const [params] = useState<DevParams>(() =>
    typeof window === "undefined" ? { perf: false, tune: false } : readDevParams(window.location.search)
  )
  return params
}
