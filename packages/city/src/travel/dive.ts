// The station dive, camera half (lane S1, docs/TRANSITIONS-RUN.md §A). Pure maths and state: no
// three.js, no React, no time of its own. The master timeline (S2's buildStationTimeline, T4's
// travelTo) owns time and easing and calls setDivePose(id, { dive, band }) on every frame with the
// numbers it also writes to the DOM; CameraRig evaluates the pose in the next frame (stepDive).
//
//   DIVE   (dive 0 → 1) from the CURRENT camera (the trip's close street view if a trip just arrived,
//          else the map view) into the station: the zoom grows to TRANSITION.diveZoom × a
//          RIDE_VIEW.spanM-wide view, the pitch eases to TRANSITION.divePitch (−60°), the focus glides
//          (in screen space) onto the station at street level (y 0: since the city final run the street
//          layer rests on the subway slab, C4) and the station onto the viewport centre; the yaw is kept
//          (a dolly, not a turn).
//   FOLD   (band 0 → 1, dive 1) the station moves from the viewport centre to the centre of the page's
//          header band (the rect frameBand recorded). UNFOLD / UNDIVE are the same setter backwards.
//
//   Pose 0/0 returns the camera it was given, untouched: undive ends exactly where the dive began.
//   At dive 1 the camera depends only on the station (latched when the dive starts: its point and the
//   yaw), never on the live base camera, so the app can reset the trip (setTripPose 0/0/0) any time the
//   camera is fully dived (dived or folded) and nothing moves; UNDIVE then returns to the map.
//   Page → page (unfold → separate → ride → rejoin → dive → fold): a trip that starts while fully dived
//   "parks" the dive pose and separates from it (CameraRig blends from `park` instead of the map view).
//
//   getLabelRect  the zone's label slab on screen in the MAP pose (the map params CameraRig computes
//                 every frame before any ride or dive), so it is the undive target even while dived.
//                 slabRect() reads Lane E's zones/labelAnchor.ts (the slab exactly as drawn).
//   setRenderRegion  regionBox() turns the band rect into CityRenderer's scissor (travel/TripLayer.tsx);
//                 City caps the loop at DIVE_REGION_FPS and pauses it while the band is scrolled
//                 off-screen (regionMode).
import type { CityApi, DivePose, ProjectStation, ScreenRect, SectionId, SubwayData, TravelTarget } from "../types"
import { RIDE_STATIONS, TRANSITION, ZONES } from "../constants"
import { project } from "../projection"
import { RIDE_VIEW, angleDelta, camParams, type CamParams } from "./pose"
import { getTravelPath, parseTarget, type TravelIndex } from "./data"
import { zoneLabelAnchor, zoneLabelRect } from "../zones/labelAnchor"

const DEG = Math.PI / 180
const EPS = 1e-6

/** While a page is open the canvas renders the band region at most this often (TRANSITIONS-RUN §A PERF). */
export const DIVE_REGION_FPS = 30

// ── Lane E: the zone label slab ─────────────────────────────────────────────
// The zone label slab is Lane E's screen-space sign (zones/labelAnchor.ts): its anchor is the ZONES anchor
// at street level (no verticalScale), its rect a fixed CSS px offset from that point's projection, exactly
// what the scene draws (e-to-i.md #2). getLabelRect keeps the designed rect even when the scene nudges a
// colliding slab.

// ── Projection (CameraRig's orthographic camera, as pure maths) ─────────────
// CameraRig: quaternion from Euler(pitch, yaw, 0, "YXZ"), look = focus − right·ax/zoom + up·ay/zoom,
// r3f's ortho frustum ±width/2 × ±height/2 at `zoom`. So a world point P lands, in canvas CSS px
// (y down), at  x = W/2 + ax + zoom·(P − F)·right,  y = H/2 + ay − zoom·(P − F)·up.
// Identical to Vector3.project with that camera (docs/screens/s1/dive-check.mjs checks it against three).
export interface Basis { rx: number; ry: number; rz: number; ux: number; uy: number; uz: number }
export function basisOf(pitch: number, yaw: number, out: Basis): Basis {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw)
  out.rx = cy; out.ry = 0; out.rz = -sy
  out.ux = sy * sp; out.uy = cp; out.uz = cy * sp
  return out
}
const _b: Basis = { rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0 }

