// travelTo: THE navigation function (lane T4; docs/RIDE-RUN.md, docs/TRANSITIONS-RUN.md §A–B,
// decisions.md #19). Every navigation between "/" and the section pages runs on ONE gsap master timeline
// that drives the r3f camera and scene (CityApi pose setters, no camera tweens), the page DOM and the URL.
//
// ── REALISM RUN navigation (lane R4, decision 68; NAV.mode "platform", the default) ──────────────────
//   map → page       DIVE → STAIRS → REVEAL: ONE eased camera move (setPlatformPose, NAV.toPlatform dive 1.2 +
//                    stairs 1.1 s, split at s1 = dive / (dive + stairs)): the map dives to the section's street
//                    entrance, goes down the stairs and onto the platform; "/"'s copy fades over the first 30%;
//                    URL at STAIRS start; the page (#content) fades in (REVEAL 0.35 s; held ≤ HOLD_MS for the
//                    route); focus at REVEAL end (FOLD_END_EVENT → the h1).
//   page → page      ARRIVE → DOORS → DOORCLIP: the train pulls in (setTrainPose arrive, linear time: the
//                    braking curve is in the scene) while the page fades; the doors open (eased); URL at
//                    DOORCLIP start (held for the route); the next platform grows out of the door (the canvas
//                    draws its view inside the rect: setPlatformClip; #content's clip-path is the same rect:
//                    S2's clip maths, growRect / growInset); the camera is then on the new platform.
//   same platform    CONCEAL → REVEAL (e.g. /projects ↔ /projects/<slug>, both at 14 St-Union Sq).
//   page → map       CONCEAL → EXIT-STAIRS → PULLOUT: the page fades, then ONE eased move back up the stairs and
//                    out to the overview (NAV.exit 0.9 + 1.1 s); URL "/" at PULLOUT start; "/" fades back in
//                    over the last half. Pose 0/0 is the map exactly.
//   phones           every duration × NAV.phoneScale.
//   interrupts       a new destination during a camera move retargets from where the camera IS (no jump):
//                    back out along the same path, then down to the new one; during CONCEAL / REVEAL / the
//                    train, the segment finishes first (S4's rule), then the new trip starts from there.
//   reduced motion   no camera flight: a TRANSITION.reducedMotionFade (0.2 s) crossfade, the camera cuts.
//   deep link        the end state, no animation: the camera on the page's platform.
//
// ── City final run (lane C4), DORMANT behind ?travel=split (NAV.mode "split") ───────────────────────────
// The layer split below is kept as it was (decision 68: dormant, not deleted):
//
//   map → page    SEPARATE → RIDE → REJOIN → DIVE → FOLD
//   page → page   UNFOLD → SEPARATE (out of the parked dive) → RIDE → REJOIN → DIVE → FOLD
//   page → map    UNFOLD → UNDIVE (the camera pulls out to the overview; no split. "You are here": the
//                 station you left stays the origin)
//   same station  no trip: DIVE → FOLD straight away
//
//   separate  TRAVEL.separate (1.1 s), TRANSITION.easeInOut        setTripPose(path, { separate, 0, 0 })
//   ride      tripSchedule(path).ride (TRAVEL.rideMin–rideMax by length, ×TRAVEL.phoneScale on phones,
//             transfer pauses inside), ease "none": the speed profile lives in the mapping
//   rejoin    TRAVEL.rejoin (1.4 s), TRANSITION.easeInOut          setTripPose(path, { 1, 1, rejoin })
//   dive      TRANSITION.dive 0.95 s   } S2's buildStationTimeline(ENTER), nested in the master;
//   fold      TRANSITION.fold 0.8 s    } + the row stagger tail (ENTER = 2.24 s)
//   unfold    TRANSITION.unfold 0.65 s; undive TRANSITION.undive 0.85 s
//
// URL: router.push when FOLD starts (client-side: the persistent canvas never reloads); if the
// route hasn't rendered yet the master holds at FOLD start (≤ HOLD_MS) so the fold always folds the
// real page. Back to the map: "/" when UNDIVE starts. Focus: FOLD end fires the shell's
// "station:fold-end" (page-shell/contract.ts), which focuses the h1. <html data-station-phase> is the
// running phase for the whole trip.
//
// Interrupts (S4's rule): a new destination mid-trip jumps to the end of the current phase (its
// end callbacks fire, the next phase's start ones don't), then plans the new trip from the resting
// state there (still split at a station, or rejoined over the destination). A new trip from a split
// state separates from the camera and layers as they are (the scene parks them: TripLayer.tsx).
// Back/forward: popstate is intercepted (capture, before Next's own listener) and becomes a trip;
// Next's traversal is replayed when the trip reaches its URL moment.
// Deep link: the end state with no animation (S2's deepLink build) once the map's CityApi exists.
// Reduced motion: no trip, no dive: one TRANSITION.reducedMotionFade (0.2 s) crossfade, no HUD.
// No WebGL, no map yet, or a non-map route: ordinary client navigation (router.push).
//
// gsap is loaded on idle / first intent (dynamic import), never in the eager bundle.
import type { gsap } from "gsap"
import type { useRouter } from "next/navigation"
import type { CityApi, ScreenRect, SectionId, TransitionPhase, TravelPath, TravelTarget } from "@dhruv/city"
import { NAV, TRANSITION } from "@dhruv/city/constants"
import {
  PLATFORM_EASE_BEZIER, deepLinkDive, defaultBandRect, getTravelPath, hasPlatformExtras, isSectionId, loadTravel, parseTarget, poseAt, rideCursor,
  tripSchedule, type PlatformStatus, type TripSchedule, type TravelIndex,
} from "@dhruv/city/travel"
import {
  BACK, ENTER, applyOverlayState, applyStationState, buildStationTimeline, centreRect, cubicBezier, easeInOut, easeOut, growInset, growRect,
  type Gsap, type StationCamera, type StationLayerElements, type StationOverlayElements,
} from "@dhruv/ui/transition"
import { legRanges, tripLengthM, type LegRange, type RideHudHandle } from "@dhruv/ui/travel"
import { FOLD_END_EVENT, PHASE_ATTR, SHELL_SELECTORS, getBandRect } from "@/components/page-shell/contract"

// ── Public types ─────────────────────────────────────────────────────────────
/** Where a trip can end: a section page, a project page, or the map ("/"). */
export type Destination = TravelTarget | "map"

export interface TravelOptions {
  /** Jump to the end state with no animation (CityApi contract). */
  instant?: boolean
  /** Which entry point asked (nav, zone, keys, chip, footer, link, popstate, esc, swipe, api). Recorded only. */
  source?: string
  /** QA: build the trip paused at 0; window.__travel.seek() scrubs it (no FOLD hold while scrubbing). */
  paused?: boolean
  /** QA: this trip's navigation model (default: the page's, NAV.mode or ?travel=split). */
  mode?: TravelMode
}

/** The navigation model: the realism run's platforms (default) or the city final run's layer split (dormant). */
export type TravelMode = "platform" | "split"

type Router = Pick<ReturnType<typeof useRouter>, "push" | "prefetch">

/** What the app hands the module once, from <TravelRoot> (components/travel). */
export interface TravelBinding {
  router: Router
  getApi(): CityApi | null
  overlay(): StationOverlayElements | null
  huds(): readonly (RideHudHandle | null)[]
  setHud(hud: { path: TravelPath; phone: boolean } | null): void
  /** slug → project name (content/projects.ts): /projects/<slug> routes and the dive label. */
  projects: ReadonlyMap<string, string>
  /** Section → label (lib/sections.ts): the dive label. */
  labels: ReadonlyMap<SectionId, string>
}

/** One trip, as recorded for QA (window.__travel.trips()). */
export interface TripRecord {
  id: number
  /** The navigation model this trip ran on. */
  mode: TravelMode
  source: string
  from: string
  to: string
  reducedMotion: boolean
  phone: boolean
  path: { from: string; to: string; lengthM: number; legs: string[] } | null
  segments: { name: string; start: number; end: number }[]
  /** Seconds: the master timeline's planned duration (not wall time). */
  duration: number
  startedAt: number
  endedAt: number | null
  /** The segment the trip was cut at by an interrupt, else null. */
  interrupted: string | null
  /** Where DIVE grew from: "station" (S1's arrival platform after a ride), "chip" (S5's tapped phone
   *  chip), "label" (the zone slab, map pose), "centre" (S2's fallback), or null (no DIVE ran).
   *  Platform mode: where DOORCLIP grew from: "door" (the train's open door), "centre" (fallback). */
  diveFrom: string | null
  /** That rect (viewport px), as resolved when DIVE first rendered. */
  diveRect: ScreenRect | null
  /** location.pathname when the trip ended. */
  url: string | null
}

