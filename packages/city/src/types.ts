export interface SubwayRoute { id: string; color: string; shapes: [number, number][][] }
export interface Station { id: string; name: string; x: number; y: number }
export interface SubwayData { routes: SubwayRoute[]; stations: Station[] }
export interface BoroughOutline { id: string; name: string; rings: [number, number][][] }
export interface BoroughData { boroughs: BoroughOutline[] }
export interface HeightBin { min: number; max: number }
export interface CityBin {
  positions: Float32Array   // flat x,y,z per vertex (Three.js coords: x=projX, y=height, z=projY)
  delays: Float32Array      // aDelay 0-1
  binIndices: Uint8Array    // which height bin per vertex
  indices: Uint32Array
  bins: HeightBin[]
}
export interface SectionDef {
  id: string; label: string; sub?: string
  borough: string; anchor: [number, number]; accent: string
}
export interface CityProps {
  data: { city?: string; subway: string; boroughs: string }
  sections?: SectionDef[]
  focus?: string | null
  onFocus?: (id: string | null) => void
  layerGap?: number
  reducedMotion?: boolean
}
