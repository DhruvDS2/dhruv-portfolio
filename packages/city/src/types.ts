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
}
export interface CityBounds {
  minX: number; maxX: number; minZ: number; maxZ: number; maxY: number
}

// ── Sections and landmarks (§2.2, §2.5, §2.6) ───────────────────────────────
export type SectionId = "about" | "projects" | "experience" | "travel" | "interests" | "sayhi"
export interface SectionDef { id: SectionId; label: string; place: string; lat: number; lon: number; accent: string; letter: string }
export interface LandmarkDef { id: string; name: string; lat: number; lon: number; heightM: number; tier: 1 | 2; model?: "esb" | "chrysler" | "owtc" | "432park" | "vanderbilt" | "flatiron" }

// Exposed by <City> via ref; used by the page and interaction lanes (Phase 2).
export interface CityApi {
  flyTo(id: SectionId | "home", opts?: { instant?: boolean }): Promise<void>
  setFocus(id: SectionId | null): void
  resetView(): void
  onHover?(id: SectionId | null): void
}

// ── <City> props (§2.3, owned by Lane A, consumed by everyone) ─────────────
// brief: data.city is "/data/city2.bin"; the shipped file is /data/city.bin (CTY2 format inside).
export interface CityProps {
  ref?: Ref<CityApi>
  data: { city: string; subway: string; boroughs: string; landmarks?: LandmarkDef[] }
  sections?: SectionDef[]
  focus?: SectionId | null
  onFocus?: (id: SectionId | null) => void
  layerGap?: number                    // default LAYERS.gapDefault
  verticalScale?: number               // default VERTICAL.scaleDefault
  reducedMotion?: boolean
  paused?: boolean                     // true → frameloop "never" (page uses IntersectionObserver)
  onReady?: () => void                 // after the first frame with data
  onProgress?: (p: number) => void     // 0..1 data-loading progress
}