// ── Internal state ───────────────────────────────────────────────────────────
type Rest =
  | { kind: "map"; station: SectionId }
  /** Split (separate 1, rejoin 0) at the origin (ride 0) or the destination (ride 1). */
  | { kind: "under"; path: TravelPath; ride: 0 | 1; target: TravelTarget }
  /** Rejoined over the destination (pose 1/1/1): the close street view, lines out. */
  | { kind: "close"; path: TravelPath; target: TravelTarget }
  | { kind: "dived"; target: TravelTarget }
  | { kind: "page"; target: TravelTarget }
  /** Platform mode: the camera at `s` on the map ↔ platform path of `target`'s station, the page hidden. */
  | { kind: "descent"; target: TravelTarget; s: number }
  /** Platform mode: a train stands at `from`'s platform (doors open or not), bound for `to`; the page hidden. */
  | { kind: "train"; from: TravelTarget; to: TravelTarget; open: boolean }

type SegName = "unfold" | "undive" | "separate" | "ride" | "rejoin" | "return" | "dive" | "fold" | "fade"
  | "stairs" | "reveal" | "conceal" | "exit-stairs" | "pullout" | "arrive" | "doors" | "doorclip"
interface Seg { name: SegName; start: number; end: number; after: Rest }

/** One trip on the scene: its path, schedule and the pose the master writes every frame. */
interface RideCtx {
  path: TravelPath
  sched: TripSchedule
  pose: { separate: number; ride: number; rejoin: number }
  ranges: LegRange[]
  total: number
}

interface Trip {
  id: number
  mode: TravelMode
  dest: Destination
  tl: gsap.core.Timeline
  segs: Seg[]
  ride: RideCtx | null
  record: TripRecord
  done: boolean
  scrub: boolean
  holding: string | null
  holdTimer: number
  promise: Promise<void>
  resolve: () => void
}

/** The station every visit starts at (RIDE-RUN: Times Sq-42 St, "start position"). */
const START: SectionId = "about"
/** Longest the master waits at FOLD start for the new route to render. */
const HOLD_MS = 2500
const DIVE_ORIGIN_TTL_MS = 20000

let B: TravelBinding | null = null
let G: Gsap | null = null
let gsapLoad: Promise<Gsap> | null = null
let index: TravelIndex | null = null
let indexLoad: Promise<TravelIndex | null> | null = null

let rest: Rest = { kind: "map", station: START }
let restSynced = false
let committed: string | null = null
let trip: Trip | null = null
let lastRide: RideCtx | null = null
let navToken = 0
let tripSeq = 0
let finishing = false
let replaying = false
let homeFade = 1
let lastReported: string | null = null
/** The page's navigation model (bindTravel: ?travel=split → "split", else NAV.mode). */
let MODE: TravelMode = NAV.mode
/** The model that produced `rest` (a QA trip in the other model is normalised first). */
let restMode: TravelMode = NAV.mode
let diveOrigin: { id: SectionId; rect: ScreenRect; at: number } | null = null
const labelRects = new Map<SectionId, ScreenRect>()
const records: TripRecord[] = []

// ── Small helpers ────────────────────────────────────────────────────────────
const sectionOf = (t: TravelTarget): SectionId => parseTarget(t)?.section ?? START

function stationOf(r: Rest): SectionId {
  switch (r.kind) {
    case "map": return r.station
    case "under": return r.ride ? sectionOf(r.target) : r.path.from
    case "close": return sectionOf(r.target)
    case "train": return sectionOf(r.from)
    default: return sectionOf(r.target)
  }
}

/** "/" for the map, "/about", "/projects/<slug>". */
export function urlFor(d: Destination): string {
  if (d === "map") return "/"
  const t = parseTarget(d)
  if (!t) return "/"
  return t.slug ? `/projects/${encodeURIComponent(t.slug)}` : `/${t.section}`
}

/** The trip destination a pathname stands for, or null for routes without the map (/now, /dev/…). */
export function destForPath(pathname: string): Destination | null {
  const parts = pathname.split("/").filter(Boolean)
  if (parts.length === 0) return "map"
  if (parts.length === 1 && isSectionId(parts[0])) return parts[0]
  if (parts.length === 2 && parts[0] === "projects") {
    let slug = parts[1]!
    try { slug = decodeURIComponent(slug) } catch { return null }
    return B?.projects.has(slug) ? `project:${slug}` : null
  }
  return null
}

function labelOf(t: TravelTarget): string {
  const p = parseTarget(t)
  if (!p) return ""
  if (p.slug) return B?.projects.get(p.slug) ?? B?.labels.get("projects") ?? ""
  return B?.labels.get(p.section) ?? ""
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}
const isPhone = () => window.innerWidth < TRANSITION.phoneBreakpointPx

function setPhaseAttr(phase: TransitionPhase | string) {
  document.documentElement.setAttribute(PHASE_ATTR, phase)
}
function clearPhaseAttr() {
  document.documentElement.removeAttribute(PHASE_ATTR)
}

/** "/"'s own content (hero copy, index) fades out while the camera goes underground. #content holds
 *  every route, so the fade applies only while "/" is the rendered route (a re-render of an earlier
 *  frame after the new page has rendered must not hide the page). 1 always restores. */
function setHomeFade(v: number) {
  if (v < 1 && committed !== "/") return
  homeFade = v
  const el = document.getElementById("content")
  if (el) el.style.opacity = v >= 1 ? "" : String(Math.max(0, v))
}

// ── Focus back on the map (lane P3, a11y) ────────────────────────────────────
// A trip back to the map removes the element that started it (the footer link, the page's h1).
// If the keyboard drove it (Esc, Enter on "Back to the map", a key-driven history back), focus goes
// to the zone key of the station you left, so Tab carries on from the map and the zone layer
// announces where you are. A pointer trip parks focus on #content instead: no ring, nothing opens.
let keyboardInput = false
function focusOnMap(station: SectionId) {
  const a = document.activeElement
  if (a && a !== document.body && a.isConnected) return
  const key = keyboardInput ? document.querySelector<HTMLElement>(`[data-zone-key="${station}"]`) : null
  ;(key ?? document.getElementById("content"))?.focus({ preventScroll: true })
}

function publishStation() {
  // "You are here": the station the next trip leaves from (for the scene's marker, S1/E).
  document.documentElement.dataset.travelAt = stationOf(rest)
}

// The camera half of the station dive, always through the LIVE CityApi (it can remount).
const camera: StationCamera = {
  getLabelRect: (id) => B?.getApi()?.getLabelRect(id) ?? null,
  frameBand: (id, rect) => B?.getApi()?.frameBand(id, rect) ?? Promise.resolve(),
  setRenderRegion: (rect) => { B?.getApi()?.setRenderRegion(rect) },
  setDivePose: (id, pose) => { B?.getApi()?.setDivePose(id, pose) },
}

// The station layer: the overlay (<TravelRoot>) + the page shell's band and panel (S3's DOM).
function layer(): StationLayerElements | null {
  const o = B?.overlay()
  if (!o) return null
  const q = (s: string) => document.querySelector<HTMLElement>(s)
  const page = q(SHELL_SELECTORS.root), win = q(SHELL_SELECTORS.band), panel = q(SHELL_SELECTORS.panel)
  return page && win && panel ? { ...o, page, window: win, panel } : { ...o }
}

// FOLD rows (page-shell/contract.ts): the sign, every content row, the footer, in document order.
const ROWS = `${SHELL_SELECTORS.sign}, ${SHELL_SELECTORS.rows}, ${SHELL_SELECTORS.footer}`
const rowsNow = () => Array.from(document.querySelectorAll<HTMLElement>(ROWS))
/** Rows of the page at `url` only: page → page keeps the shell, so the old rows must never be cached. */
const rowsFor = (url: string) => () => (committed === url ? rowsNow() : [])

function setOverlayLabel(text: string) {
  const l = B?.overlay()?.label
  if (l && l.textContent !== text) l.textContent = text
}

/**
 * Where DIVE grows from (resolved when DIVE first renders):
 *   after a ride   the arrival platform in the ride camera (S1 getStationRect; s1-to-i "For T4" #3),
 *   phone chip     the tapped chip (S5 `city:dive-origin`) when no ride preceded,
 *   otherwise      the zone's label slab in the map pose (S1 getLabelRect), else S2's centred rect.
 */
