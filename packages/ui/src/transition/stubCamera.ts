// Stub camera for the station dive (Lane S2). Lets the timeline run without Lane S1's real
// r3f camera (decision #10: no ride exists yet, S1 is blocked). It implements the same
// StationCamera interface S1 will implement, with a fake dolly on a CSS-3D "map" plane:
// zoom 1 → TRANSITION.diveZoom (geometric), pitch CAMERA.pitchDeg → TRANSITION.divePitch,
// the station pulled to the viewport centre, then to the band centre. Transform only.
import { CAMERA, TRANSITION } from "@dhruv/city/constants"
import type { DivePose, ScreenRect, SectionId, StationCamera } from "./types"

export type StubCameraCall = "getLabelRect" | "frameBand" | "setRenderRegion"

export interface StubCameraOptions {
  /** The fake map plane the dolly transforms. It should be twice the viewport, centred (inset −50%). */
  plane?: () => HTMLElement | null
  /** The fake label slab (screen-aligned, like a billboard). getLabelRect measures it. */
  slab?: (id: SectionId) => HTMLElement | null
  /** The element translated with the station (default: the slab itself). */
  follow?: (id: SectionId) => HTMLElement | null
  /** The station on screen in the map pose, in viewport px. Default: the viewport centre. */
  anchor?: () => { x: number; y: number }
  /** Every contract call, for a demo log. */
  onCall?: (name: StubCameraCall, detail: string) => void
}

export interface StubCamera extends StationCamera {
  readonly pose: Readonly<DivePose>
  readonly band: ScreenRect | null
  readonly renderRegion: ScreenRect | null
  /** The slab's rect in the MAP pose (the UNDIVE target), whatever the current pose. */
  mapRect(id: SectionId): ScreenRect | null
}

const FAKE_PERSPECTIVE_PX = 1400 // demo-only depth for the CSS plane

const fmt = (r: ScreenRect | null) => (r ? `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}×${Math.round(r.height)}` : "null")

export function createStubCamera(opts: StubCameraOptions = {}): StubCamera {
  let pose: DivePose = { dive: 0, band: 0 }
  let band: ScreenRect | null = null
  let region: ScreenRect | null = null
  let shift = { x: 0, y: 0 }

  const viewport = () => ({ W: window.innerWidth, H: window.innerHeight })
  const anchor = () => opts.anchor?.() ?? { x: viewport().W / 2, y: viewport().H / 2 }

  const apply = (id: SectionId) => {
    const { W, H } = viewport()
    const a = anchor()
    const bandRect = band ?? { x: 0, y: 0, width: W, height: (H * TRANSITION.bandVh) / 100 }
    const bandCentreY = bandRect.y + bandRect.height / 2
    shift = {
      x: (W / 2 - a.x) * pose.dive,
      y: (H / 2 - a.y) * pose.dive + (bandCentreY - H / 2) * pose.band,
    }
    const pitch = CAMERA.pitchDeg + (TRANSITION.divePitch - CAMERA.pitchDeg) * pose.dive
    const zoom = TRANSITION.diveZoom ** pose.dive
    const plane = opts.plane?.()
    if (plane) {
      // The plane is inset −50%, so the station sits at anchor + half a viewport in its own box.
      plane.style.transformOrigin = `${a.x + W / 2}px ${a.y + H / 2}px`
      plane.style.transform =
        `translate3d(${shift.x.toFixed(2)}px, ${shift.y.toFixed(2)}px, 0) ` +
        `perspective(${FAKE_PERSPECTIVE_PX}px) rotateX(${(90 + pitch).toFixed(3)}deg) scale(${zoom.toFixed(4)})`
    }
    const follower = opts.follow?.(id) ?? opts.slab?.(id)
    if (follower) follower.style.transform = `translate3d(${shift.x.toFixed(2)}px, ${shift.y.toFixed(2)}px, 0)`
  }

  const rectOf = (el: HTMLElement): ScreenRect => {
    const r = el.getBoundingClientRect()
    return { x: r.left, y: r.top, width: r.width, height: r.height }
  }

  return {
    get pose() { return pose },
    get band() { return band },
    get renderRegion() { return region },

    getLabelRect(id) {
      const el = opts.slab?.(id)
      const rect = el ? rectOf(el) : null
      opts.onCall?.("getLabelRect", `${id} → ${fmt(rect)}`)
      return rect
    },
    frameBand(id, rect) {
      // The timeline drives the band progress through setDivePose; this only records the target.
      band = rect
      opts.onCall?.("frameBand", `${id} → ${fmt(rect)}`)
      apply(id)
      return Promise.resolve()
    },
    setRenderRegion(rect) {
      region = rect
      opts.onCall?.("setRenderRegion", rect ? `${fmt(rect)} @30fps (stub)` : "null (full canvas)")
    },
    setDivePose(id, next) {
      pose = { dive: next.dive, band: next.band }
      apply(id)
    },
    mapRect(id) {
      const el = opts.slab?.(id)
      if (!el) return null
      const r = rectOf(el)
      return { x: r.x - shift.x, y: r.y - shift.y, width: r.width, height: r.height }
    },
  }
}
