export interface SubwayRoute { id: string; color: string; shapes: [number, number][][] }
export interface Station { id: string; name: string; x: number; y: number }
export interface SubwayData { routes: SubwayRoute[]; stations: Station[] }
export interface BoroughOutline { id: string; name: string; rings: [number, number][][] }
export interface BoroughData { boroughs: BoroughOutline[] }
export interface BuildingRecord {
  cx: number; cz: number   // oriented-box centre (scene units)
  w: number; d: number     // oriented width and depth
  angle: number            // rotation.y in radians
  h: number                // height in scene units
  delay: number            // 0-1 distance from Times Square
}
export interface CityBounds {
  minX: number; maxX: number; minZ: number; maxZ: number; maxY: number
}
export interface SectionDef {
  id: string; label: string; sub?: string
  borough: string; anchor: [number, number]; accent: string
}
export interface CityProps {
  data: { city: string; subway: string; boroughs: string }
  sections?: SectionDef[]
  focus?: string | null
  onFocus?: (id: string | null) => void
  layerGap?: number
  reducedMotion?: boolean
}