function diveRect(id: SectionId, phone: boolean, afterRide: boolean): ScreenRect | null {
  const note = (from: string, r: ScreenRect | null) => {
    if (trip && !trip.record.diveFrom) { trip.record.diveFrom = r ? from : "centre"; trip.record.diveRect = r && { ...r } }
    return r
  }
  if (afterRide) {
    const r = B?.getApi()?.getStationRect(id) ?? null
    if (r) return note("station", r)
  }
  const o = diveOrigin
  if (phone && o && o.id === id && performance.now() - o.at < DIVE_ORIGIN_TTL_MS) {
    diveOrigin = null
    return note("chip", o.rect)
  }
  const r = camera.getLabelRect(id)
  if (r) labelRects.set(id, r)
  return note("label", r)
}
/** Where UNDIVE shrinks to: the slab in the map pose (S1), else the rect cached at DIVE time. */
const undiveRect = (id: SectionId): ScreenRect | null => camera.getLabelRect(id) ?? labelRects.get(id) ?? null

/** Which station the dive latches (sticky in S1): a project page dives into its own station. */
function setDiveStation(target: TravelTarget) {
  B?.getApi()?.setDiveStation(parseTarget(target)?.slug ? target : null)
}

function pathFor(from: SectionId, to: TravelTarget): TravelPath | null {
  if (!index) return null
  return B?.getApi()?.getTravelPath(from, to) ?? getTravelPath(index, from, to)
}

function rideCtx(path: TravelPath, phone: boolean): RideCtx | null {
  if (!index) return null
  const sched = tripSchedule(path, { phone, range: index.range }) // remembered: the scene maps `ride` with it
  return { path, sched, pose: { separate: 0, ride: 0, rejoin: 0 }, ranges: legRanges(path), total: tripLengthM(path) }
}

/** One frame of the trip: camera + layers, then the HUD (HUD progress = metres along the legs; it rises
 *  with the split and stays up until the dive). */
function applyRide(r: RideCtx) {
  lastRide = r
  B?.getApi()?.setTripPose(r.path, r.pose)
  const c = rideCursor(r.sched, r.pose.ride, r.path)
  const start = r.ranges[c.leg]?.start ?? 0
  const hudRide = r.total > 0 ? (start + c.legM) / r.total : 0
  for (const h of B?.huds() ?? []) { h?.setReveal(r.pose.separate); h?.setRide(hudRide) }
}

/** Back to the live map view exactly (pose 0/0/0). Only where it is invisible: fully dived, or at rest. */
function resetRide(r: RideCtx | null) {
  const x = r ?? lastRide
  if (!x) return
  x.pose.separate = 0
  x.pose.ride = 0
  x.pose.rejoin = 0
  B?.getApi()?.setTripPose(x.path, x.pose)
  if (lastRide === x) lastRide = null
}

// ── Loading ──────────────────────────────────────────────────────────────────
function loadGsap(): Promise<Gsap> {
  gsapLoad ??= import("gsap").then((m) => { G = m.gsap; return m.gsap })
  return gsapLoad
}
function loadIndex(): Promise<TravelIndex | null> {
  if (index) return Promise.resolve(index)
  indexLoad ??= loadTravel().then((i) => { index = i; if (!i) indexLoad = null; return i })
  return indexLoad
}
const ensureLoaded = () => Promise.all([loadGsap(), loadIndex()])

/** The map's own trips are in (City loads travel.json + subway.json after its first settle). */
const cityPathsReady = () => !!B?.getApi()?.getTravelPath("about", "experience")
/**
 * Project trips need the map's subway data and project line (CityApi.getTravelPath); section trips
 * fall back to travel.json alone. A click that comes in before City has its data waits for it
 * (≤ CITY_PATHS_WAIT_MS) rather than skipping the ride.
 */
const CITY_PATHS_WAIT_MS = 4000
/** Platform mode: the map's platforms (platforms.json, or its stand-ins) are in, so the camera has a path. */
async function waitForPlatforms(): Promise<void> {
  const t0 = performance.now()
  while (!platformApi()?.platformSource() && performance.now() - t0 < CITY_PATHS_WAIT_MS) {
    await new Promise((r) => window.setTimeout(r, 100))
  }
}
async function waitForCityPaths(): Promise<void> {
  const t0 = performance.now()
  while (!cityPathsReady() && performance.now() - t0 < CITY_PATHS_WAIT_MS) {
    await new Promise((r) => window.setTimeout(r, 100))
  }
}

// ── URL ──────────────────────────────────────────────────────────────────────
/**
 * The URL moment of a trip. After an intercepted popstate the browser already shows the URL but
 * Next hasn't rendered it: replay the popstate so Next traverses to that entry (its own history
 * state, scroll and cache). Otherwise a client-side router.push.
 */
function updateUrl(d: Destination) {
  const url = urlFor(d)
  if (window.location.pathname === url) {
    if (committed !== url) replayPopstate()
    return
  }
  if (B) B.router.push(url, { scroll: false })
  else window.location.assign(url)
}

function replayPopstate() {
  replaying = true
  try { window.dispatchEvent(new PopStateEvent("popstate", { state: window.history.state })) } finally { replaying = false }
}

function plainNavigate(d: Destination) {
  const url = urlFor(d)
  if (B) B.router.push(url)
  else window.location.assign(url)
}

// ── Building a trip ──────────────────────────────────────────────────────────
interface Built { tl: gsap.core.Timeline; segs: Seg[]; ride: RideCtx | null; path?: TravelPath | null }

function newTimeline(g: Gsap) {
  const tl = g.timeline({ paused: true })
  const segs: Seg[] = []
  let at = 0
  const seg = (name: SegName, phase: TransitionPhase | string, dur: number, after: Rest) => {
    const s: Seg = { name, start: at, end: at + dur, after }
    tl.call(() => { if (!finishing) setPhaseAttr(phase) }, [], s.start)
    tl.call(() => { rest = after }, [], s.end)
    segs.push(s)
    at += dur
    return s
  }
  return { tl, segs, seg, now: () => at }
}

/** A seek-safe proxy tween: the work happens in the setter, so seek / interrupts render it too (as S2 does). */
function drive(tl: gsap.core.Timeline, at: number, duration: number, set: (x: number) => void) {
  let v = 0
  const proxy = { get v() { return v }, set v(x: number) { v = x; set(x) } }
  tl.fromTo(proxy, { v: 0 }, { v: 1, duration, ease: "none", immediateRender: false, lazy: false }, at)
}

/** onPhase for the phases that end on a page: URL at FOLD start (+ hold), focus signal at FOLD end. */
function enterPhases(target: TravelTarget, r: RideCtx | null) {
  const url = urlFor(target)
  return (ph: TransitionPhase, edge: "start" | "end") => {
    if (finishing && edge === "start") return
    if (edge === "start") setPhaseAttr(ph)
    if (ph === "dive" && edge === "start") setDiveStation(target)
    // Fully dived (dive = 1): the trip goes back to pose 0/0/0 under the latched dive, invisibly, so
    // UNDIVE later lands on the map (s1-to-i "For T4" #1: never while 0 < dive < 1).
    if (ph === "dive" && edge === "end") resetRide(r)
    if (ph === "fold" && edge === "start") { updateUrl(target); holdFor(url) }
    if (ph === "fold" && edge === "end") window.dispatchEvent(new Event(FOLD_END_EVENT))
  }
}

