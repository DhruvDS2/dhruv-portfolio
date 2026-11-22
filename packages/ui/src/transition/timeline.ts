// buildStationTimeline: ONE gsap timeline for the station dive (docs/TRANSITIONS-RUN.md §A,
// docs/TRANSITIONS.md). Lane S2.
//
// Each phase is a single gsap tween of a progress proxy. Its setter writes the DOM (clip-path,
// transform, opacity only) AND calls camera.setDivePose with the same eased number in the same
// frame, so the camera and the page layer cannot drift apart. Because the work happens in
// setters, not callbacks, the timeline is seek-safe: seek/progress/reverse render every frame.
// Phase callbacks (onPhase, frameBand, setRenderRegion) are timeline .call()s.
// gsap is passed in (options.gsap), never imported at runtime here: @dhruv/ui has no
// "sideEffects": false, so a static import would ship gsap to every page using the barrel.
import type { gsap } from "gsap"
import { TRANSITION } from "@dhruv/city/constants"
import { clamp01, easeInOut, easeOut, smoothstep } from "./ease"
import { STATION_STYLE as S, bandRect, centreRect } from "./style"
import {
  POSE_OF, STATE_AFTER, STATE_BEFORE, applyStationState, bandHeightPx, clearRow, hideRow, num, px, viewportOf,
} from "./state"
import type {
  BuildStationOptions, DivePose, PhaseEdge, ScreenRect, SectionId, StationCamera, StationLayerElements,
  StationState, TransitionPhase,
} from "./types"

// ── Sequences ──────────────────────────────────────────────────────────────
export const ENTER = ["dive", "fold"] as const satisfies readonly TransitionPhase[]
export const BACK = ["unfold", "undive"] as const satisfies readonly TransitionPhase[]
export const PAGE_TO_PAGE = ["unfold", "ride", "dive", "fold"] as const satisfies readonly TransitionPhase[]

/** Seconds per phase, straight from TRANSITION (the ride's length comes from options.ride). */
export const PHASE_DURATION: Readonly<Record<TransitionPhase, number>> = {
  ride: 0, dive: TRANSITION.dive, fold: TRANSITION.fold, unfold: TRANSITION.unfold, undive: TRANSITION.undive,
}

// Row stagger, derived from TRANSITION only (see STATION_STYLE.rowsAt).
const ROWS_START = TRANSITION.fold * S.rowsAt
const ROW_DURATION = TRANSITION.fold * (1 - S.rowsAt)
const rowsTail = (count: number) => Math.max(0, ROWS_START + ROW_DURATION + (Math.max(1, count) - 1) * TRANSITION.stagger - TRANSITION.fold)

// ── Small helpers ──────────────────────────────────────────────────────────
type Source<T> = T | (() => T)
const read = <T,>(src: Source<T>): T => (typeof src === "function" ? (src as () => T)() : src)
const viewport = (els: StationLayerElements | null) => viewportOf(els?.overlay)
const bandPx = (els: StationLayerElements | null, W: number, H: number) => bandHeightPx(els?.window, W, H)

function setPose(camera: StationCamera, id: SectionId, pose: DivePose, dive: number, band: number) {
  pose.dive = dive
  pose.band = band
  camera.setDivePose(id, { dive, band })
}

/** Rows, resolved lazily and cached once non-empty (a page that mounts at FOLD start still staggers). */
function rowSource(src: BuildStationOptions["rows"]) {
  let cached: HTMLElement[] | null = null
  return (): HTMLElement[] => {
    if (cached) return cached
    if (!src) return []
    const list = Array.from(read(src))
    if (list.length) cached = list
    return list
  }
}

// ── Phase drivers ──────────────────────────────────────────────────────────
interface DriverCtx {
  layer: () => StationLayerElements | null
  camera: StationCamera
  pose: DivePose
}

