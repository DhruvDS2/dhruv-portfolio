"use client"
import { Canvas } from "@react-three/fiber"
import { Suspense, useState, useEffect, useMemo } from "react"
import type { CityProps, SubwayData, BoroughData } from "./types"
import { loadSubway, loadBoroughs, loadCity2, type CityData } from "./loaders"
import { CameraRig } from "./scene/CameraRig"
import { GridPlane } from "./scene/GridPlane"
import { SubwayLines } from "./scene/SubwayLines"
import { CityBuildings } from "./scene/Buildings"
import { Boroughs } from "./scene/Boroughs"
import { Entrances } from "./scene/Entrances"
import { SectionSlabs } from "./scene/SectionSlabs"

// Bounds of the building data in scene units — drives the plane/grid size so
// nothing is hardcoded. Returns a square size centred on the origin that covers
// the whole city with ~12% margin.
function cityExtent(city: CityData | null): number {
  if (!city) return 8000
  let maxAbs = 0
  const { count, data } = city
  for (let i = 0; i < count; i++) {
    const cx = Math.abs(data[i * 7]) + data[i * 7 + 2] * 0.5
    const cz = Math.abs(data[i * 7 + 1]) + data[i * 7 + 3] * 0.5
    if (cx > maxAbs) maxAbs = cx
    if (cz > maxAbs) maxAbs = cz
  }
  return Math.ceil((maxAbs * 2 * 1.12) / 500) * 500
}

export function City({ data, sections, onFocus, layerGap = 160, reducedMotion = false }: CityProps) {
  const [cityData, setCityData] = useState<CityData | null>(null)
  const [subwayData, setSubwayData] = useState<SubwayData | null>(null)
  const [boroughData, setBoroughData] = useState<BoroughData | null>(null)

  useEffect(() => {
    loadCity2(data.city).then(d => { if (d) setCityData(d) }).catch(() => {})
    loadSubway(data.subway).then(d => { if (d) setSubwayData(d) }).catch(() => {})
    loadBoroughs(data.boroughs).then(d => { if (d) setBoroughData(d) }).catch(() => {})
  }, [data.city, data.subway, data.boroughs])

  const planeSize = useMemo(() => cityExtent(cityData), [cityData])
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
        <CameraRig reducedMotion={reducedMotion} />
        {/* L1 — underground */}
        <group position={[0, 0, 0]}>
          <GridPlane size={planeSize} divisions={divisions} fillColor="#0C0E10" fillOpacity={0.42} gridOpacity={0.045} />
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