function buildMotion(from: Rest, dest: Destination, o: { phone: boolean; fadeHome: boolean }): Built {
  const g = G!
  const { tl, segs, seg, now } = newTimeline(g)
  let tripRide: RideCtx | null = null
  const toTarget = dest as TravelTarget

  const addUnfold = (target: TravelTarget) => {
    setOverlayLabel(labelOf(target)) // a deep-linked page never dived: give the overlay its name
    const child = buildStationTimeline({ gsap: g, phase: "unfold", id: sectionOf(target), camera, layer, rows: rowsNow })
    tl.add(child, now())
    seg("unfold", "unfold", child.duration(), { kind: "dived", target })
  }
  const addUndive = (target: TravelTarget, url: boolean) => {
    const id = sectionOf(target)
    const child = buildStationTimeline({ gsap: g, phase: "undive", id, camera, layer, fromRect: () => undiveRect(id) })
    if (url) tl.call(() => { if (!finishing) updateUrl("map") }, [], now())
    tl.add(child, now())
    seg("undive", "undive", child.duration(), { kind: "map", station: id })
  }
  /** SEPARATE: the city lifts, the network fades in, the camera eases to the side view. From the map, from
   *  a parked dive (page → page: S1 parks it when a trip starts while dive = 1; the dived overlay fades so
   *  the trip is seen clear) or from an interrupted trip (the scene parks it). */
  const addSeparate = (r: RideCtx, fromPage: boolean) => {
    drive(tl, now(), r.sched.separate, (x) => {
      const e = easeInOut(x)
      r.pose.separate = e
      r.pose.ride = 0
      r.pose.rejoin = 0
      applyRide(r)
      if (o.fadeHome) setHomeFade(1 - e)
      if (!fromPage) return
      const els = B?.overlay()
      if (!els) return
      if (x >= 1) applyOverlayState(els, "map")
      else { els.overlay.style.visibility = "visible"; els.overlay.style.opacity = String(1 - e) }
    })
    seg("separate", "ride", r.sched.separate, { kind: "under", path: r.path, ride: 0, target: toTarget })
  }
  const addRide = (r: RideCtx) => {
    tripRide = r
    drive(tl, now(), r.sched.ride, (x) => { // ease "none": the speed profile is in the mapping
      r.pose.separate = 1
      r.pose.ride = x
      r.pose.rejoin = 0
      applyRide(r)
    })
    seg("ride", "ride", r.sched.ride, { kind: "under", path: r.path, ride: 1, target: toTarget })
  }
  /** REJOIN + SWOOP: the city lowers, the lines fade, the camera follows one bezier to the close street view. */
  const addRejoin = (r: RideCtx) => {
    tripRide = r
    drive(tl, now(), r.sched.rejoin, (x) => {
      r.pose.separate = 1
      r.pose.ride = 1
      r.pose.rejoin = easeInOut(x)
      applyRide(r)
    })
    seg("rejoin", "ride", r.sched.rejoin, { kind: "close", path: r.path, target: toTarget })
  }
  /** Back to the map from a split or rejoined state (an interrupted trip going home): separate 1 → 0. */
  const addReturn = (r: RideCtx, station: SectionId) => {
    drive(tl, now(), r.sched.separate, (x) => {
      r.pose.separate = 1 - easeInOut(x)
      applyRide(r)
      if (o.fadeHome) setHomeFade(easeInOut(x))
      if (x >= 1) resetRide(r)
    })
    seg("return", "undive", r.sched.separate, { kind: "map", station })
  }
  const addTrip = (r: RideCtx, fromPage: boolean) => { addSeparate(r, fromPage); addRide(r); addRejoin(r) }
  const addEnter = (target: TravelTarget, r: RideCtx | null) => {
    const id = sectionOf(target)
    const child = buildStationTimeline({
      gsap: g, phase: ENTER, id, camera, layer, rows: rowsFor(urlFor(target)), label: labelOf(target),
      fromRect: () => diveRect(id, o.phone, !!r), onPhase: enterPhases(target, r),
      fromRadiusPx: o.phone ? TRANSITION.phoneDiveRadiusPx : undefined,
    })
    const start = now()
    tl.add(child, start)
    // Alongside DIVE: the HUD sinks away and "/"'s content (if still showing) gives way to the layer.
    drive(tl, start, TRANSITION.dive, (x) => {
      const e = easeInOut(x)
      if (r) for (const h of B?.huds() ?? []) h?.setReveal(1 - e)
      if (o.fadeHome && homeFade > 1 - e) setHomeFade(1 - e)
    })
    seg("dive", "dive", TRANSITION.dive, { kind: "dived", target })
    seg("fold", "fold", child.duration() - TRANSITION.dive, { kind: "page", target })
  }
  const addFold = (target: TravelTarget) => {
    const child = buildStationTimeline({
      gsap: g, phase: "fold", id: sectionOf(target), camera, layer, rows: rowsFor(urlFor(target)), onPhase: enterPhases(target, null),
    })
    tl.add(child, now())
    seg("fold", "fold", child.duration(), { kind: "page", target })
  }
  /** A rest state's trip context with its pose where that state left it. */
  const held = (path: TravelPath, ride: number, rejoin: number) => {
    const r = rideCtx(path, o.phone)
    if (r) { r.pose.separate = 1; r.pose.ride = ride; r.pose.rejoin = rejoin }
    return r
  }

  let cur: Rest = from
  if (cur.kind === "page") {
    if (dest === cur.target) return { tl, segs, ride: null }
    addUnfold(cur.target)
    cur = { kind: "dived", target: cur.target }
  }
  switch (cur.kind) {
    case "dived": {
      if (dest === "map") addUndive(cur.target, true)
      else if (dest === cur.target) addFold(dest)
      else {
        const p = pathFor(sectionOf(cur.target), dest)
        const r = p ? rideCtx(p, o.phone) : null
        if (r) { addTrip(r, true); addEnter(dest, r) }
        else { addUndive(cur.target, false); addEnter(dest, null) }
      }
      break
    }
    case "under":
    case "close": {
      const here = stationOf(cur)
      const r0 = cur.kind === "close" ? held(cur.path, 1, 1) : held(cur.path, cur.ride, 0)
      if (dest === "map") { if (r0) addReturn(r0, here); break }
      if (dest === cur.target) {
        // Carry on with the trip that was cut.
        if (cur.kind === "close") addEnter(dest, r0)
        else if (r0) { if (cur.ride === 0) addRide(r0); addRejoin(r0); addEnter(dest, r0) }
        else addEnter(dest, null)
        break
      }
      // Somewhere else: a new trip from this station, separating from the camera and layers as they are.
      const p = pathFor(here, dest)
      const r = p ? rideCtx(p, o.phone) : null
      if (r) { addTrip(r, false); addEnter(dest, r) }
      else { if (r0) addReturn(r0, here); addEnter(dest, null) }
      break
    }
    case "map": {
      if (dest === "map") break
      const p = pathFor(cur.station, dest)
      const r = p ? rideCtx(p, o.phone) : null
      if (r) addTrip(r, false)
      addEnter(dest, r)
      break
    }
  }
  return { tl, segs, ride: tripRide }
}

/** Reduced motion: no trip, no dive. One TRANSITION.reducedMotionFade crossfade (S2's builder). */
function buildReduced(from: Rest, dest: Destination): Built {
  const g = G!
  const { tl, segs, seg } = newTimeline(g)
  const here = stationOf(from)
  if (from.kind === "under" || from.kind === "close") tl.call(() => resetRide(null), [], 0)
  if (dest === "map") {
    if (from.kind !== "page" && from.kind !== "dived") {
      if (from.kind === "under" || from.kind === "close") seg("fade", "undive", 0, { kind: "map", station: here })
      return { tl, segs, ride: null }
    }
    const child = buildStationTimeline({
      gsap: g, phase: from.kind === "page" ? BACK : "undive", id: here, camera, layer, rows: rowsNow, reducedMotion: true,
      onPhase: (ph, edge) => {
        if (finishing && edge === "start") return
        if (edge === "start") setPhaseAttr(ph)
        if (ph === "undive" && edge === "end") updateUrl("map") // after the fade: the page must not vanish first
      },
    })
    tl.add(child, 0)
    seg("fade", "undive", child.duration(), { kind: "map", station: here })
    return { tl, segs, ride: null }
  }
  if (from.kind === "page" && from.target === dest) return { tl, segs, ride: null }
  const phases: TransitionPhase[] =
    from.kind === "page" ? ["unfold", "dive", "fold"]
    : from.kind === "dived" ? (from.target === dest ? ["fold"] : ["undive", "dive", "fold"])
    : ["dive", "fold"]
  const child = buildStationTimeline({
    gsap: g, phase: phases, id: sectionOf(dest), fromId: here, camera, layer, rows: rowsFor(urlFor(dest)),
    label: labelOf(dest), reducedMotion: true, onPhase: enterPhases(dest, null),
  })
  tl.add(child, 0)
  seg("fade", "fold", child.duration(), { kind: "page", target: dest })
  return { tl, segs, ride: null }
}

// ── Platform mode (REALISM RUN, decision 68; lane R4) ────────────────────────
/** Page fade in / out on the platform (tuning, R4). The camera moves are NAV's. */
const REVEAL_S = 0.35
const CONCEAL_S = 0.25
/** "/"'s copy is gone by this share of the dive; the page fades out over this share of the train's arrival. */
const HOME_FADE_SHARE = 0.3
const TRAIN_FADE_SHARE = 0.3

interface PlatformTimes {
  dive: number; stairs: number; reveal: number; conceal: number
  exitStairs: number; pullOut: number; arrive: number; doors: number; doorClip: number
}
function platformTimes(phone: boolean): PlatformTimes {
  const k = phone ? NAV.phoneScale : 1
  return {
    dive: NAV.toPlatform.dive * k, stairs: NAV.toPlatform.stairs * k, reveal: REVEAL_S * k, conceal: CONCEAL_S * k,
    exitStairs: NAV.exit.stairs * k, pullOut: NAV.exit.pullOut * k,
    arrive: NAV.train.arrive * k, doors: NAV.train.doors * k, doorClip: NAV.train.doorClip * k,
  }
}

