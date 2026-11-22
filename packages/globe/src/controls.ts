// Camera + interaction for <Globe> (G3; GLOBE-RUN.md INTERACTION, numbers in constants.ts
// CONTROLS and docs/GLOBE.md "G3"). No React and no allocation per frame: the scene calls
// update(dt) once per rendered frame and keeps requesting frames while it returns true;
// attach(canvas) adds the pointer / wheel / gesture listeners.
//
// What it does
// - Drag to rotate (the surface follows the pointer), with inertia after release (τ 0.16 s).
// - Zoom: pinch (two pointers, or Safari's gesture events), or ctrl/⌘ + wheel (macOS trackpad
//   pinches arrive as ctrl+wheel). A plain wheel is never taken: it scrolls the page.
//   Clamped to [1, 4.5]: the whole globe … about a city region.
// - Idle auto-rotate at 2°/s, after the intro (or right away without one); it stops for good on
//   the first interaction (drag, zoom, or any flight the app starts).
// - Flights (presets, stops): 1.1 s, ease [.76,0,.24,1]; long ones dip the zoom a little. A stop
//   flight also sweeps the lit part of the line to the new stop (legs after it stay at 30%).
// - Intro: the line draws leg by leg (0.25 s each) while the camera follows its head, then flies
//   to "now". Reduced motion: no intro, no flights, no spin, no inertia; every change is a cut.
//
// SCROLL RULE (phones, documented in docs/GLOBE.md): the canvas sets `touch-action: pan-y`, so
// the browser owns every vertical one-finger swipe (the page scrolls) and we never call
// preventDefault on a touch. A one-finger touch is classified after 8 px: it rotates the globe
// only if it started on the globe and moved mostly sideways (|dx| > 1.2·|dy|); otherwise it is
// ignored for the rest of the gesture (the browser scrolls and cancels the pointer). Once a
// sideways drag is claimed it may also tilt. Two fingers pinch-zoom the globe.
import { CONTROLS, VIEW_PRESETS, VIEW_PRESETS_WHOLE } from "./constants"
import { cubicBezier } from "./ease"
import type { GlobeStore } from "./store"
import type { GlobeControlsOptions, GlobeView } from "./types"

const D2R = Math.PI / 180
const R2D = 180 / Math.PI
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180
const flightEase = cubicBezier(...CONTROLS.ease)
const SAMPLES = 8

type View = Required<GlobeView>

interface Resolved {
  drag: boolean
  zoom: boolean
  autoRotate: number
  zoomMin: number
  zoomMax: number
  stopZoom: number
  anchor: { x: number; y: number } | null
  presets: GlobeControlsOptions["presets"]
}

function resolve(o: GlobeControlsOptions): Resolved {
  const [zMin, zMax] = o.zoomRange ?? [CONTROLS.zoomMin, CONTROLS.zoomMax]
  return {
    drag: o.drag ?? true,
    zoom: o.zoom ?? true,
    autoRotate: o.autoRotate === false ? 0 : (o.autoRotate ?? CONTROLS.autoRotateDegS),
    zoomMin: Math.max(0.1, zMin),
    zoomMax: Math.max(zMin, zMax),
    stopZoom: o.stopZoom ?? CONTROLS.stopZoom,
    anchor: o.anchor ?? null,
    presets: o.presets,
  }
}

interface Flight {
  from: View
  to: View
  dLon: number
  dip: number
  t: number
  dur: number
  sweep: boolean
  sweepFrom: number
  sweepTo: number
  done: () => void
}

interface Drag {
  id: number
  touch: boolean
  x0: number
  y0: number
  x: number
  y: number
  mode: "pending" | "drag" | "ignored"
  // last SAMPLES (time ms, cumulative lon, cumulative lat) for the release velocity
  ts: Float64Array
  lon: Float64Array
  lat: Float64Array
  n: number
  cumLon: number
  cumLat: number
}

type IntroPhase = "off" | "armed" | "draw" | "done"

export class GlobeControls {
  private opt: Resolved = resolve({})
  private enabled = false
  private interacted = false
  private flight: Flight | null = null
  private intro: IntroPhase = "off"
  private introPrepared = false
  private introT = 0
  private follow = true
  private autoAt = Infinity
  private clock = 0
  private vLat = 0
  private vLon = 0
  private zoomTarget: number | null = null
  private drag: Drag | null = null
  private pointers = new Map<number, { x: number; y: number }>()
  private pinch: { d0: number; z0: number } | null = null
  private gestureZ0 = 1
  private lastInteractCall = -1e9
  private pending: { index: number; zoom: number } | null = null
  /** ≥ CONTROLS.introVisible of the canvas is in view (set by the Globe's observer). */
  introVisible = false
  onInteract?: () => void