/** DIVE (dir "in", p 0→1) and UNDIVE (dir "out", p 1→0): clip growth, label scale-up, tint, dolly. */
function diveDriver(ctx: DriverCtx, id: SectionId, dir: "in" | "out", rectSrc: () => ScreenRect | null, label?: string,
  radiusFrom: number = S.radiusFrom) {
  let geo: { r: ScreenRect; W: number; H: number; s0: number; dx0: number; dy0: number } | null = null
  let p = dir === "in" ? 0 : 1

  const measure = (els: StationLayerElements) => {
    if (label !== undefined && els.label.textContent !== label) els.label.textContent = label
    els.band.style.transform = ""
    els.counter.style.transform = ""
    els.label.style.transform = "none"
    const { W, H } = viewport(els)
    const r = rectSrc() ?? centreRect(W, H)
    const lw = els.label.offsetWidth || 1
    const lh = els.label.offsetHeight || 1
    const s0 = Math.max(0.01, Math.min((r.width * S.labelFit[0]) / lw, (r.height * S.labelFit[1]) / lh))
    const cx = els.label.offsetLeft + lw / 2
    const cy = els.label.offsetTop + lh / 2
    if (dir === "in") {
      // Arriving from the map: the page (if mounted) waits below the viewport.
      const hiddenY = H - bandPx(els, W, H)
      if (els.panel) els.panel.style.transform = `translate3d(0, ${px(hiddenY)}, 0)`
      if (els.window) els.window.style.opacity = "0"
      if (els.page) els.page.style.opacity = ""
    }
    return { r, W, H, s0, dx0: r.x + r.width / 2 - cx, dy0: r.y + r.height / 2 - cy }
  }

  return {
    get p() { return p },
    set p(v: number) {
      p = v
      setPose(ctx.camera, id, ctx.pose, v, 0)
      const els = ctx.layer()
      if (!els) return
      geo ??= measure(els)
      const { r, W, H, s0, dx0, dy0 } = geo
      const q = 1 - v
      const top = Math.max(0, r.y) * q
      const left = Math.max(0, r.x) * q
      const right = Math.max(0, W - r.x - r.width) * q
      const bottom = Math.max(0, H - r.y - r.height) * q
      const radius = radiusFrom + (S.radiusTo - radiusFrom) * v
      els.overlay.style.visibility = dir === "out" && v <= 0 ? "hidden" : "visible"
      els.overlay.style.opacity = ""
      els.clip.style.clipPath = `inset(${px(top)} ${px(right)} ${px(bottom)} ${px(left)} round ${px(radius)})`
      els.tint.style.opacity = num(S.tintFrom + (S.tintTo - S.tintFrom) * v)
      els.label.style.opacity = ""
      els.label.style.transform = `translate3d(${px(dx0 * q)}, ${px(dy0 * q)}, 0) scale(${num(s0 + (1 - s0) * v)})`
    },
  }
}

/**
 * FOLD (dir "in": t is linear seconds 0 → fold + row tail; the band uses easeInOut over the
 * first TRANSITION.fold, the rows run off the same clock) and UNFOLD (dir "out": p 1→0, eased).
 */
function foldDriver(ctx: DriverCtx, id: SectionId, dir: "in" | "out", rows: () => HTMLElement[]) {
  let slots: { row: HTMLElement; slot: number }[] | null = null
  let value = dir === "in" ? 0 : 1

  const placeRows = (els: StationLayerElements, list: HTMLElement[], H: number, band: number) => {
    // Only rows that land inside the first screen stagger; the rest are placed at once.
    const panelTop = els.panel?.getBoundingClientRect().top ?? 0
    let n = 0
    return list.map((row) => {
      const landsAt = els.panel ? band + (row.getBoundingClientRect().top - panelTop) : 0
      const inView = landsAt < H
      return { row, slot: inView ? Math.min(n++, S.maxStaggerRows - 1) : -1 }
    })
  }

  const renderBand = (els: StationLayerElements, p: number, H: number, band: number) => {
    const sc = 1 - p * (1 - band / H)
    els.overlay.style.visibility = p >= 1 ? "hidden" : "visible"
    els.overlay.style.opacity = ""
    els.clip.style.clipPath = "inset(0px 0px 0px 0px round 0px)"
    els.band.style.transform = `scaleY(${num(sc)})`
    els.counter.style.transform = `scaleY(${num(1 / sc)})`
    els.tint.style.opacity = num(S.tintTo * (1 - p))
    els.label.style.transform = "none"
    els.label.style.opacity = num(1 - smoothstep(S.labelFade[0], S.labelFade[1], p))
    if (els.page) els.page.style.opacity = ""
    if (els.panel) els.panel.style.transform = p >= 1 ? "" : `translate3d(0, ${px((1 - p) * (H - band))}, 0)`
    if (els.window) els.window.style.opacity = p >= 1 ? "" : num(smoothstep(S.windowFade[0], S.windowFade[1], p))
  }

  return {
    get v() { return value },
    set v(next: number) {
      value = next
      const p = dir === "in" ? easeInOut(clamp01(next / TRANSITION.fold)) : next
      setPose(ctx.camera, id, ctx.pose, 1, p)
      const els = ctx.layer()
      if (!els) return
      const { W, H } = viewport(els)
      const band = bandPx(els, W, H)
      renderBand(els, p, H, band)

      if (dir === "in") {
        if (!slots) {
          const list = rows()
          if (list.length) slots = placeRows(els, list, H, band)
        }
        if (slots) {
          for (const { row, slot } of slots) {
            if (slot < 0) { clearRow(row); continue }
            const e = easeOut(clamp01((next - ROWS_START - slot * TRANSITION.stagger) / ROW_DURATION))
            if (e >= 1) { clearRow(row); continue }
            row.style.transform = `translate3d(0, ${px(TRANSITION.rowRisePx * (1 - e))}, 0)`
            row.style.opacity = num(e)
          }
        }
      } else if (p <= 0) {
        rows().forEach(hideRow) // back at the map: rows wait hidden for the next FOLD
      }
    },
  }
}