/** The map ↔ platform moves' ONE ease (PLATFORM_VIEW.ease, a sine-like in-out; the scene maps its progress
 *  through the move's perceived arc length, so this is the speed you see). */
const PLATFORM_EASE = cubicBezier(...PLATFORM_EASE_BEZIER)

/** Camera segments: an interrupt retargets from where the camera is instead of jumping to the segment end. */
const CAMERA_SEGS: ReadonlySet<SegName> = new Set(["dive", "stairs", "exit-stairs", "pullout"])

/** Where the running camera move is on its path (the interrupt's starting point). */
let live: { target: TravelTarget; s: number } | null = null

const cityApi = () => B?.getApi() ?? null
const platformApi = () => { const a = cityApi(); return hasPlatformExtras(a) ? a : null }
const _pose = { dive: 0, stairs: 0 }
function setCameraS(target: TravelTarget, s: number) {
  if (live && live.target === target) live.s = s
  else live = { target, s }
  cityApi()?.setPlatformPose(sectionOf(target), poseAt(s, _pose))
}
const smooth01 = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t) }

/** The page layer in platform mode is #content itself (every route; R3's platform DOM or S3's shell inside). */
function setContent(opacity: number, clip: string | null = null) {
  const el = document.getElementById("content")
  if (!el) return
  el.style.opacity = opacity >= 1 ? "" : String(Math.max(0, Math.round(opacity * 1000) / 1000))
  el.style.visibility = opacity <= 0 ? "hidden" : ""
  el.style.clipPath = clip ?? ""
}
const clearContent = () => setContent(1, null)

/** The train's signs for a trip from `from`: the first leg's GTFS route + where that train takes you. */
function trainSign(from: SectionId, to: TravelTarget) {
  const p = pathFor(from, to)
  const leg = p?.legs.find((l) => /^[0-9A-Z]+$/.test(l.routeId))
  return { path: p, sign: leg ? { routeId: leg.routeId, color: leg.color, destination: leg.stationNames[leg.stationNames.length - 1] ?? "" } : null }
}

function buildPlatform(from: Rest, dest: Destination, o: { phone: boolean }): Built {
  const g = G!
  const { tl, segs, seg, now } = newTimeline(g)
  const T = platformTimes(o.phone)
  let path: TravelPath | null = null

  /** Down from s0 to the platform: one easeInOut move (the dive and the stairs share it, so it never stops at
   *  the entrance). From the map, "/"'s copy fades out over the first HOME_FADE_SHARE; URL at the stairs. */
  const addDescend = (target: TravelTarget, s0: number, fadeHome: boolean) => {
    const at = now()
    const full = s0 <= 0
    const dur = full ? T.dive + T.stairs : Math.max(0.3, (T.dive + T.stairs) * (1 - s0))
    drive(tl, at, dur, (x) => {
      setCameraS(target, s0 + (1 - s0) * PLATFORM_EASE(x))
      setContent(fadeHome && committed === "/" ? 1 - smooth01(x / HOME_FADE_SHARE) : 0)
    })
    // The URL (and the page's render) waits for REVEAL, when the camera is at rest: a route render mid-move is a
    // long frame the eye sees (the JUDGE's frame logs).
    if (full) {
      seg("dive", "dive", T.dive, { kind: "descent", target, s: 0.5 })
      seg("stairs", "stairs", T.stairs, { kind: "descent", target, s: 1 })
    } else seg("stairs", "stairs", dur, { kind: "descent", target, s: 1 })
  }
  /** Up from s0 to the map: one easeInOut move; URL "/" at the pull-out; "/" fades back over the last half. */
  const addExit = (target: TravelTarget, s0: number) => {
    const at = now()
    const id = sectionOf(target)
    const full = s0 >= 1
    const dur = full ? T.exitStairs + T.pullOut : Math.max(0.3, (T.exitStairs + T.pullOut) * s0)
    drive(tl, at, dur, (x) => {
      setCameraS(target, s0 * (1 - PLATFORM_EASE(x)))
      setContent(committed === "/" ? smooth01((x - 0.5) / 0.5) : 0)
      if (x >= 1) live = null
    })
    tl.call(() => { if (!finishing) updateUrl("map") }, [], at) // the page is hidden, the camera at rest: render "/" now
    if (full) {
      seg("exit-stairs", "exit", T.exitStairs, { kind: "descent", target, s: 0.5 })
      seg("pullout", "pullout", T.pullOut, { kind: "map", station: id })
    } else seg("pullout", "pullout", dur, { kind: "map", station: id })
  }
  /** The page appears on the platform: the URL (`push`: not pushed earlier in this trip) + a hold for the
   *  route, the fade in, the focus signal. */
  const addReveal = (target: TravelTarget, push: boolean) => {
    const url = urlFor(target)
    tl.call(() => { if (!finishing) { if (push) updateUrl(target); holdFor(url) } }, [], now())
    drive(tl, now(), T.reveal, (x) => {
      cityApi()?.setPlatformPose(sectionOf(target), { dive: 1, stairs: 1 })
      setContent(committed === url ? easeOut(x) : 0)
    })
    seg("reveal", "reveal", T.reveal, { kind: "page", target })
    tl.call(() => window.dispatchEvent(new Event(FOLD_END_EVENT)), [], now())
  }
  const addConceal = (target: TravelTarget) => {
    drive(tl, now(), T.conceal, (x) => setContent(1 - x))
    seg("conceal", "conceal", T.conceal, { kind: "descent", target, s: 1 })
  }
  /** The train from `fromT`'s platform to `toT`: arrive (from `stage`), doors, then the doorway clip. */
  const addTrain = (fromT: TravelTarget, toT: TravelTarget, stage: "arrive" | "doors" | "clip") => {
    const A = sectionOf(fromT), to = sectionOf(toT)
    const ts = trainSign(A, toT)
    path = ts.path
    // The sign, and the next platform prepared (its scene builds off screen while the train comes in).
    const sign = () => { const pa = platformApi(); pa?.setTrainSign(ts.sign); if (pa && !pa.platformStatus().inset) pa.setPlatformClip(to, null) }
    tl.call(sign, [], now())
    if (stage === "arrive") {
      drive(tl, now(), T.arrive, (x) => { // ease "none": the braking curve is in the scene (train/consist.ts)
        if (x <= 0) sign()
        cityApi()?.setPlatformPose(A, { dive: 1, stairs: 1 })
        cityApi()?.setTrainPose(A, { arrive: x, doors: 0 })
        setContent(1 - smooth01(x / TRAIN_FADE_SHARE))
      })
      seg("arrive", "arrive", T.arrive, { kind: "train", from: fromT, to: toT, open: false })
    }
    const url = urlFor(toT)
    // The next page renders while the doors open (the train stopped, the camera at rest), not mid-doorway.
    tl.call(() => { if (!finishing) updateUrl(toT) }, [], now())
    if (stage !== "clip") {
      drive(tl, now(), T.doors, (x) => {
        cityApi()?.setTrainPose(A, { arrive: 1, doors: easeInOut(x) })
        setContent(0)
      })
      seg("doors", "doors", T.doors, { kind: "train", from: fromT, to: toT, open: true })
    }
    // The doorway: the next platform grows out of the open door (canvas: its view inside the rect; DOM: the
    // new page's #content clipped to the same rect, S2's clip maths).
    tl.call(() => { if (!finishing) holdFor(url) }, [], now())
    let r0: ScreenRect | null = null
    const grown: ScreenRect = { x: 0, y: 0, width: 0, height: 0 }
    drive(tl, now(), T.doorClip, (x) => {
      const a = cityApi(), pa = platformApi()
      const W = window.innerWidth, H = window.innerHeight
      // The train's open door, as it is on screen now (the train's own; else R3's "door" region, else the
      // centre), so the doorway follows it.
      const door = pa?.getTrainDoorRect(A) ?? a?.getPlatformRect(A, "door") ?? null
      if (!r0) {
        if (trip && !trip.record.diveFrom) { trip.record.diveFrom = door ? "door" : "centre"; trip.record.diveRect = door && { ...door } }
        r0 = door ?? centreRect(W, H)
      } else if (door) r0 = door
      if (x >= 1) {
        a?.setPlatformPose(to, { dive: 1, stairs: 1 })
        pa?.setPlatformClip(null, null)
        a?.setTrainPose(A, { arrive: 0, doors: 0 })
        clearContent()
        return
      }
      const p = easeInOut(x)
      a?.setPlatformPose(A, { dive: 1, stairs: 1 })
      a?.setTrainPose(A, { arrive: 1, doors: 1 })
      pa?.setPlatformClip(to, growRect(r0, W, H, p, grown))
      const el = document.getElementById("content")
      const box = el?.getBoundingClientRect()
      setContent(committed === url ? 1 : 0, growInset(r0, W, H, p, 0, 0, box && { x: box.left, y: box.top, width: box.width, height: box.height }))
    })
    seg("doorclip", "doorclip", T.doorClip, { kind: "page", target: toT })
    tl.call(() => window.dispatchEvent(new Event(FOLD_END_EVENT)), [], now())
  }
  /** The train standing at `fromT` goes (an interrupted trip turning back): a cut, the page is hidden. */
  const cutTrain = (fromT: TravelTarget) => {
    tl.call(() => { cityApi()?.setTrainPose(sectionOf(fromT), { arrive: 0, doors: 0 }); platformApi()?.setPlatformClip(null, null) }, [], now())
  }

  const cur = from
  switch (cur.kind) {
    case "map":
    case "under":
    case "close":
      if (dest === "map") break
      addDescend(dest, 0, true)
      addReveal(dest, true)
      break
    case "page":
    case "dived":
      if (dest === cur.target && cur.kind === "page") break
      if (dest === "map") { addConceal(cur.target); addExit(cur.target, 1); break }
      if (sectionOf(dest) === sectionOf(cur.target)) { addConceal(cur.target); addReveal(dest, true); break }
      addTrain(cur.target, dest, "arrive")
      break
    case "descent": {
      const here = cur.target
      if (dest === "map") { addExit(here, cur.s); break }
      if (sectionOf(dest) === sectionOf(here)) { addDescend(dest, cur.s, false); addReveal(dest, true); break }
      if (cur.s >= 1) { addTrain(here, dest, "arrive"); break } // on the platform already: take the train
      addExit(here, cur.s)
      addDescend(dest, 0, true)
      addReveal(dest, true)
      break
    }
    case "train": {
      if (dest === "map") { cutTrain(cur.from); addExit(cur.from, 1); break }
      if (sectionOf(dest) === sectionOf(cur.from)) { cutTrain(cur.from); addReveal(dest, true); break }
      addTrain(cur.from, dest, cur.open ? "clip" : "doors")
      break
    }
  }
  return { tl, segs, ride: null, path }
}