// Perspective map (decision 77, lane R4): the same CamParams stand for a perspective camera of vertical fov θ
// whose eye is D = H / (2 zoom tan(θ/2)) behind the look point. A point at view depth z_v (D at the focus
// plane) lands at  x = W/2 + f·(P − E)·right / z_v,  y = H/2 − f·(P − E)·up / z_v,  f = H / (2 tan(θ/2)),
// which is the orthographic formula above for every point ON the focus plane (and in the limit θ → 0).
let projectionFov = 0
/** CameraRig: the map's vertical fov in degrees (0 = orthographic). */
export function setProjectionFov(fovDeg: number) { projectionFov = fovDeg > 0 ? fovDeg : 0 }
export const getProjectionFov = () => projectionFov

/** World point → canvas CSS px (y down) under camera params `p` on a width × height canvas. */
export function projectPoint(p: Readonly<CamParams>, width: number, height: number, x: number, y: number, z: number, out: { x: number; y: number }) {
  const b = basisOf(p.pitch, p.yaw, _b)
  const dx = x - p.fx, dy = y - p.fy, dz = z - p.fz
  const along = dx * b.rx + dy * b.ry + dz * b.rz, up = dx * b.ux + dy * b.uy + dz * b.uz
  if (projectionFov <= 0) {
    out.x = width / 2 + p.ax + p.zoom * along
    out.y = height / 2 + p.ay - p.zoom * up
    return out
  }
  // Forward (−Z of the camera) and the eye: E = look − forward·D, look = F − right·ax/zoom + up·ay/zoom.
  const t = Math.tan((projectionFov * Math.PI) / 360)
  const D = height / (2 * p.zoom * t), f = height / (2 * t)
  const cp = Math.cos(p.pitch)
  const fx = -Math.sin(p.yaw) * cp, fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * cp
  // P − E = (P − F) + right·ax/zoom − up·ay/zoom + forward·D
  const xr = along + p.ax / p.zoom, yu = up - p.ay / p.zoom
  const zv = dx * fx + dy * fy + dz * fz + D
  const w = Math.max(1e-6, zv)
  out.x = width / 2 + f * xr / w
  out.y = height / 2 - f * yu / w
  return out
}

// ── State ───────────────────────────────────────────────────────────────────
interface Ref<T> { readonly current: T }
export interface DiveSources {
  subway: Ref<SubwayData | null>
  travel: Ref<TravelIndex | null>
  projects: Ref<readonly ProjectStation[] | null | undefined>
}

/** What the dive locks when it starts: the station's point and the yaw. Zoom and anchors follow the view. */
export interface DiveLatch {
  id: SectionId
  x: number; z: number        // the station on L1 (y = 0)
  yaw: number
  fromRide: boolean           // the ride's arrival point (a ride had just ended): fixed
  fixed: boolean              // false while the station comes from the ZONES fallback (data not loaded yet)
}

export interface DiveFrame {
  /** The dive (or a parked dive) shapes this frame. */
  active: boolean
}

/** What the dive needs from the trip (travel/pose.ts TripFrame): active, arrived (rejoined at the
 *  destination), and the trip camera, whose focus at arrival is the destination station. */
export interface TripArrival { active: boolean; arrived: boolean; cam: Readonly<CamParams> }

export interface DiveView {
  width: number; height: number   // canvas, CSS px
  rectWidth: number               // CameraRig framingRect width (the ride's zoom is rectWidth / RIDE_VIEW.spanM)
  phone: boolean
  left: number; top: number       // the canvas's offset in the viewport (getBoundingClientRect)
  vw: number; vh: number          // viewport, CSS px
}
export const diveView = (): DiveView => ({ width: 1, height: 1, rectWidth: 1, phone: false, left: 0, top: 0, vw: 1, vh: 1 })

/** Shared, mutable dive state: one per <City>. The CityApi setters write it; CameraRig / LayerRenderer read it. */
export interface DiveState {
  id: SectionId | null
  dive: number
  band: number
  /** frameBand: the page's header band (viewport px) and the canvas size it was measured at. */
  bandRect: ScreenRect | null
  bandAt: { width: number; height: number }
  latch: DiveLatch | null
  /** Page → page: the dived pose a new ride descends from (null outside that case). */
  park: CamParams | null
  /** setDiveStation: dive into this target's station when its section is the dive's (project:<slug>). */
  target: TravelTarget | null
  frame: DiveFrame
  /** setRenderRegion: the band (viewport px), the scrollY and canvas size when it was set. */
  region: ScreenRect | null
  regionScroll: number
  regionAt: { width: number; height: number }
  /** Published by CameraRig every frame: the MAP pose (before any ride or dive) and what was applied. */
  map: CamParams
  applied: CamParams
  mapValid: boolean
  width: number; height: number; gap: number
  /** The last trip frame ended at its arrival (rejoin 1): its point is the dive's station. */
  arrived: boolean
  arrival: { x: number; z: number }
  canvas: HTMLElement | null
  invalidate: (() => void) | null
  /** City's listener: the region was set or cleared (frameloop "demand" + 30 fps clock, or back to "always"). */
  onRegion: (() => void) | null
  sources: DiveSources
}

