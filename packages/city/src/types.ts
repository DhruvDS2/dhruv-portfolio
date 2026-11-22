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
export interface LandmarkDef { id: string; name: string; lat: number; lon: number; heightM: number; tier: 1 | 2; model?: "esb" | "chrysler" | "owtc" | "432park" | "vanderbilt" | "flatiron" }

// Station dive (docs/TRANSITIONS-RUN.md). FROZEN contract.
export type TransitionPhase = "ride" | "dive" | "fold" | "unfold" | "undive"
export interface ScreenRect { x: number; y: number; width: number; height: number } // CSS px, viewport space

// Exposed by <City> via ref; used by the page and interaction lanes.
export interface CityApi {
  flyTo(id: SectionId | "home", opts?: { instant?: boolean }): Promise<void>
  setFocus(id: SectionId | null): void
  resetView(): void
  onHover?(id: SectionId | null): void
  // Station dive (S1 implements; S2/S4 consume; stubs until S1 lands):
  getLabelRect(id: SectionId): ScreenRect | null            // zone label slab on screen (Vector3.project)
  frameBand(id: SectionId, rect: ScreenRect): Promise<void>  // centre the station inside the page's header band
  setRenderRegion(rect: ScreenRect | null): void             // scissor to the band (30fps cap); null = full canvas
}

// ── <City> props (§2.3, owned by Lane A, consumed by everyone) ─────────────
// brief: data.city is "/data/city2.bin"; the shipped file is /data/city.bin (CTY2 format inside).
export interface CityProps {
  ref?: Ref<CityApi>
  data: { city: string; subway: string; boroughs: string; zones?: string; landmarks?: LandmarkDef[] }
  sections?: SectionDef[]
  focus?: SectionId | null
  onFocus?: (id: SectionId | null) => void
  onSectionOpen?: (id: SectionId) => void  // zone or slab clicked → page opens the section (Lane E/F)
  projects?: ProjectStation[]              // stations for the project line (Lane C), from content/projects.ts
  onProjectOpen?: (slug: string) => void   // project-line station clicked
  layerGap?: number                    // default LAYERS.gapDefault
  verticalScale?: number               // default VERTICAL.scaleDefault
  reducedMotion?: boolean
  paused?: boolean                     // true → frameloop "never" (page uses IntersectionObserver)
  onReady?: () => void                 // after the first frame with data
  onProgress?: (p: number) => void     // 0..1 data-loading progress
}
