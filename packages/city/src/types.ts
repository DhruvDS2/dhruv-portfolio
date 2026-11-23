// Shared types — CITY-BUILD.md §2.2. FROZEN: changed only by Lane I (the integrator).
// Reconciled with the working code on 2026-11-21; differences from the brief are noted
// with "brief:".
import type { Ref } from "react"

// ── Data shapes (§2.4) ──────────────────────────────────────────────────────
// brief: routes[].polylines and stations[].z/routes. The shipped subway.json uses
// `shapes` and stores the scene z coordinate in `y`; working format wins.
export interface SubwayRoute { id: string; color: string; shapes: [number, number][][] }
export interface Station { id: string; name: string; x: number; y: number /* scene z (north = −) */ }
export interface SubwayData { routes: SubwayRoute[]; stations: Station[] }
export interface BoroughOutline { id: string; name: string; rings: [number, number][][] }
export interface BoroughData { boroughs: BoroughOutline[] }
export interface BuildingRecord {
  cx: number; cz: number   // oriented-box centre (scene units)
  w: number; d: number     // oriented width and depth
  angle: number            // rotation.y in radians
  h: number                // height in METRES (after D1); the shader multiplies by verticalScale
  delay: number            // 0-1 distance from Times Square
  borough?: number         // CTY2 field 8 (v1 part 5): 1 MN, 2 BX, 3 BK, 4 QN, 5 SI; absent = Manhattan
}
export interface CityBounds {
  minX: number; maxX: number; minZ: number; maxZ: number; maxY: number
}

// ── Sections and landmarks (§2.2, §2.5, §2.6) ───────────────────────────────
// Zones v2 (Nov 21, 2026): six Manhattan zones. Travel lives inside About (the globe); Life is new.
export type SectionId = "about" | "projects" | "experience" | "interests" | "life" | "say-hi"
export interface ZoneDef {
  id: SectionId; label: string; subtitle: string
  anchorLatLon: [number, number]   // ≈ label/slab anchor (lat, lon)
  order: number                    // north→south band (interests and life share band 0, west/east)
  navOrder: number                 // nav + HTML section order (About first)
  letter: string; accent: string   // route-bullet letter + MTA route colour
}
// public/data/zones.json = ZoneRings[] in projected scene coords (shared projection), rings closed or open.
export interface ZoneRings { id: SectionId; rings: [number, number][][] }
// One station on the Broadway project line (Lane C). Sorted by date: oldest north → newest south.
export interface ProjectStation { slug: string; name: string; tagline?: string; date?: string; featured?: boolean }
export interface SectionDef { id: SectionId; label: string; place: string; lat: number; lon: number; accent: string; letter: string }
export interface LandmarkDef { id: string; name: string; lat: number; lon: number; heightM: number; tier: 1 | 2; model?: "esb" | "chrysler" | "owtc" | "432park" | "vanderbilt" | "flatiron" | "jpmc" }

// Station dive (docs/TRANSITIONS-RUN.md). FROZEN contract.
export type TransitionPhase = "ride" | "dive" | "fold" | "unfold" | "undive"
export interface ScreenRect { x: number; y: number; width: number; height: number } // CSS px, viewport space
/** Dive progress, 0..1 each, already eased by the master timeline (S2 handoff #1). */
export interface DivePose { dive: number; band: number }