  constructor(private readonly store: GlobeStore) {}

  configure(options: boolean | GlobeControlsOptions | undefined): void {
    const on = !!options
    this.opt = resolve(typeof options === "object" ? options : {})
    if (on && !this.enabled && this.intro === "off") this.autoAt = this.clock + CONTROLS.autoRotateDelayS
    this.enabled = on
    if (!on) {
      this.finishFlight()
      this.vLat = this.vLon = 0
      this.zoomTarget = null
      this.drag = null
      this.pinch = null
      this.store.dragging = false
    }
    this.store.idleCursor = on && this.opt.drag ? "grab" : ""
    const el = this.store.canvas
    if (el && this.store.hover < 0 && !this.store.dragging) el.style.cursor = this.store.idleCursor
  }

  /** Arm the first-view intro (it waits for data and for the canvas to be in view). */
  armIntro(): void {
    if (this.intro !== "off") return
    this.intro = "armed"
    this.introPrepared = false
    this.follow = true
    this.store.drawProgress = 0
    this.autoAt = Infinity
  }

  get flying(): boolean {
    return !!this.flight
  }

  get busy(): boolean {
    return !!this.flight || this.intro === "draw" || this.vLat !== 0 || this.vLon !== 0 || this.zoomTarget !== null
  }

  // ── public actions (the handle) ─────────────────────────────────────────────────────────────

  flyTo(view: GlobeView, duration: number = CONTROLS.flightS): Promise<void> {
    this.userAction()
    return this.fly({ lat: view.lat, lon: view.lon, zoom: view.zoom ?? this.store.view.zoom }, duration, null)
  }

  flyToPreset(name: string, duration: number = CONTROLS.flightS): Promise<void> {
    const p = this.presets()[name]
    return p ? this.flyTo(p, duration) : Promise.resolve()
  }

  focusStop(index: number, duration: number = CONTROLS.flightS, zoom?: number): Promise<void> {
    const s = this.store
    if (index < 0 || index >= s.stopLat.length) return Promise.resolve()
    this.userAction()
    s.activeStop = index
    if (!this.ready()) {
      // Before the data / first frame (e.g. a chapter was active before the canvas mounted):
      // cut to it as soon as the globe can be framed.
      this.finishFlight()
      s.sweep = index
      this.pending = { index, zoom: zoom ?? this.opt.stopZoom }
      s.invalidate()
      return Promise.resolve()
    }
    this.pending = null
    const to = this.anchorView(s.stopLat[index] ?? 0, s.stopLon[index] ?? 0, zoom ?? this.opt.stopZoom)
    return this.fly(to, duration, index)
  }

  playIntro(): void {
    this.finishFlight()
    this.intro = "off"
    this.armIntro()
    this.store.invalidate()
  }

  stopAutoRotate(): void {
    this.interacted = true
  }

  // ── per frame ───────────────────────────────────────────────────────────────────────────────

