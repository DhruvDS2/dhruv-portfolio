"use client"
// Zones v2 mount point. OWNED BY LANE E (zone rendering). Contract props below are frozen;
// internals are Lane E's. Until Lane E lands this renders nothing.
import type { SectionId } from "../types"

export interface ZonesProps {
  url: string                       // /data/zones.json (ZoneRings[])
  verticalScale: number
  reducedMotion: boolean
  onOpen?: (id: SectionId) => void  // click → page opens the section (and CityApi.flyTo when it exists)
}

export function Zones(_props: ZonesProps) {
  return null
}