/** Reduced motion, platform mode: no camera flight; the camera cuts and the page crossfades (0.2 s). */
function buildReducedPlatform(from: Rest, dest: Destination): Built {
  const g = G!
  const { tl, segs, seg } = newTimeline(g)
  const here = stationOf(from)
  const F = TRANSITION.reducedMotionFade
  const reset = () => {
    platformApi()?.setPlatformClip(null, null)
    cityApi()?.setTrainPose(here, { arrive: 0, doors: 0 })
  }
  if (dest === "map") {
    if (from.kind === "map") return { tl, segs, ride: null }
    drive(tl, 0, F, (x) => {
      if (x < 1) { setContent(1 - x); return }
      reset()
      cityApi()?.setPlatformPose(here, { dive: 0, stairs: 0 })
      clearContent()
    })
    tl.call(() => { if (!finishing) updateUrl("map") }, [], F) // after the fade: the page must not vanish first
    seg("fade", "undive", F, { kind: "map", station: here })
    return { tl, segs, ride: null }
  }
  if (from.kind === "page" && from.target === dest) return { tl, segs, ride: null }
  const id = sectionOf(dest), url = urlFor(dest)
  tl.call(() => {
    reset()
    cityApi()?.setPlatformPose(id, { dive: 1, stairs: 1 })
    setContent(0)
    if (!finishing) { updateUrl(dest); holdFor(url) }
  }, [], 0)
  drive(tl, 0, F, (x) => {
    cityApi()?.setPlatformPose(id, { dive: 1, stairs: 1 })
    setContent(committed === url ? x : 0)
  })
  seg("fade", "fold", F, { kind: "page", target: dest })
  tl.call(() => window.dispatchEvent(new Event(FOLD_END_EVENT)), [], F)
  return { tl, segs, ride: null }
}

/** Platform mode: the scene and the page exactly at a resting state (after an interrupt, a deep link, a
 *  route reached without a trip, or a QA trip in the split model). */
function normalizePlatform(r: Rest) {
  const a = cityApi()
  platformApi()?.setPlatformClip(null, null)
  switch (r.kind) {
    case "map":
    case "under":
    case "close":
      live = null
      a?.setTrainPose(stationOf(r), { arrive: 0, doors: 0 })
      a?.setPlatformPose(stationOf(r), { dive: 0, stairs: 0 })
      clearContent()
      break
    case "page":
    case "dived":
      live = null
      a?.setTrainPose(stationOf(r), { arrive: 0, doors: 0 })
      a?.setPlatformPose(stationOf(r), { dive: 1, stairs: 1 })
      clearContent()
      break
    case "descent":
      a?.setTrainPose(stationOf(r), { arrive: 0, doors: 0 })
      setCameraS(r.target, r.s)
      setContent(0)
      break
    case "train":
      a?.setPlatformPose(stationOf(r), { dive: 1, stairs: 1 })
      a?.setTrainPose(stationOf(r), { arrive: 1, doors: r.open ? 1 : 0 })
      setContent(0)
      break
  }
}

/** Leaving one model for the other (QA trips): put the other model's scene state back to rest. */
function adoptMode(mode: TravelMode) {
  if (mode === restMode) return
  const id = stationOf(rest)
  let r: Rest
  switch (rest.kind) {
    case "page": case "dived": r = { kind: "page", target: rest.target }; break
    case "descent": r = rest.s >= 1 ? { kind: "page", target: rest.target } : { kind: "map", station: id }; break
    case "train": r = { kind: "page", target: rest.from }; break
    default: r = { kind: "map", station: id }
  }
  rest = r
  if (mode === "platform") {
    // The split model's parked dive / trip / band region and S2's overlay go back to the map.
    resetRide(null)
    cityApi()?.setDivePose(id, { dive: 0, band: 0 })
    cityApi()?.setRenderRegion(null)
    const els = B?.overlay()
    if (els) applyOverlayState(els, "map")
    normalizePlatform(r)
  } else {
    live = null
    platformApi()?.setPlatformClip(null, null)
    cityApi()?.setTrainPose(id, { arrive: 0, doors: 0 })
    cityApi()?.setPlatformPose(id, { dive: 0, stairs: 0 })
    clearContent()
    restSynced = false
    syncRestSplit()
  }
  restMode = mode
}

// ── Running, holding, interrupting ───────────────────────────────────────────
/** FOLD start: wait (≤ HOLD_MS) for the new route to render, so FOLD folds the real page. */
function holdFor(url: string) {
  const t = trip
  if (!t || t.scrub || finishing || committed === url) return
  t.tl.pause()
  t.holding = url
  t.holdTimer = window.setTimeout(() => release(t), HOLD_MS)
}
function release(t: Trip) {
  if (!t.holding) return
  t.holding = null
  window.clearTimeout(t.holdTimer)
  if (trip === t && !t.done && !t.scrub) t.tl.play()
}

/** Re-render the master at its current time (a page that mounted mid-trip gets its state before it paints). */
function rerender(t: Trip) {
  const time = t.tl.time()
  if (time <= 0) return
  t.tl.seek(Math.max(0, time - 0.001), true)
  t.tl.seek(time, true)
}

/** The layer and camera exactly at a resting state (after an interrupt's jump). */
function normalize(r: Rest, mode: TravelMode = restMode) {
  if (mode === "platform") { normalizePlatform(r); return }
  const els = B?.overlay()
  const id = stationOf(r)
  switch (r.kind) {
    case "map":
    case "under":
    case "close":
      if (els) applyOverlayState(els, "map")
      camera.setDivePose(id, { dive: 0, band: 0 })
      if (r.kind === "map") camera.setRenderRegion(null)
      break
    case "dived":
      if (els) applyOverlayState(els, "dived", labelOf(r.target))
      camera.setDivePose(id, { dive: 1, band: 0 })
      break
    case "page":
      if (els) applyOverlayState(els, "folded")
      camera.setDivePose(id, { dive: 1, band: 1 })
      break
  }
}

function endRecord(t: Trip, interruptedAt: string | null) {
  t.record.endedAt = Math.round(performance.now())
  t.record.interrupted = interruptedAt
  t.record.url = window.location.pathname
}

function complete(t: Trip) {
  if (t.done) return
  t.done = true
  if (trip === t) trip = null
  window.clearTimeout(t.holdTimer)
  rest = t.segs[t.segs.length - 1]!.after
  restSynced = true
  restMode = t.mode
  if (t.mode === "platform") { live = null; clearContent() } // every platform trip ends with its page shown
  clearPhaseAttr()
  B?.setHud(null)
  setHomeFade(1)
  publishStation()
  endRecord(t, null)
  // Back on the map: the link that started it is gone; give focus a home that doesn't scroll.
  if (rest.kind === "map") focusOnMap(stationOf(rest))
  t.resolve()
}

