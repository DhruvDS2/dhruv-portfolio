import { useMemo } from "react"
import * as THREE from "three"
import type { Station } from "../types"

interface EntrancesProps {
  stations: Station[]
  layerGap: number
}

export function Entrances({ stations, layerGap }: EntrancesProps) {
  const geometry = useMemo(() => {
    const filtered = stations.filter(
      s => s.x >= -3500 && s.x <= 4500 && s.y >= -8000 && s.y <= 10000
    )

    const positions: number[] = []
    const lineDistances: number[] = []

    for (const s of filtered) {
      positions.push(s.x, 0, s.y)
      lineDistances.push(0)
      positions.push(s.x, layerGap, s.y)
      lineDistances.push(layerGap)
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute("lineDistance", new THREE.Float32BufferAttribute(lineDistances, 1))
    return geo
  }, [stations, layerGap])

  return (
    <lineSegments geometry={geometry}>
      <lineDashedMaterial
        color="#E8A33D"
        transparent
        opacity={0.7}
        dashSize={8}
        gapSize={6}
      />
    </lineSegments>
  )
}