// ── The builder ────────────────────────────────────────────────────────────
/**
 * Builds the station timeline. Labels: "<phase>" at each phase start and "<phase>:end" at its
 * end. onPhase(phase, "start" | "end") fires at those labels: the page shell updates the URL on
 * ("fold", "start") and moves focus to the h1 on ("fold", "end").
 */
export function buildStationTimeline(opts: BuildStationOptions): gsap.core.Timeline {
  const seq: readonly TransitionPhase[] = typeof opts.phase === "string" ? [opts.phase] : opts.phase
  const tl = opts.gsap.timeline({ paused: opts.paused ?? false })
  if (!seq.length) return tl

  const { camera } = opts
  const layer = () => read(opts.layer)
  const rows = rowSource(opts.rows)
  const pose: DivePose = { ...POSE_OF[STATE_BEFORE[seq[0]!]] }
  const ctx: DriverCtx = { layer, camera, pose }
  const idOf = (ph: TransitionPhase): SectionId => (ph === "unfold" || ph === "undive" ? opts.fromId ?? opts.id : opts.id)
  const rectSrc = (forId: SectionId) => () => {
    const given = opts.fromRect === undefined ? null : read(opts.fromRect)
    return given ?? camera.getLabelRect(forId)
  }
  const fire = (ph: TransitionPhase, edge: PhaseEdge) => opts.onPhase?.(ph, edge)
  const currentBand = (): ScreenRect => {
    const els = layer()
    const { W, H } = viewport(els)
    return bandRect(W, H, bandPx(els, W, H))
  }
  const first = seq[0]!
  const last = seq[seq.length - 1]!

  // Deep link: the end state now, no animation; callbacks fire from the timeline at time 0.
  if (opts.deepLink) {
    const end = STATE_AFTER[last]
    const settle = () => {
      const target = POSE_OF[end]
      setPose(camera, opts.id, pose, target.dive, target.band)
      const els = layer()
      if (els) applyStationState(els, end, { rows: rows(), label: opts.label })
    }
    settle()
    if (end === "folded") camera.frameBand(opts.id, currentBand()).catch(() => {})
    camera.setRenderRegion(end === "folded" ? currentBand() : null)
    for (const ph of seq) {
      tl.addLabel(ph, 0)
      tl.call(fire, [ph, "start"], 0)
      tl.addLabel(`${ph}:end`, 0)
      tl.call(fire, [ph, "end"], 0)
    }
    tl.call(settle, [], 0) // re-applies once a late-mounting page exists
    return tl
  }

  // Reduced motion: one TRANSITION.reducedMotionFade crossfade, the camera cuts.
  if (opts.reducedMotion) {
    const start = STATE_BEFORE[first]
    const end = STATE_AFTER[last]
    const fade = TRANSITION.reducedMotionFade
    const target = POSE_OF[end]
    let fNow = 0
    const proxy = {
      get v() { return fNow },
      set v(f: number) {
        fNow = f
        setPose(camera, end === "map" ? idOf(last) : opts.id, pose, target.dive, target.band)
        const els = layer()
        if (!els) return
        const list = rows()
        if (end === "map") {
          // Fade the visible layer out over the map, then rest at "map".
          if (f < 1) {
            applyStationState(els, start, { rows: list })
            const out = start === "folded" ? els.page : els.overlay
            if (out) out.style.opacity = num(1 - f)
          } else applyStationState(els, "map", { rows: list })
        } else {
          applyStationState(els, end, { rows: list, label: opts.label })
          const into = end === "folded" ? els.page : els.overlay
          if (into) into.style.opacity = f < 1 ? num(f) : ""
        }
      },
    }
    seq.forEach((ph) => {
      tl.addLabel(ph, 0)
      tl.call(fire, [ph, "start"], 0)
      if (ph !== last) {
        tl.addLabel(`${ph}:end`, 0)
        tl.call(fire, [ph, "end"], 0)
      }
    })
    if (start === "folded") tl.call(() => camera.setRenderRegion(null), [], 0)
    if (end === "folded") tl.call(() => { camera.frameBand(opts.id, currentBand()).catch(() => {}) }, [], 0)
    tl.fromTo(proxy, { v: 0 }, { v: 1, duration: fade, ease: "none", immediateRender: false, lazy: false }, 0)
    if (end === "folded") tl.call(() => camera.setRenderRegion(currentBand()), [], fade)
    tl.addLabel(`${last}:end`, fade)
    tl.call(fire, [last, "end"], fade)
    return tl
  }

  // Animated sequence.
  let at = 0
  for (const ph of seq) {
    const id = idOf(ph)
    tl.addLabel(ph, at)
    tl.call(fire, [ph, "start"], at)
    let dur = PHASE_DURATION[ph]

    if (ph === "ride") {
      if (opts.ride) {
        tl.add(opts.ride, at)
        dur = opts.ride.totalDuration()
      }
    } else if (ph === "dive" || ph === "undive") {
      const dir = ph === "dive" ? "in" : "out"
      const d = diveDriver(ctx, id, dir, rectSrc(id), ph === "dive" ? opts.label : undefined, opts.fromRadiusPx)
      tl.fromTo(d, { p: dir === "in" ? 0 : 1 }, { p: dir === "in" ? 1 : 0, duration: dur, ease: easeInOut, immediateRender: false, lazy: false }, at)
    } else if (ph === "fold") {
      const d = foldDriver(ctx, id, "in", rowSource(opts.rows)) // its own cache (t4-to-i #3b)
      const count = Array.isArray(opts.rows) ? Math.min(opts.rows.length, S.maxStaggerRows) : S.maxStaggerRows
      const total = TRANSITION.fold + rowsTail(count)
      tl.call(() => { camera.frameBand(id, currentBand()).catch(() => {}) }, [], at)
      tl.fromTo(d, { v: 0 }, { v: total, duration: total, ease: "none", immediateRender: false, lazy: false }, at)
      tl.call(() => camera.setRenderRegion(currentBand()), [], at + dur)
    } else {
      // unfold
      const d = foldDriver(ctx, id, "out", rowSource(opts.rows))
      tl.call(() => camera.setRenderRegion(null), [], at)
      tl.fromTo(d, { v: 1 }, { v: 0, duration: dur, ease: easeInOut, immediateRender: false, lazy: false }, at)
    }

    at += dur
    tl.addLabel(`${ph}:end`, at)
    tl.call(fire, [ph, "end"], at)
  }
  return tl
}

