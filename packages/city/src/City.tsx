"use client"
import { Canvas } from "@react-three/fiber"
import { Suspense, useState, useEffect, useMemo } from "react"
import type { CityProps, SubwayData, BoroughData, CityBounds } from "./types"
import { loadSubway, loadBoroughs, loadCity2, type CityData } from "./loaders"
import { CameraRig } from "./scene/CameraRig"
import { project } from "./projection"
import { GridPlane } from "./scene/GridPlane"
import { SubwayLines } from "./scene/SubwayLines"
import { CityBuildings } from "./scene/Buildings"
import { Boroughs } from "./scene/Boroughs"
import { Entrances } from "./scene/Entrances"
import { SectionSlabs } from "./scene/SectionSlabs"
import { LAYERS } from "./constants"

// Axis-aligned bounds of the building data in scene units — drives both the
// plane/grid size and the camera auto-fit, so nothing is hardcoded.
function computeBounds(city: CityData | null, layerGap: number): CityBounds | null {
  if (!city) return null
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxH = 0
  const { count, data } = city
  for (let i = 0; i < count; i++) {
    const cx = data[i * 7], cz = data[i * 7 + 1]
    const halfW = data[i * 7 + 2] * 0.5, halfD = data[i * 7 + 3] * 0.5, h = data[i * 7 + 5]
    if (cx - halfW < minX) minX = cx - halfW
    if (cx + halfW > maxX) maxX = cx + halfW
    if (cz - halfD < minZ) minZ = cz - halfD
    if (cz + halfD > maxZ) maxZ = cz + halfD
    if (h > maxH) maxH = h
  }
  return { minX, maxX, minZ, maxZ, maxY: layerGap + maxH }
}

// The default "tight core" frame: Central Park South (59th St) down through FiDi,
// over to Downtown Brooklyn. Derived from real lat/lon anchors via the shared
// projection (not hardcoded scene numbers). Uptown Manhattan falls north of this
// box and runs off the top edge at fit zoom; zooming out reveals the whole island.
const CORE = { north: 40.7664, south: 40.6880, west: -74.0200, east: -73.9500 }
function coreBox(fullBounds: CityBounds | null): CityBounds | null {
  if (!fullBounds) return null
  const [xW, zN] = project(CORE.west, CORE.north)
  const [xE, zS] = project(CORE.east, CORE.south)
  return {
    minX: Math.min(xW, xE), maxX: Math.max(xW, xE),
    minZ: Math.min(zN, zS), maxZ: Math.max(zN, zS),
    maxY: fullBounds.maxY,
  }
}

export function City({ data, sections, onFocus, layerGap = LAYERS.gapDefault, reducedMotion = false }: CityProps) {
  const [cityData, setCityData] = useState<CityData | null>(null)
  const [subwayData, setSubwayData] = useState<SubwayData | null>(null)
  const [boroughData, setBoroughData] = useState<BoroughData | null>(null)

  useEffect(() => {
    loadCity2(data.city).then(d => { if (d) setCityData(d) }).catch(() => {})
    loadSubway(data.subway).then(d => { if (d) setSubwayData(d) }).catch(() => {})
    loadBoroughs(data.boroughs).then(d => { if (d) setBoroughData(d) }).catch(() => {})
  }, [data.city, data.subway, data.boroughs])

  const bounds = useMemo(() => computeBounds(cityData, layerGap), [cityData, layerGap])
  const focusBox = useMemo(() => coreBox(bounds), [bounds])
  const planeSize = useMemo(() => {
    if (!bounds) return 8000
    const span = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ)
    return Math.ceil((span * 1.2) / 500) * 500
  }, [bounds])
  const divisions = Math.round(planeSize / 130)

  return (
    <Canvas
      orthographic
      camera={{ near: -10000, far: 10000 }}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: false }}
      style={{ background: "#050607", width: "100%", height: "100%" }}
    >
      <Suspense fallback={null}>
        <ambientLight intensity={0.5} />
        <directionalLight position={[300, 500, 300]} intensity={0.9} />
        <directionalLight position={[0, -200, 0]} intensity={0.15} color="#3A3F47" />
        <CameraRig reducedMotion={reducedMotion} bounds={bounds} focusBox={focusBox} />
        {/* L1 — underground */}
        <group position={[0, 0, 0]}>
          <GridPlane size={planeSize} divisions={divisions} fillColor="#0C0E10" fillOpacity={0.42} gridOpacity={0.045} />
          {boroughData && <Boroughs data={boroughData} opacity={0.08} />}
          {subwayData && <SubwayLines routes={subwayData.routes} />}
        </group>
        {subwayData && <Entrances stations={subwayData.stations} layerGap={layerGap} />}
        {/* L2 — street level */}
        <group position={[0, layerGap, 0]}>
          <GridPlane size={planeSize} divisions={divisions} fillColor="#0C0E10" fillOpacity={0.42} gridOpacity={0.035} />
          {boroughData && <Boroughs data={boroughData} />}
          {cityData && <CityBuildings city={cityData} reducedMotion={reducedMotion} />}
          {sections && <SectionSlabs sections={sections} onFocus={onFocus} />}
        </group>
      </Suspense>
    </Canvas>
  )
}
