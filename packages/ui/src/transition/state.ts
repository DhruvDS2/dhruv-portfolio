// Resting states of the station layer, with no gsap (StationLayer imports this; the timeline
// builder adds gsap only where something animates). Lane S2.
import { TRANSITION } from "@dhruv/city/constants"
import { STATION_STYLE as S, bandRect } from "./style"
import type {
  DivePose, StationLayerElements, StationOverlayElements, StationPanelElements, StationState, TransitionPhase,
} from "./types"

/** Where the layer rests after each phase (S4: the state to retarget from after an interrupt). */
export const STATE_AFTER: Readonly<Record<TransitionPhase, StationState>> = {
  ride: "map", dive: "dived", fold: "folded", unfold: "dived", undive: "map",
}
export const STATE_BEFORE: Readonly<Record<TransitionPhase, StationState>> = {
  ride: "map", dive: "map", fold: "dived", unfold: "folded", undive: "dived",
}
export const POSE_OF: Readonly<Record<StationState, Readonly<DivePose>>> = {
  map: { dive: 0, band: 0 }, dived: { dive: 1, band: 0 }, folded: { dive: 1, band: 1 },
}

export const px = (n: number) => `${Math.round(n * 100) / 100}px`
export const num = (n: number) => String(Math.round(n * 10000) / 10000)

export function viewportOf(el: HTMLElement | null | undefined): { W: number; H: number } {
  const hasWindow = typeof window !== "undefined"
  const W = el?.clientWidth || (hasWindow ? window.innerWidth : 0)
  const H = el?.clientHeight || (hasWindow ? window.innerHeight : 0)
  return { W, H }
}

/** Band height in px: the in-flow window's real height when mounted, else TRANSITION's vh. */
export function bandHeightPx(win: HTMLElement | null | undefined, W: number, H: number): number {
  return win?.offsetHeight || bandRect(W, H).height
}

export function hideRow(row: HTMLElement) {
  row.style.transform = `translate3d(0, ${px(TRANSITION.rowRisePx)}, 0)`
  row.style.opacity = "0"
}
export function clearRow(row: HTMLElement) {
  row.style.transform = ""
  row.style.opacity = ""
}

/** The overlay at rest. Only "dived" shows it (full viewport, tint 25%, big centred name). */
export function applyOverlayState(els: StationOverlayElements, state: StationState, label?: string): void {
  if (label !== undefined && els.label.textContent !== label) els.label.textContent = label
  els.overlay.style.opacity = ""
  els.band.style.transform = ""
  els.counter.style.transform = ""
  els.label.style.transform = ""
  els.label.style.opacity = ""
  if (state === "dived") {
    els.overlay.style.visibility = "visible"
    els.clip.style.clipPath = "inset(0px 0px 0px 0px round 0px)"
    els.tint.style.opacity = num(S.tintTo)
  } else {
    els.overlay.style.visibility = "hidden"
    els.clip.style.clipPath = ""
    els.tint.style.opacity = ""
  }
}

/** The in-flow page at rest. "folded" clears every inline style, which is exactly the server HTML. */
export function applyPanelState(
  els: Partial<StationPanelElements>, state: StationState, rows: ArrayLike<HTMLElement> = [], viewportH?: number,
): void {
  if (els.page) els.page.style.opacity = ""
  const list = Array.from(rows)
  if (state === "folded") {
    if (els.panel) els.panel.style.transform = ""
    if (els.window) els.window.style.opacity = ""
    list.forEach(clearRow)
    return
  }
  const { W, H } = viewportOf(null)
  const h = viewportH ?? H
  if (els.panel) els.panel.style.transform = `translate3d(0, ${px(h - bandHeightPx(els.window, W, h))}, 0)`
  if (els.window) els.window.style.opacity = "0"
  list.forEach(hideRow)
}

export interface ApplyStateOptions {
  rows?: ArrayLike<HTMLElement>
  label?: string
}

/** Puts the whole layer in a resting state with no animation (deep links, reduced motion, interrupts). */
export function applyStationState(els: StationLayerElements, state: StationState, opts: ApplyStateOptions = {}): void {
  applyOverlayState(els, state, opts.label)
  applyPanelState(els, state, opts.rows, viewportOf(els.overlay).H)
}