const nullRef = { current: null }
export function createDiveState(sources: Partial<DiveSources> = {}): DiveState {
  return {
    id: null, dive: 0, band: 0, bandRect: null, bandAt: { width: 0, height: 0 }, latch: null, park: null, target: null,
    frame: { active: false },
    region: null, regionScroll: 0, regionAt: { width: 0, height: 0 },
    map: camParams(), applied: camParams(), mapValid: false, width: 0, height: 0, gap: 0, arrived: false, arrival: { x: 0, z: 0 },
    canvas: null, invalidate: null, onRegion: null,
    sources: { subway: sources.subway ?? nullRef, travel: sources.travel ?? nullRef, projects: sources.projects ?? nullRef },
  }
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const finite01 = (v: number) => (Number.isFinite(v) ? clamp01(v) : 0)
const scrollY = () => (typeof window === "undefined" ? 0 : window.scrollY)

// ── CityApi setters (no tween, no timer: store, then ask for a frame) ───────
/** CityApi.setDivePose. Pose 0 drops the latch, so the next dive starts from the camera of that moment. */
export function setDivePose(s: DiveState, id: SectionId, pose: Readonly<DivePose>) {
  s.id = id
  s.dive = finite01(pose.dive)
  s.band = finite01(pose.band)
  if (s.dive <= 0) s.latch = null
  s.invalidate?.()
}

/** CityApi.frameBand: records the band; the timeline drives the reframing through setDivePose's `band`. */
export function frameBand(s: DiveState, _id: SectionId, rect: ScreenRect) {
  s.bandRect = { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  s.bandAt = { width: s.width, height: s.height }
  s.invalidate?.()
}

/** CityApi.setRenderRegion: scissor to the band (null = the full canvas). */
export function setRenderRegion(s: DiveState, rect: ScreenRect | null) {
  s.region = rect && rect.width > 0 && rect.height > 0 ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null
  s.regionScroll = scrollY()
  s.regionAt = { width: s.width, height: s.height }
  s.onRegion?.()
  s.invalidate?.()
}

/** Extra (docs/handoffs/s1-to-i.md #1): dive into a project's station (project:<slug>); null = the section's own. */
export function setDiveStation(s: DiveState, target: TravelTarget | null) {
  s.target = target
  if (s.latch && !s.latch.fromRide) s.latch.fixed = false // re-resolve on the next frame
  s.invalidate?.()
}

// ── The station ─────────────────────────────────────────────────────────────
/** The station a section's dive goes into, on L1. fixed = from the loaded data (not the ZONES fallback). */
export function stationFor(s: DiveState, id: SectionId): { x: number; z: number; fixed: boolean } | null {
  const subway = s.sources.subway.current, travel = s.sources.travel.current
  // 1. A project's station (setDiveStation "project:<slug>"): the end of the project-line leg from Union Sq.
  const t = s.target ? parseTarget(s.target) : null
  if (t?.slug && t.section === id) {
    const path = getTravelPath(travel, "projects", s.target!, { subway, projects: s.sources.projects.current })
    const end = path?.legs[path.legs.length - 1]?.points.at(-1)
    if (end) return { x: end[0], z: end[1], fixed: true }
    if (!travel || !subway) {
      const fb = zoneAnchor(id)
      return fb && { ...fb, fixed: false }
    }
  }
  // 2. The section's real GTFS station (RIDE_STATIONS, the same stop travel.json rides to).
  const stopId = RIDE_STATIONS[id]?.stopIds[0]
  const st = subway?.stations.find(x => x.id === stopId)
  if (st) return { x: st.x, z: st.y, fixed: true }
  const rs = travel?.data.stations.find(x => x.id === id)
  if (rs) return { x: rs.x, z: rs.z, fixed: true }
  // 3. Data not loaded yet: the zone anchor, re-resolved every frame until the data arrives.
  const fb = zoneAnchor(id)
  return fb && { ...fb, fixed: false }
}

function zoneAnchor(id: SectionId): { x: number; z: number } | null {
  const zone = ZONES.find(z => z.id === id)
  if (!zone) return null
  const [x, z] = project(zone.anchorLatLon[1], zone.anchorLatLon[0])
  return { x, z }
}

const rideArrived = (r: Readonly<TripArrival> | null) => !!r?.active && r.arrived

function latchDive(s: DiveState, id: SectionId, base: Readonly<CamParams>, ride: Readonly<TripArrival> | null): DiveLatch | null {
  if (rideArrived(ride)) return { id, x: base.fx, z: base.fz, yaw: base.yaw, fromRide: true, fixed: true }
  const st = stationFor(s, id)
  return st ? { id, x: st.x, z: st.z, yaw: base.yaw, fromRide: false, fixed: st.fixed } : null
}

// ── The pose ────────────────────────────────────────────────────────────────
/** The dive's reference zoom for this view (a RIDE_VIEW.spanM-wide view, T2's ride zoom): the dive ends at TRANSITION.diveZoom × it. */
export const diveZoomFor = (v: Readonly<DiveView>) =>
  TRANSITION.diveZoom * Math.max(1e-4, v.rectWidth / (v.phone ? RIDE_VIEW.spanMPhone : RIDE_VIEW.spanM))

/** Default header band (viewport px, scroll top 0): full width × TRANSITION.bandVh (bandVhPhone on phones). */
export function defaultBandRect(vw: number = typeof window === "undefined" ? 0 : window.innerWidth,
  vh: number = typeof window === "undefined" ? 0 : window.innerHeight): ScreenRect {
  const bandVh = vw < TRANSITION.phoneBreakpointPx ? TRANSITION.bandVhPhone : TRANSITION.bandVh
  return { x: 0, y: 0, width: vw, height: Math.round((vh * bandVh) / 100) }
}

/** A rect recorded at canvas size `at`, scaled to the canvas now (a resize after frameBand / setRenderRegion). */
function scaled(r: ScreenRect, at: { width: number; height: number }, width: number, height: number, out: ScreenRect): ScreenRect {
  const sx = at.width > 0 && width > 0 ? width / at.width : 1
  const sy = at.height > 0 && height > 0 ? height / at.height : 1
  out.x = r.x * sx; out.y = r.y * sy; out.width = r.width * sx; out.height = r.height * sy
  return out
}
const _band: ScreenRect = { x: 0, y: 0, width: 0, height: 0 }

/** The dive's end pose (dive 1) at band progress `band`, for latch `l`, into `out`. */
export function diveTarget(s: DiveState, l: Readonly<DiveLatch>, band: number, v: Readonly<DiveView>, out: CamParams): CamParams {
  out.fx = l.x; out.fy = 0; out.fz = l.z
  out.zoom = diveZoomFor(v)
  out.pitch = TRANSITION.divePitch * DEG
  out.yaw = l.yaw
  // band 0: the station at the viewport's centre; band 1: at the band's centre (anchor = px from the canvas centre).
  const a0x = v.vw / 2 - v.left - v.width / 2, a0y = v.vh / 2 - v.top - v.height / 2
  const b = s.bandRect ? scaled(s.bandRect, s.bandAt, v.width, v.height, _band) : defaultBandRect(v.vw, v.vh)
  const a1x = b.x + b.width / 2 - v.left - v.width / 2, a1y = b.y + b.height / 2 - v.top - v.height / 2
  out.ax = lerp(a0x, a1x, band)
  out.ay = lerp(a0y, a1y, band)
  return out
}

/**
 * base → target by d (already eased by the timeline). d 0 → base exactly, d 1 → target exactly.
 * The zoom grows geometrically; the focus is blended in screen space (as T2's blendRideCamera), so the
 * station's offset from the anchor shrinks steadily while the zoom grows, instead of racing off-screen.
 */
export function blendDive(base: Readonly<CamParams>, t: Readonly<CamParams>, d: number, out: CamParams): CamParams {
  if (d <= 0) { Object.assign(out, base); return out }
  if (d >= 1) { Object.assign(out, t); return out }
  out.zoom = Math.exp(lerp(Math.log(base.zoom), Math.log(t.zoom), d))
  const k = (1 - d) * (base.zoom / out.zoom)
  out.fx = t.fx - (t.fx - base.fx) * k
  out.fy = t.fy - (t.fy - base.fy) * k
  out.fz = t.fz - (t.fz - base.fz) * k
  out.pitch = lerp(base.pitch, t.pitch, d)
  out.yaw = base.yaw + angleDelta(t.yaw, base.yaw) * d
  out.ax = lerp(base.ax, t.ax, d)
  out.ay = lerp(base.ay, t.ay, d)
  return out
}

/** Whether CameraRig has to build a DiveView this frame (it reads the canvas rect only then). */
export const diveNeedsView = (s: DiveState) => s.dive > 0 || !!s.latch

const _t = camParams()

/**
 * One frame of the dive, called by CameraRig after the trip blend: `base` = the camera it would apply
 * without a dive (the map view, or the trip camera). Returns the params to apply (base itself when idle).
 */
export function stepDive(s: DiveState, base: Readonly<CamParams>, ride: Readonly<TripArrival> | null,
  view: Readonly<DiveView> | null, out: CamParams): Readonly<CamParams> {
  const f = s.frame
  const riding = !!ride?.active
  if (!riding) s.park = null
  s.arrived = rideArrived(ride)
  if (s.arrived) { s.arrival.x = ride!.cam.fx; s.arrival.z = ride!.cam.fz }

  // Page → page: a new trip is moving while the camera is fully dived. Park the dived pose (the trip
  // separates from it from the next frame on: CameraRig) and let the dive go; this frame shows the park.
  if (riding && !rideArrived(ride) && s.latch && s.dive >= 1 - EPS && view) {
    s.park = diveTarget(s, s.latch, s.band, view, camParams())
    s.latch = null; s.dive = 0; s.band = 0
    Object.assign(out, s.park)
    f.active = true
    return out
  }

  const d = s.dive
  if (d <= 0 || !s.id || !view) {
    s.latch = null
    f.active = !!s.park
    return base
  }
  if (!s.latch || s.latch.id !== s.id) s.latch = latchDive(s, s.id, base, ride)
  else if (!s.latch.fixed) {
    const st = stationFor(s, s.id)
    if (st) { s.latch.x = st.x; s.latch.z = st.z; s.latch.fixed = st.fixed }
  }
  if (!s.latch) { f.active = false; return base }

  diveTarget(s, s.latch, s.band, view, _t)
  blendDive(base, _t, d, out)
  f.active = true
  return out
}

/** CameraRig, every frame: the map pose (getLabelRect's undive target), what it applied, the canvas. */
export function publishCamera(s: DiveState, map: Readonly<CamParams>, applied: Readonly<CamParams>, width: number, height: number, gap: number, mapValid: boolean) {
  Object.assign(s.map, map)
  Object.assign(s.applied, applied)
  s.width = width; s.height = height; s.gap = gap
  s.mapValid = mapValid
}

// ── Screen rects ────────────────────────────────────────────────────────────
const _pt = { x: 0, y: 0 }
function canvasOffset(s: DiveState): { left: number; top: number } {
  const r = s.canvas?.getBoundingClientRect()
  return { left: r?.left ?? 0, top: r?.top ?? 0 }
}

const _anchor: [number, number, number] = [0, 0, 0]
/** The zone label slab's rect (canvas CSS px, y down) under params p, or null. Pure (no DOM). Lane E. */
export function slabRect(id: SectionId, p: Readonly<CamParams>, width: number, height: number, gap: number): ScreenRect | null {
  const a = zoneLabelAnchor(id, gap, _anchor)
  if (!a) return null
  projectPoint(p, width, height, a[0], a[1], a[2], _pt)
  return zoneLabelRect(id, _pt.x, _pt.y, width < TRANSITION.phoneBreakpointPx)
}

/** CityApi.getLabelRect: the slab in the MAP pose (viewport px), dived or not. null before the first fitted frame. */
export function labelRect(s: DiveState, id: SectionId): ScreenRect | null {
  if (!s.mapValid) return null
  const r = slabRect(id, s.map, s.width, s.height, s.gap)
  if (!r) return null
  const o = canvasOffset(s)
  r.x += o.left; r.y += o.top
  return r
}

/**
 * Extra (s1-to-i.md #1): where the dive will dolly into, on screen in the CURRENT camera, as a
 * TRANSITION.phoneDiveRadiusPx square (viewport px). After a trip that is the arrival station at the
 * centre of the close street view; from the map, the station. The DIVE clip grows from here when a trip
 * precedes it.
 */
export function stationRect(s: DiveState, id: SectionId): ScreenRect | null {
  if (!s.mapValid) return null
  const p = s.latch && s.latch.id === id ? s.latch : s.arrived ? s.arrival : stationFor(s, id)
  if (!p) return null
  projectPoint(s.applied, s.width, s.height, p.x, 0, p.z, _pt)
  const o = canvasOffset(s), r = TRANSITION.phoneDiveRadiusPx
  return { x: _pt.x + o.left - r / 2, y: _pt.y + o.top - r / 2, width: r, height: r }
}

// ── Render region ───────────────────────────────────────────────────────────
/** The band as LayerRenderer's scissor: canvas CSS px with a bottom-left origin (three's setScissor),
 *  plus the same box in drawing-buffer px (rounded as three rounds the scissor) for the L1 copy. */
export interface RegionBox {
  x: number; y: number; w: number; h: number
  bx: number; by: number; bw: number; bh: number
  visible: boolean
}
export const regionBoxOf = (): RegionBox => ({ x: 0, y: 0, w: 0, h: 0, bx: 0, by: 0, bw: 0, bh: 0, visible: false })

const _reg: ScreenRect = { x: 0, y: 0, width: 0, height: 0 }
/**
 * The region's live box. The band scrolls with the page while the canvas stays fixed, so the rect is
 * shifted by the scroll since setRenderRegion. Not clipped to the canvas: GL clips the scissor, and the
 * L1 copy keeps one texture size while the band scrolls. null = no region (full canvas).
 */
export function regionBox(s: DiveState, canvasRect: { left: number; top: number; width: number; height: number },
  scroll: number, pixelRatio: number, out: RegionBox): RegionBox | null {
  if (!s.region) return null
  const r = scaled(s.region, s.regionAt, canvasRect.width, canvasRect.height, _reg)
  const top = r.y - (scroll - s.regionScroll) - canvasRect.top
  const left = r.x - canvasRect.left
  out.w = r.width; out.h = r.height
  out.x = left; out.y = canvasRect.height - top - r.height
  out.bx = Math.round(out.x * pixelRatio); out.by = Math.round(out.y * pixelRatio)
  out.bw = Math.round(out.w * pixelRatio); out.bh = Math.round(out.h * pixelRatio)
  out.visible = out.bw > 0 && out.bh > 0 && top < canvasRect.height && top + r.height > 0 && left < canvasRect.width && left + r.width > 0
  return out
}

/** City's loop mode: "off" (no region: full canvas, always), "on" (band visible: demand + 30 fps), "hidden" (paused). */
export type RegionMode = "off" | "on" | "hidden"
export function regionMode(s: DiveState, vw: number, vh: number, scroll: number): RegionMode {
  const r = s.region
  if (!r) return "off"
  const top = r.y - (scroll - s.regionScroll)
  return top < vh && top + r.height > 0 && r.x < vw && r.x + r.width > 0 ? "on" : "hidden"
}

// ── App helpers ─────────────────────────────────────────────────────────────
/** Not in the frozen CityApi yet (s1-to-i.md #1); <City>'s ref object has them. */
export interface CityDiveExtras {
  getStationRect(id: SectionId): ScreenRect | null
  setDiveStation(target: TravelTarget | null): void
}
export function hasDiveExtras(api: unknown): api is CityApi & CityDiveExtras {
  const a = api as Partial<CityDiveExtras> | null
  return !!a && typeof a.getStationRect === "function" && typeof a.setDiveStation === "function"
}

/**
 * Deep link: the folded end state now, no animation (TRANSITIONS-RUN §A.6). Puts the camera straight
 * into { dive: 1, band: 1 } for `target`'s station, records the band and (by default) turns the band
 * region render on. "project:<slug>" dives into that project's station when the api has the extras.
 * Safe to call before the data has loaded: the camera settles on the real station once it has.
 */
export function deepLinkDive(api: Pick<CityApi, "setDivePose" | "frameBand" | "setRenderRegion">, target: TravelTarget,
  opts: { band?: ScreenRect; region?: boolean } = {}): SectionId | null {
  const t = parseTarget(target)
  if (!t) return null
  if (hasDiveExtras(api)) api.setDiveStation(t.slug ? target : null)
  const band = opts.band ?? defaultBandRect()
  api.frameBand(t.section, band).catch(() => {})
  api.setDivePose(t.section, { dive: 1, band: 1 })
  api.setRenderRegion(opts.region === false ? null : band)
  return t.section
}