// Subway ride (docs/RIDE-RUN.md). FROZEN contract (Phase 0, Nov 22, 2026).
/** Where a trip can end: a section station, or a project station on the project line. */
export type TravelTarget = SectionId | `project:${string}`
/** One ride on one route between two stations (a transfer starts a new leg). */
export interface TravelLeg {
  routeId: string            // GTFS route_id (e.g. "1", "6", "R")
  color: string              // "#RRGGBB", the route colour as drawn by SubwayLines
  stationNames: string[]     // GTFS stop_name of every stop on the leg, boarding stop first
  stationM: number[]         // metres along `points` of each entry in stationNames (0 … lengthM), same order
  points: [number, number][] // the real GTFS track shape, scene [x, z] (shared projection), simplified ≈ 3 m
  lengthM: number            // real metres along the leg (haversine on the unprojected shape)
}
/** A precomputed trip between two section stations (public/data/travel.json). */
export interface TravelPath { from: SectionId; to: SectionId; legs: TravelLeg[]; lengthM: number }
/** A section's station: a real GTFS parent stop (stops.txt, location_type 1). */
export interface RideStation { id: SectionId; stopId: string; name: string; x: number; z: number }
/** public/data/travel.json (T1, scripts/travel.mjs): 6 stations + all 30 ordered pairs. */
export interface TravelData { stations: RideStation[]; paths: TravelPath[] }
/** Ride progress, 0..1 each, already eased by the master timeline. No tween of its own.
 *  @deprecated City final run (docs/CITY-FINAL-RUN.md): replaced by TripPose (C4). */
export interface RidePose { descend: number; ride: number }

// City final run (docs/CITY-FINAL-RUN.md). FROZEN contract (Phase 0, Nov 22, 2026).
/** One trip's progress, 0..1 each, already eased by the master timeline (decision 4: SEPARATE → RIDE → REJOIN/SWOOP). */
export interface TripPose { separate: number; ride: number; rejoin: number }
export type ThemeName = "dark" | "light"

// REALISM RUN (docs/REALISM-RUN.md). FROZEN contract (Phase 0, Nov 22, 2026).
/** One section's station in 3D (public/data/platforms.json, lane R3): street entrance → stairs → platform,
 *  in scene units (shared projection; y up, street level = 0, the platform below it). Real locations: the
 *  section's GTFS station (RIDE_STATIONS) and its nearest real street entrance. */
export interface PlatformDef {
  id: SectionId
  stopId: string            // GTFS parent stop
  name: string              // GTFS stop_name (the station sign)
  routes: string[]          // GTFS route_ids serving it (the sign's bullets)
  entrance: { x: number; z: number; heading: number }            // street-level stair top; heading = descent direction (rad, scene)
  stairs: { top: [number, number, number]; bottom: [number, number, number]; widthM: number }
  platform: { x: number; y: number; z: number; heading: number; lengthM: number; widthM: number } // centre at floor level; heading = track direction
}
export interface PlatformsData { platforms: PlatformDef[] }
/** Map → platform progress, 0..1 each, eased by the master timeline (R4): dive to the entrance, then down the stairs onto the platform. */
export interface PlatformPose { dive: number; stairs: number }
/** Section → section on the platform (R4): the train arrives (decel), then its doors open. */
export interface TrainPose { arrive: number; doors: number }
/** public/data/bounds.json (C1): the rendered scope, Manhattan from the Battery to 110th St, in scene units. */
export interface ScopeBounds {
  clip: [number, number][]           // the clip polygon (Manhattan ∩ south of the 110th St centerline), scene [x, z], open ring
  north: [[number, number], [number, number]] // the 110th St line's two ends, scene [x, z]
  bbox: { minX: number; maxX: number; minZ: number; maxZ: number }
}