/** S4's interrupt rule: finish the current phase now, stop, rest there. Platform mode: a camera move stops
 *  where the camera IS (the next trip retargets from there along the same path: no jump). */
function interrupt(t: Trip) {
  t.tl.eventCallback("onComplete", null)
  window.clearTimeout(t.holdTimer)
  t.holding = null
  const time = t.tl.time()
  const s = t.segs.find((x) => time < x.end) ?? t.segs[t.segs.length - 1]!
  const here = live
  if (t.mode === "platform" && here && CAMERA_SEGS.has(s.name)) {
    t.tl.kill()
    rest = here.s <= 0 ? { kind: "map", station: sectionOf(here.target) } : { kind: "descent", target: here.target, s: here.s }
  } else {
    finishing = true
    try { t.tl.seek(s.end, false) } finally { finishing = false }
    t.tl.kill()
    rest = s.after
  }
  t.done = true
  if (trip === t) trip = null
  restSynced = true
  restMode = t.mode
  normalize(rest, t.mode)
  if (rest.kind !== "under") B?.setHud(null)
  clearPhaseAttr()
  endRecord(t, s.name)
  t.resolve()
}

function atRest(d: Destination): boolean {
  return d === "map" ? rest.kind === "map" : rest.kind === "page" && rest.target === d
}

/** Plans and starts a trip from the current resting state. */
function begin(dest: Destination, opts: TravelOptions): Trip | null {
  if (!G || !B) return null
  const rm = prefersReducedMotion()
  const phone = isPhone()
  // QA's paused (scrubbed) trips default to the split model: every pre-realism capture and check was written
  // for it (tests/home.spec.ts scrubs to the middle of a "ride"); pass `mode` for the platform model.
  const mode: TravelMode = opts.mode ?? (opts.paused ? "split" : MODE)
  if (window.scrollY > 0) window.scrollTo({ top: 0, left: 0, behavior: "instant" }) // FOLD/UNFOLD assume scrollY 0
  adoptMode(mode)
  const from = rest
  const built = mode === "platform"
    ? (rm ? buildReducedPlatform(from, dest) : buildPlatform(from, dest, { phone }))
    : (rm ? buildReduced(from, dest) : buildMotion(from, dest, { phone, fadeHome: committed === "/" }))
  if (!built.segs.length) {
    built.tl.kill()
    if (dest !== "map") updateUrl(dest)
    return null
  }
  let resolve: () => void = () => {}
  const promise = new Promise<void>((r) => { resolve = r })
  const p = built.ride?.path ?? built.path ?? null
  const record: TripRecord = {
    id: ++tripSeq,
    mode,
    source: opts.source ?? "api",
    from: from.kind === "page" ? urlFor(from.target) : `${from.kind}:${stationOf(from)}`,
    to: urlFor(dest),
    reducedMotion: rm,
    phone,
    path: p && {
      from: p.from, to: p.to, lengthM: p.lengthM,
      legs: p.legs.map((l) => `${l.routeId}: ${l.stationNames[0]} → ${l.stationNames[l.stationNames.length - 1]}`),
    },
    segments: built.segs.map((s) => ({ name: s.name, start: round3(s.start), end: round3(s.end) })),
    duration: round3(built.tl.duration()),
    startedAt: Math.round(performance.now()),
    endedAt: null,
    interrupted: null,
    diveFrom: null,
    diveRect: null,
    url: null,
  }
  records.push(record)
  if (records.length > 30) records.shift()
  const t: Trip = {
    id: record.id, mode, dest, tl: built.tl, segs: built.segs, ride: built.ride, record,
    done: false, scrub: !!opts.paused, holding: null, holdTimer: 0, promise, resolve,
  }
  trip = t
  B.setHud(mode === "split" && built.ride && !rm ? { path: built.ride.path, phone } : null)
  if (dest !== "map") B.router.prefetch(urlFor(dest))
  t.tl.eventCallback("onComplete", () => complete(t))
  if (!opts.paused) {
    // Platform mode: mount what the trip will draw (the destination's platform scene, the doorway's next one)
    // and let it build and render for two frames BEFORE the camera starts, so that one-off cost never lands
    // mid-move (the JUDGE's frame logs).
    if (mode === "platform") live = null
    if (mode === "platform" && !rm && preRoll(from, dest)) {
      requestAnimationFrame(() => requestAnimationFrame(() => { if (trip === t && !t.done && !t.scrub && !t.holding) t.tl.play() }))
    } else t.tl.play()
  }
  return t
}

/** Mounts the scene parts a platform trip will need (see begin). True when it did. */
function preRoll(from: Rest, dest: Destination): boolean {
  if (dest === "map") return false
  const to = sectionOf(dest)
  if (from.kind === "map" || from.kind === "under" || from.kind === "close") {
    setCameraS(dest, 1e-5) // lane R3's platform scene mounts; the camera doesn't (visibly) move; `live` knows where it is
    return true
  }
  const here = from.kind === "train" ? sectionOf(from.from) : from.kind === "page" || from.kind === "dived" ? sectionOf(from.target) : null
  if (here && here !== to) { platformApi()?.setPlatformClip(to, null); return true } // the doorway's next platform
  return false
}
const round3 = (n: number) => Math.round(n * 1000) / 1000

function instant(dest: Destination) {
  if (dest === "map") rest = { kind: "map", station: stationOf(rest) }
  else rest = { kind: "page", target: dest }
  restSynced = false
  updateUrl(dest)
  if (committed === urlFor(dest)) syncRest()
}

async function navigate(dest: Destination, opts: TravelOptions = {}): Promise<Trip | null> {
  if (!canTravel()) { plainNavigate(dest); return null }
  const token = ++navToken
  if (trip && trip.dest === dest && !opts.paused) return trip
  if (!trip && atRest(dest)) {
    // Already there (e.g. the name link on "/"): what next/link would do, back to the top.
    if (window.scrollY > 0) window.scrollTo({ top: 0, left: 0 })
    return null
  }
  await ensureLoaded()
  if (dest !== "map" && parseTarget(dest)?.slug && index && !cityPathsReady()) await waitForCityPaths()
  if ((opts.mode ?? MODE) === "platform" && !opts.paused && hasPlatformExtras(cityApi()) && !platformApi()?.platformSource()) await waitForPlatforms()
  if (token !== navToken) return null // a later click won
  if (!canTravel()) { plainNavigate(dest); return null }
  if (trip) {
    if (trip.dest === dest && !opts.paused) return trip
    interrupt(trip)
  }
  if (opts.instant) { instant(dest); return null }
  if (atRest(dest)) { updateUrl(dest); return null }
  return begin(dest, opts)
}

// ── Public API ───────────────────────────────────────────────────────────────
/**
 * THE navigation function (CityApi.travelTo). Resolves when the trip ends (or is cut short by a
 * newer one). Falls back to a plain client navigation when no trip can run.
 */
export async function travelTo(target: TravelTarget, opts: TravelOptions = {}): Promise<void> {
  if (!parseTarget(target)) return
  const t = await navigate(target, { source: "api", ...opts })
  return t?.promise
}

/** Back to the map: UNFOLD → UNDIVE (the reverse of the way in). */
export async function travelToMap(opts: TravelOptions = {}): Promise<void> {
  const t = await navigate("map", { source: "api", ...opts })
  return t?.promise
}

/** The map's zone click (CityStage → <City onSectionOpen>). */
export const openSection = (id: SectionId) => { void travelTo(id, { source: "zone" }) }
/** A project station on the project line (CityStage → <City onProjectOpen>). */
export const openProject = (slug: string) => { void travelTo(`project:${slug}`, { source: "zone" }) }

/** True when a click can become a trip: JS, WebGL, the map's CityApi, and a map route on screen. */
export function canTravel(): boolean {
  if (!B || typeof document === "undefined") return false
  if (document.documentElement.dataset.webgl === "off") return false
  if (!B.getApi()) return false
  return committed !== null && destForPath(committed) !== null
}

interface ClickLike {
  defaultPrevented: boolean; button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean
  preventDefault(): void
}
/**
 * A click on a same-origin link to "/", a section page or a project page → a trip. Returns true
 * (and prevents the default, so next/link stands down) when it took the click.
 */