  /** Advance by dt seconds (clamped, so a long pause off-screen resumes where it was). Returns
   *  true while something moves (the scene then requests another frame). */
  update(dtIn: number): boolean {
    const s = this.store
    const dt = clamp(dtIn, 0, 0.05)
    this.clock += dt
    const rm = s.reducedMotion
    let busy = false

    const pend = this.pending
    if (pend && this.ready()) {
      this.pending = null
      s.view = this.anchorView(s.stopLat[pend.index] ?? 0, s.stopLon[pend.index] ?? 0, pend.zoom)
    }

    // Intro: prepare the start view once the stops are known, then draw when in view.
    if (this.intro === "armed" && this.ready()) {
      if (rm) this.endIntroInstant()
      else {
        if (!this.introPrepared) {
          this.introPrepared = true
          const [lat0, lon0] = [s.stopLat[0] ?? 0, s.stopLon[0] ?? 0]
          s.view = this.anchorView(clamp(lat0, CONTROLS.introFollowLat[0], CONTROLS.introFollowLat[1]), lon0, 1)
          s.drawProgress = 0
        }
        if (this.introVisible && s.visible) {
          this.intro = "draw"
          this.introT = 0
        }
      }
    }
    if (this.intro === "draw") {
      if (rm) this.endIntroInstant()
      else {
        this.introT += dt
        const legs = Math.max(0, s.stopCount - 1)
        const p = this.introT / CONTROLS.introLegS
        if (p >= legs) {
          s.drawProgress = 1e9
          this.intro = "done"
          if (this.follow && s.nowIndex >= 0) {
            const to = this.anchorView(s.stopLat[s.nowIndex] ?? 0, s.stopLon[s.nowIndex] ?? 0, this.opt.stopZoom)
            void this.fly(to, CONTROLS.flightS, null)
            this.autoAt = this.clock + CONTROLS.flightS + CONTROLS.autoRotateDelayS
          }
        } else {
          s.drawProgress = p
          if (this.follow) this.followHead(p, dt)
        }
        busy = true
      }
    }

    // Flight.
    const f = this.flight
    if (f) {
      if (rm) f.t = f.dur
      else f.t += dt
      const k = f.dur > 0 ? clamp(f.t / f.dur, 0, 1) : 1
      const e = flightEase(k)
      const z = f.from.zoom + (f.to.zoom - f.from.zoom) * e
      s.view = {
        lat: f.from.lat + (f.to.lat - f.from.lat) * e,
        lon: wrap180(f.from.lon + f.dLon * e),
        zoom: Math.max(this.opt.zoomMin, z * (1 - f.dip * Math.sin(Math.PI * e))),
      }
      if (f.sweep) s.sweep = f.sweepFrom + (f.sweepTo - f.sweepFrom) * e
      if (k >= 1) this.finishFlight()
      busy = true
    }

    // Inertia.
    if (!this.drag && (this.vLat !== 0 || this.vLon !== 0)) {
      if (rm) this.vLat = this.vLon = 0
      else {
        s.view.lon = wrap180(s.view.lon + this.vLon * dt)
        s.view.lat = clamp(s.view.lat + this.vLat * dt, CONTROLS.latMin, CONTROLS.latMax)
        const k = Math.exp(-dt / CONTROLS.inertiaTauS)
        this.vLon *= k
        this.vLat *= k
        if (Math.hypot(this.vLon, this.vLat) < CONTROLS.inertiaMinDegS) this.vLat = this.vLon = 0
        busy = true
      }
    }

    // Wheel zoom eases toward its target.
    if (this.zoomTarget !== null) {
      const zt = this.zoomTarget
      if (rm) s.view.zoom = zt
      else s.view.zoom += (zt - s.view.zoom) * (1 - Math.exp(-dt / CONTROLS.zoomTauS))
      if (rm || Math.abs(zt - s.view.zoom) < 1e-3) {
        s.view.zoom = zt
        this.zoomTarget = null
      }
      busy = true
    }

    // Idle spin.
    if (
      this.enabled && this.opt.autoRotate > 0 && !this.interacted && !rm && !this.flight && !s.dragging &&
      this.intro !== "draw" && this.intro !== "armed" && this.clock >= this.autoAt
    ) {
      s.view.lon = wrap180(s.view.lon - this.opt.autoRotate * dt)
      busy = true
    }
    return busy
  }

  // ── DOM ─────────────────────────────────────────────────────────────────────────────────────

