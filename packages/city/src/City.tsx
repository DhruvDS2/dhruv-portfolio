"use client"
import { Canvas } from "@react-three/fiber"
import { Suspense, useState, useEffect } from "react"
import type { CityProps, SubwayData, BoroughData } from "./types"
import { loadSubway, loadBoroughs, loadCity2, type CityData } from "./loaders"
import { CameraRig } from "./scene/CameraRig"
import { GridPlane } from "./scene/GridPlane"
import { SubwayLines } from "./scene/SubwayLines"
import { CityBuildings } from "./scene/Buildings"
import { Boroughs } from "./scene/Boroughs"
import { Entrances } from "./scene/Entrances"
import { SectionSlabs } from "./scene/SectionSlabs"

export function City({ data, sections, onFocus, layerGap = 160, reducedMotion = false }: CityProps) {
  const [cityData, setCityData] = useState<CityData | null>(null)
  const [subwayData, setSubwayData] = useState<SubwayData | null>(null)
  const [boroughData, setBoroughData] = useState<BoroughData | null>(null)

  useEffect(() => {
    loadCity2(data.city).then(d => { if (d) setCityData(d) }).catch(() => {})
    loadSubway(data.subway).then(d => { if (d) setSubwayData(d) }).catch(() => {})
    loadBoroughs(data.boroughs).then(d => { if (d) setBoroughData(d) }).catch(() => {})
  }, [data.city, data.subway, data.boroughs])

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
          <GridPlane size={8000} divisions={60} />
          {subwayData && <SubwayLines routes={subwayData.routes} />}
        </group>
        {subwayData && <Entrances stations={subwayData.stations} layerGap={layerGap} />}
        {/* L2 — street level */}
        <group position={[0, layerGap, 0]}>
          <GridPlane size={8000} divisions={60} />
          {boroughData && <Boroughs data={boroughData} />}
          {cityData && <CityBuildings city={cityData} />}
          {sections && <SectionSlabs sections={sections} onFocus={onFocus} />}
        </group>
      </Suspense>
    </Canvas>
  )
}