export function travelClick(e: ClickLike, href: string, source: string): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false
  let url: URL
  try { url = new URL(href, window.location.href) } catch { return false }
  if (url.origin !== window.location.origin || url.hash || url.search) return false
  const dest = destForPath(url.pathname)
  if (!dest || !canTravel()) return false
  e.preventDefault()
  void navigate(dest, { source })
  return true
}

/** S5's chip tap (`city:dive-origin`): the next phone DIVE grows from it. */
export function setDiveOrigin(o: { id: SectionId; rect: ScreenRect } | null) {
  diveOrigin = o ? { id: o.id, rect: o.rect, at: performance.now() } : null
}

/**
 * The app rendered `pathname` (TravelRoot and the page shell call this in a layout effect, before
 * paint). Releases a FOLD hold, places a late page, or (no trip) syncs the map to a route that was
 * reached without one (deep link, plain link, /now → /about).
 */
export function routeCommitted(pathname: string) {
  committed = pathname
  if (!B) return // the page shell can report before <TravelRoot> binds; bindTravel replays it
  if (lastReported === pathname) return
  const prev = lastReported
  lastReported = pathname
  // A plain navigation back to "/" (no WebGL, map not loaded): the same focus home as a trip's end.
  if (pathname === "/" && prev !== null && prev !== "/" && !(trip && !trip.done)) {
    const d = destForPath(prev)
    focusOnMap(d && d !== "map" ? sectionOf(d) : stationOf(rest))
  }
  if (pathname !== "/" && !(trip && trip.mode === "platform")) setHomeFade(1)
  const t = trip
  if (t && !t.done) {
    if (t.holding === pathname) release(t)
    rerender(t)
    return
  }
  const d = destForPath(pathname)
  const want: Rest = d && d !== "map" ? { kind: "page", target: d } : { kind: "map", station: stationOf(rest) }
  if (want.kind !== rest.kind || (want.kind === "page" && rest.kind === "page" && want.target !== rest.target)) {
    rest = want
    restSynced = false
  }
  syncRest()
}

/**
 * Puts the camera and the layer at `rest` with no animation. A page (deep link, or a route reached
 * without a trip): S1's deepLinkDive (folded camera on the page's own station, band frame, band
 * region) + the layer's folded state, which is exactly S3's server HTML.
 */
function syncRest() {
  if (restSynced || trip) return
  if (restMode === "split") { syncRestSplit(); return }
  if (!B?.getApi()) return
  normalizePlatform(rest)
  restSynced = true
  publishStation()
}
function syncRestSplit() {
  if (restSynced || trip) return
  const api = B?.getApi()
  const els = layer()
  if (!api || !els) return
  if (rest.kind === "page") {
    resetRide(null)
    // The band at scroll 0 frames the station; the region is the band where it is now (S1 follows the scroll).
    const now = getBandRect() ?? defaultBandRect()
    const atTop = { ...now, y: now.y + window.scrollY }
    deepLinkDive(api, rest.target, { band: atTop, region: false })
    api.setRenderRegion(now)
    applyStationState(els, "folded", { rows: rowsNow() })
  } else {
    resetRide(null)
    normalize(rest)
  }
  restSynced = true
  publishStation()
}

/** The map's CityApi appeared (or remounted): install travelTo on it and sync it to the route. */
const installed = new WeakSet<CityApi>()
export function cityApiChanged(api: CityApi | null) {
  if (!api) { restSynced = false; return }
  if (!installed.has(api)) installOn(api)
  restSynced = false
  if (!trip) syncRest()
}
function installOn(api: CityApi) {
  installed.add(api)
  const home = api.flyTo.bind(api)
  api.travelTo = (target, opts) => travelTo(target, { source: "api", ...opts })
  api.flyTo = (id, opts) => (id === "home" ? home("home", opts) : travelTo(id, { source: "api", ...opts }))
}

// ── Debug / QA hook ──────────────────────────────────────────────────────────
interface TravelDebug {
  /** The page's navigation model. */
  mode(): TravelMode
  ready(): boolean
  busy(): boolean
  rest(): string
  trips(): TripRecord[]
  last(): TripRecord | null
  start(path: string, o?: { paused?: boolean; source?: string; mode?: TravelMode }): Promise<TripRecord | null>
  seek(seconds: number): void
  play(): void
  duration(): number
  openZone(id: SectionId): void
  openProject(slug: string): void
  /** The live camera, for QA: S1's station rect (current camera) and slab rect (map pose) for `id`. */
  probe(id: SectionId): {
    stationRect: ScreenRect | null; labelRect: ScreenRect | null; band: ScreenRect | null
    /** Platform mode: the platform camera and train as the scene last drew them, the train's door on screen. */
    platform: PlatformStatus | null; door: ScreenRect | null; source: string | null
  }
}
declare global {
  interface Window { __travel?: TravelDebug }
}

function debugHook(): TravelDebug {
  return {
    mode: () => MODE,
    ready: () => !!G && !!index && canTravel() && cityPathsReady() && (MODE === "split" || !!platformApi()?.platformSource()),
    busy: () => !!trip,
    rest: () => (rest.kind === "page" ? `page:${rest.target}` : `${rest.kind}:${stationOf(rest)}`),
    trips: () => records.slice(),
    last: () => records[records.length - 1] ?? null,
    start: async (path, o = {}) => {
      const d = destForPath(path)
      if (!d) return null
      const t = await navigate(d, { source: o.source ?? "debug", paused: o.paused, mode: o.mode })
      return t?.record ?? null
    },
    seek: (s) => { const t = trip; if (t) { t.scrub = true; t.tl.pause(); t.tl.seek(s, false) } },
    play: () => { const t = trip; if (t) { t.scrub = false; t.tl.play() } },
    duration: () => trip?.tl.duration() ?? 0,
    openZone: openSection,
    openProject,
    probe: (id) => {
      const api = B?.getApi()
      const pa = platformApi()
      return {
        stationRect: api?.getStationRect(id) ?? null, labelRect: api?.getLabelRect(id) ?? null, band: getBandRect(),
        platform: pa?.platformStatus() ?? null, door: pa?.getTrainDoorRect(id) ?? null, source: pa?.platformSource() ?? null,
      }
    },
  }
}

// ── Binding (TravelRoot) ─────────────────────────────────────────────────────
/**
 * Installs the module: router + layer handles, the delegated link handler (any same-origin <a> to a
 * map route, e.g. links inside page content), popstate as trips, the band's render region on scroll,
 * and an idle preload of gsap + travel.json. Returns the cleanup (StrictMode runs it twice in dev).
 */
export function bindTravel(binding: TravelBinding): () => void {
  B = binding
  // ?travel=split brings back the city final run's layer split (decision 68: dormant, not deleted).
  const asked = new URLSearchParams(window.location.search).get("travel")
  MODE = asked === "split" || asked === "platform" ? asked : NAV.mode
  if (!trip) restMode = MODE

  // Links not rendered through <TravelLink> (page content, the home index, plain <a>).
  const onClick = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null
    if (!a || a.hasAttribute("data-travel-link") || a.dataset.travel === "off") return
    if ((a.target && a.target !== "_self") || a.hasAttribute("download")) return
    travelClick(e, a.href, "link")
  }
  // Back / forward: before Next's own popstate listener (capture at the window), so the old page can
  // unfold first; replayPopstate() hands the traversal back to Next at the URL moment.
  const onPop = (e: PopStateEvent) => {
    if (replaying) return
    const path = window.location.pathname
    if (path === committed && !trip) return // hash-only: Next's business
    const d = destForPath(path)
    if (!d || !canTravel()) return
    e.stopImmediatePropagation()
    void navigate(d, { source: "popstate" })
  }
  // (The band's render region follows the page scroll and pauses off-screen inside S1's renderer.)

  // Input modality for focusOnMap(): the last key press (not a lone modifier) vs the last pointer press.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Shift" && e.key !== "Control" && e.key !== "Alt" && e.key !== "Meta") keyboardInput = true
  }
  const onPointerDown = () => { keyboardInput = false }

  window.addEventListener("keydown", onKeyDown, true)
  window.addEventListener("pointerdown", onPointerDown, true)
  window.addEventListener("click", onClick, true)
  window.addEventListener("popstate", onPop, true)
  window.__travel = debugHook()
  if (committed) { lastReported = null; routeCommitted(committed) }

  // Preload on idle, so the first click starts at once.
  const preload = () => { void ensureLoaded() }
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(preload, { timeout: 3000 })
  else window.setTimeout(preload, 1500)

  return () => {
    window.removeEventListener("keydown", onKeyDown, true)
    window.removeEventListener("pointerdown", onPointerDown, true)
    window.removeEventListener("click", onClick, true)
    window.removeEventListener("popstate", onPop, true)
    if (B === binding) B = null
  }
}