  attach(el: HTMLCanvasElement): () => void {
    const s = this.store
    const prevTouchAction = el.style.touchAction
    el.style.touchAction = "pan-y" // the SCROLL RULE above: vertical swipes stay the page's
    if (s.hover < 0) el.style.cursor = s.idleCursor

    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const pinchDist = () => {
      const [a, b] = [...this.pointers.values()]
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
    }

    const onDown = (e: PointerEvent) => {
      if (!this.enabled) return
      if (e.pointerType === "mouse" && e.button !== 0) return
      this.pointers.set(e.pointerId, local(e))
      this.vLat = this.vLon = 0 // a press stops the coast
      if (this.pointers.size === 2 && this.opt.zoom) {
        this.pinch = { d0: Math.max(10, pinchDist()), z0: this.zoomTarget ?? s.view.zoom }
        this.drag = null
        s.dragging = true
        return
      }
      if (this.pointers.size === 1 && this.opt.drag) {
        const p = this.pointers.get(e.pointerId)!
        this.drag = {
          id: e.pointerId, touch: e.pointerType !== "mouse", x0: p.x, y0: p.y, x: p.x, y: p.y, mode: "pending",
          ts: new Float64Array(SAMPLES), lon: new Float64Array(SAMPLES), lat: new Float64Array(SAMPLES), n: 0,
          cumLon: 0, cumLat: 0,
        }
      }
    }

    const onMove = (e: PointerEvent) => {
      if (!this.pointers.has(e.pointerId)) return
      const p = local(e)
      this.pointers.set(e.pointerId, p)
      if (this.pinch && this.pointers.size >= 2) {
        this.setZoom((this.pinch.z0 * pinchDist()) / this.pinch.d0, true)
        this.userInteract()
        return
      }
      const d = this.drag
      if (!d || d.id !== e.pointerId) return
      if (d.mode === "pending") {
        const dx = p.x - d.x0
        const dy = p.y - d.y0
        const dist = Math.hypot(dx, dy)
        if (d.touch) {
          if (dist < CONTROLS.slopTouchPx) return
          if (Math.abs(dx) <= CONTROLS.horizontalBias * Math.abs(dy)) {
            d.mode = "ignored" // vertical intent: the page scrolls, we never touch this gesture
            return
          }
        } else if (dist < CONTROLS.slopMousePx) return
        d.mode = "drag"
        s.dragging = true
        try { el.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
        el.style.cursor = "grabbing"
        this.finishFlight()
        this.zoomTarget = null
        this.userInteract()
      }
      if (d.mode !== "drag") return
      const R = s.baseRadiusPx * s.view.zoom
      const ddx = p.x - d.x
      const ddy = p.y - d.y
      d.x = p.x
      d.y = p.y
      if (R <= 0) return
      const dLon = -(ddx / R) * R2D
      const lat0 = s.view.lat
      s.view.lon = wrap180(s.view.lon + dLon)
      s.view.lat = clamp(lat0 + (ddy / R) * R2D, CONTROLS.latMin, CONTROLS.latMax)
      d.cumLon += dLon
      d.cumLat += s.view.lat - lat0
      const i = d.n % SAMPLES
      d.ts[i] = e.timeStamp
      d.lon[i] = d.cumLon
      d.lat[i] = d.cumLat
      d.n++
      s.invalidate()
    }

    const onUp = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId)
      if (this.pinch) {
        if (this.pointers.size < 2) {
          this.pinch = null
          this.drag = null // the finger left behind doesn't start a drag
          s.dragging = false
        }
        return
      }
      const d = this.drag
      if (!d || d.id !== e.pointerId) return
      this.drag = null
      if (d.mode !== "drag") return
      s.dragging = false
      try { el.releasePointerCapture(e.pointerId) } catch { /* not captured */ }
      el.style.cursor = s.hover >= 0 ? "pointer" : s.idleCursor
      if (e.type === "pointerup" && !s.reducedMotion && d.n >= 2) {
        const last = (d.n - 1) % SAMPLES
        const tLast = d.ts[last]!
        if (e.timeStamp - tLast <= CONTROLS.inertiaStaleMs) {
          let j = last
          for (let k = 1; k < Math.min(d.n, SAMPLES); k++) {
            const c = (d.n - 1 - k) % SAMPLES
            if (tLast - d.ts[c]! > CONTROLS.inertiaSampleMs) break
            j = c
          }
          const dtMs = tLast - d.ts[j]!
          if (dtMs > 8) {
            const max = 720
            this.vLon = clamp(((d.lon[last]! - d.lon[j]!) / dtMs) * 1000, -max, max)
            this.vLat = clamp(((d.lat[last]! - d.lat[j]!) / dtMs) * 1000, -max, max)
            if (Math.hypot(this.vLon, this.vLat) < CONTROLS.inertiaMinDegS * 4) this.vLat = this.vLon = 0
          }
        }
      }
      s.invalidate()
    }

    const onWheel = (e: WheelEvent) => {
      if (!this.enabled || !this.opt.zoom) return
      if (!e.ctrlKey && !e.metaKey) return // a plain wheel scrolls the page
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1
      const dy = clamp(e.deltaY * unit, -60, 60)
      this.setZoom((this.zoomTarget ?? s.view.zoom) * Math.exp(-dy * CONTROLS.wheelK), false)
      this.userInteract()
    }