// Exposed by <City> via ref; used by the page and interaction lanes.
export interface CityApi {
  flyTo(id: SectionId | "home", opts?: { instant?: boolean }): Promise<void>
  setFocus(id: SectionId | null): void
  resetView(): void
  onHover?(id: SectionId | null): void
  // Station dive (S1 implements; S2/S4 consume; stubs until S1 lands):
  /** Zone label slab on screen (Vector3.project). Always the MAP pose: the map params before any ride or
   *  dive (the UNDIVE target), not the dollied-in camera's (s2-to-i #2, s1-to-i #2). */
  getLabelRect(id: SectionId): ScreenRect | null
  frameBand(id: SectionId, rect: ScreenRect): Promise<void>  // centre the station inside the page's header band
  setRenderRegion(rect: ScreenRect | null): void             // scissor to the band (30fps cap); null = full canvas
  /** Called every frame by the master timeline: pose → camera transform, then invalidate(). S1 implements. */
  setDivePose(id: SectionId, pose: Readonly<DivePose>): void
  /** The station the dive dollies into, on screen in the CURRENT camera: a TRANSITION.phoneDiveRadiusPx square
   *  (viewport px). After a ride, the arrival platform. DIVE after a ride grows from here (S1). */
  getStationRect(id: SectionId): ScreenRect | null
  /** Dive into a project's station ("project:<slug>") instead of the section's own; null = the section's. Sticky (S1). */
  setDiveStation(target: TravelTarget | null): void
  // Subway ride (docs/RIDE-RUN.md; T2 implements the camera half, T4 the wiring):
  /** The trip from the current station to `to` (travel.json, extended along the project line for "project:<slug>"). */
  getTravelPath(from: SectionId, to: TravelTarget): TravelPath | null
  /** Called every frame by the master timeline: descend → ride along `path`, lead train light, line dimming. */
  /** @deprecated City final run: replaced by setTripPose (C4). */
  setRidePose(path: TravelPath, pose: Readonly<RidePose>): void
  /** City final run (C4): every frame of a trip, from the master timeline: layer split, ride, rejoin + swoop. No tween of its own.
   *  Realism run: dormant behind ?travel=split. */
  setTripPose(path: TravelPath, pose: Readonly<TripPose>): void
  // Realism run (R3/R4). All pose setters are called every frame by the master timeline; no tweens of their own.
  /** Map ↔ platform: dive to `id`'s street entrance, then down the stairs (pose 0,0 = the map view; reverse = Exit). */
  setPlatformPose(id: SectionId, pose: Readonly<PlatformPose>): void
  /** On `id`'s platform: the train arriving and opening its doors. */
  setTrainPose(id: SectionId, pose: Readonly<TrainPose>): void
  /** Screen rects (viewport CSS px) of the platform regions the DOM aligns to: the far wall (posters = page content), the LED countdown board (navigation), the train's door opening (the next platform's clip-path origin). null when not on that platform. */
  getPlatformRect(id: SectionId, region: "wall" | "board" | "door" | "exit"): ScreenRect | null
  /** THE navigation entry point (nav, zone clicks, project stations, links, keyboard). T4 builds the one
   *  master timeline here: [unfold if a page is open] → descend → ride → dive → fold. Retargets mid-ride. */
  travelTo(target: TravelTarget, opts?: { instant?: boolean }): Promise<void>
}

// ── <City> props (§2.3, owned by Lane A, consumed by everyone) ─────────────
// brief: data.city is "/data/city2.bin"; the shipped file is /data/city.bin (CTY2 format inside).
export interface CityProps {
  ref?: Ref<CityApi>
  data: { city: string; subway: string; boroughs: string; zones?: string; travel?: string; landmarks?: LandmarkDef[] } // travel: default = travel.json next to subway
  sections?: SectionDef[]
  focus?: SectionId | null
  onFocus?: (id: SectionId | null) => void
  onSectionOpen?: (id: SectionId) => void  // zone or slab clicked → page opens the section (Lane E/F)
  projects?: ProjectStation[]              // stations for the project line (Lane C), from content/projects.ts
  onProjectOpen?: (slug: string) => void   // project-line station clicked
  layerGap?: number                    // default LAYERS.gapDefault
  verticalScale?: number               // default VERTICAL.scaleDefault
  reducedMotion?: boolean
  theme?: ThemeName                    // city final run (C5): "dark" (default) | "light"; realism run: night (R1) | Google-Earth morning (R2)
  paused?: boolean                     // true → frameloop "never" (page uses IntersectionObserver)
  onReady?: () => void                 // after the first frame with data
  onProgress?: (p: number) => void     // 0..1 data-loading progress
}