// ── Helpers for the orchestrator (S4) ──────────────────────────────────────
/** The phases from one resting state to another (after an interrupt, retarget from STATE_AFTER). */
export function sequenceTo(from: StationState, to: StationState): TransitionPhase[] {
  const order: StationState[] = ["map", "dived", "folded"]
  const a = order.indexOf(from)
  const b = order.indexOf(to)
  if (a < b) return (["dive", "fold"] as const).slice(a, b)
  if (a > b) return (["undive", "unfold"] as const).slice(b, a).reverse()
  return []
}

/** The phase the playhead is in (null before the first or after the last). */
export function phaseAt(tl: gsap.core.Timeline, time: number = tl.time()): TransitionPhase | null {
  let found: TransitionPhase | null = null
  for (const [name, start] of Object.entries(tl.labels)) {
    if (name.endsWith(":end")) continue
    const end = tl.labels[`${name}:end`]
    if (end !== undefined && start <= time && time < end) found = name as TransitionPhase
  }
  return found
}

/**
 * Interrupts: jump to the end of the current phase (firing its callbacks, e.g. the URL update),
 * pause, and return the state the layer now rests in, to retarget from.
 */
export function finishPhase(tl: gsap.core.Timeline): StationState | null {
  const ph = phaseAt(tl)
  if (!ph) {
    tl.progress(1, false).pause()
    return null
  }
  tl.seek(`${ph}:end`, false).pause()
  return STATE_AFTER[ph]
}