    // Safari (macOS trackpad, iOS) pinches arrive as non-standard gesture events.
    type Gesture = Event & { scale?: number }
    const onGestureStart = (e: Gesture) => {
      if (!this.enabled || !this.opt.zoom || this.pointers.size >= 2) return
      e.preventDefault()
      this.gestureZ0 = s.view.zoom
    }
    const onGestureChange = (e: Gesture) => {
      if (!this.enabled || !this.opt.zoom || this.pointers.size >= 2) return
      e.preventDefault()
      this.setZoom(this.gestureZ0 * (e.scale ?? 1), true)
      this.userInteract()
    }

    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointermove", onMove)
    el.addEventListener("pointerup", onUp)
    el.addEventListener("pointercancel", onUp)
    el.addEventListener("wheel", onWheel, { passive: false })
    el.addEventListener("gesturestart", onGestureStart as EventListener)
    el.addEventListener("gesturechange", onGestureChange as EventListener)
    return () => {
      el.removeEventListener("pointerdown", onDown)
      el.removeEventListener("pointermove", onMove)
      el.removeEventListener("pointerup", onUp)
      el.removeEventListener("pointercancel", onUp)
      el.removeEventListener("wheel", onWheel)
      el.removeEventListener("gesturestart", onGestureStart as EventListener)
      el.removeEventListener("gesturechange", onGestureChange as EventListener)
      el.style.touchAction = prevTouchAction
      this.pointers.clear()
      this.drag = null
      this.pinch = null
      s.dragging = false
    }
  }

  // ── internals ───────────────────────────────────────────────────────────────────────────────

  private ready(): boolean {
    const s = this.store
    return s.stopCount > 1 && !!s.journey && s.width > 0 && s.baseRadiusPx > 0
  }

  private presets(): Record<string, GlobeView> {
    const p = this.opt.presets
    if (p && typeof p === "object") return p
    const kind = p ?? (this.store.framing.offsetY > 0.05 ? "crop" : "whole")
    return kind === "crop" ? VIEW_PRESETS : VIEW_PRESETS_WHOLE
  }

  /** A flight the app asked for (chips, strip, keys, chapters): ends the idle spin for good and
   *  hands the camera back from the intro's follow. Not reported through onInteract. */
  private userAction(): void {
    this.interacted = true
    this.pending = null
    if (this.intro === "armed") {
      this.intro = "done"
      this.store.drawProgress = 1e9
    }
    this.follow = false
  }

  /** A drag or zoom on the canvas. */
  private userInteract(): void {
    this.userAction()
    const now = performance.now()
    if (now - this.lastInteractCall > 300) {
      this.lastInteractCall = now
      this.onInteract?.()
    }
  }

  private setZoom(z: number, immediate: boolean): void {
    const s = this.store
    const zc = clamp(z, this.opt.zoomMin, this.opt.zoomMax)
    this.finishFlight()
    if (immediate || s.reducedMotion) {
      s.view.zoom = zc
      this.zoomTarget = null
    } else this.zoomTarget = zc
    s.invalidate()
  }

  private fly(target: View, duration: number, sweepTo: number | null): Promise<void> {
    const s = this.store
    this.finishFlight()
    this.vLat = this.vLon = 0
    this.zoomTarget = null
    const to: View = {
      lat: clamp(target.lat, CONTROLS.latMin, CONTROLS.latMax),
      lon: wrap180(target.lon),
      zoom: clamp(target.zoom, this.opt.zoomMin, this.opt.zoomMax),
    }
    const active = s.activeStop >= 0 ? s.activeStop : Math.max(0, s.stopCount - 1)
    const sweepFrom = s.sweep >= 0 ? s.sweep : active
    if (s.reducedMotion || duration <= 0) {
      s.view = to
      if (sweepTo !== null) s.sweep = sweepTo
      s.invalidate()
      return Promise.resolve()
    }
    const from: View = { ...s.view }
    // Angle between the two view centres, for the zoom dip of long flights.
    const a = from.lat * D2R
    const b = to.lat * D2R
    const cosD = Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos((to.lon - from.lon) * D2R)
    const span = Math.acos(clamp(cosD, -1, 1)) * R2D
    const dip = CONTROLS.flightDip *
      clamp((span - CONTROLS.flightDipFromDeg) / (CONTROLS.flightDipFullDeg - CONTROLS.flightDipFromDeg), 0, 1)
    return new Promise<void>((done) => {
      this.flight = {
        from, to, dLon: wrap180(to.lon - from.lon), dip, t: 0, dur: duration,
        sweep: sweepTo !== null, sweepFrom, sweepTo: sweepTo ?? sweepFrom, done,
      }
      s.invalidate()
    })
  }

  /** Ends the current flight where it is (or where it was going, if it just landed). */
  private finishFlight(): void {
    const f = this.flight
    if (!f) return
    this.flight = null
    if (f.sweep && f.t >= f.dur) this.store.sweep = f.sweepTo
    f.done()
  }

  private endIntroInstant(): void {
    const s = this.store
    this.intro = "done"
    s.drawProgress = 1e9
    if (this.follow && s.nowIndex >= 0) {
      s.view = this.anchorView(s.stopLat[s.nowIndex] ?? 0, s.stopLon[s.nowIndex] ?? 0, this.opt.stopZoom)
    }
    this.autoAt = this.clock + CONTROLS.autoRotateDelayS
    s.invalidate()
  }

  /** The camera follows the line's head (exponential smoothing), whole globe in view. */
  private followHead(progress: number, dt: number): void {
    const s = this.store
    const j = s.journey
    if (!j || j.legs.length === 0) return
    const k = Math.min(Math.floor(progress), j.legs.length - 1)
    const pts = j.legs[k]!.points
    const m = pts.length / 3
    if (m < 2) return
    const f = clamp(progress - k, 0, 1) * (m - 1)
    const i0 = Math.min(Math.floor(f), m - 2)
    const u = f - i0
    const x = pts[i0 * 3]! + (pts[i0 * 3 + 3]! - pts[i0 * 3]!) * u
    const y = pts[i0 * 3 + 1]! + (pts[i0 * 3 + 4]! - pts[i0 * 3 + 1]!) * u
    const z = pts[i0 * 3 + 2]! + (pts[i0 * 3 + 5]! - pts[i0 * 3 + 2]!) * u
    const r = Math.hypot(x, y, z) || 1
    const lat = clamp(Math.asin(y / r) * R2D, CONTROLS.introFollowLat[0], CONTROLS.introFollowLat[1])
    const lon = Math.atan2(x, z) * R2D
    const t = this.anchorView(lat, lon, 1)
    const a = 1 - Math.exp(-dt / CONTROLS.introFollowTauS)
    const v = s.view
    v.lat += (t.lat - v.lat) * a
    v.lon = wrap180(v.lon + wrap180(t.lon - v.lon) * a)
    v.zoom += (1 - v.zoom) * a
  }

  /**
   * The view centre that puts (lat, lon) on the anchor at this zoom (orthographic, exact).
   * The globe turns by Ry(−lon) then Rx(lat) (Globe.tsx), so a point at (φ, λ) lands on
   *   X = cos φ · sin d,   Y = sin φ · cos L − cos φ · cos d · sin L   (d = λ − Λ),
   * in sphere radii from the disc centre. Solve d from X, then L from Y = A·cos(L + δ).
   */
  private anchorView(lat: number, lon: number, zoom: number): View {
    const s = this.store
    const a = this.opt.anchor
    const R = s.baseRadiusPx * zoom
    if (!a || R <= 0 || s.width <= 0) return { lat: clamp(lat, CONTROLS.latMin, CONTROLS.latMax), lon, zoom }
    let X = (a.x * s.width - s.width / 2) / R
    let Y = (s.height / 2 + s.framing.offsetY * s.height - a.y * s.height) / R
    const r = Math.hypot(X, Y)
    if (r > 0.8) {
      X *= 0.8 / r
      Y *= 0.8 / r
    }
    const phi = lat * D2R
    const d = Math.asin(clamp(X / Math.max(1e-3, Math.cos(phi)), -0.99, 0.99))
    const c = Math.cos(phi) * Math.cos(d)
    const A = Math.hypot(Math.sin(phi), c)
    const delta = Math.atan2(c, Math.sin(phi))
    const q = Math.acos(clamp(Y / A, -1, 1))
    const front = (L: number) => Math.sin(phi) * Math.sin(L) + c * Math.cos(L)
    const L1 = q - delta
    const L2 = -q - delta
    const L0 = front(L1) >= front(L2) ? L1 : L2
    const L = Math.atan2(Math.sin(L0), Math.cos(L0))
    return { lat: clamp(L * R2D, CONTROLS.latMin, CONTROLS.latMax), lon: wrap180(lon - d * R2D), zoom }
  }
}
