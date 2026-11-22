// Shared per-city scene state between CityBuildings and LandmarkModels (part 6, PERF-RUN item 4).
//
// The iconic models now mount after the first frames (idle), so:
//   riseStart     the clock time the buildings' rise began; the models rise on the same clock
//                 (else they would rise later than the blocks around them)
//   modelsShown   the buildings keep drawing the boxes the models replace (aHidden) until the
//                 models are actually on screen, so there is never a hole
import type { CityData } from "../../loaders"

export interface SceneState { riseStart: number | null; modelsShown: boolean }

const states = new WeakMap<CityData, SceneState>()

export function sceneState(city: CityData): SceneState {
  let s = states.get(city)
  if (!s) { s = { riseStart: null, modelsShown: false }; states.set(city, s) }
  return s
}

/** Runs `fn` when the main thread is idle (requestIdleCallback; a timeout where it's missing, e.g. Safari). */
export function whenIdle(fn: () => void, timeoutMs: number): () => void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(fn, { timeout: timeoutMs })
    return () => w.cancelIdleCallback?.(id)
  }
  const id = window.setTimeout(fn, Math.min(timeoutMs, 200))
  return () => window.clearTimeout(id)
}
