import { useMemo } from "react"
import * as THREE from "three"
import type { CityBin } from "../types"

const BIN_COLORS = ["#2A2E35", "#323840", "#3A3F47", "#4A5058"]

export function Buildings({ data }: { data: CityBin }) {
  const meshes = useMemo(() => {
    const { positions, delays: _delays, binIndices, indices, bins } = data
    return bins.map((_, binIdx) => {
      const vertMap = new Map<number, number>()
      const newPos: number[] = []
      const newIdx: number[] = []
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i], b = indices[i + 1], c = indices[i + 2]
        if (binIndices[a] !== binIdx) continue
        for (const v of [a, b, c]) {
          if (!vertMap.has(v)) {
            vertMap.set(v, newPos.length / 3)
            newPos.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2])
          }
          newIdx.push(vertMap.get(v)!)
        }
      }
      if (newPos.length === 0) return null
      const geo = new THREE.BufferGeometry()
      geo.setAttribute("position", new THREE.Float32BufferAttribute(newPos, 3))
      geo.setIndex(newIdx)
      geo.computeVertexNormals()
      const edgesGeo = new THREE.EdgesGeometry(geo)
      return { geo, edgesGeo, color: BIN_COLORS[binIdx] ?? "#3A3F47" }
    })
  }, [data])

  return (
    <>
      {meshes.map((m, i) => m && (
        <group key={i}>
          <mesh geometry={m.geo}>
            <meshLambertMaterial color={m.color} />
          </mesh>
          <lineSegments geometry={m.edgesGeo}>
            <lineBasicMaterial color="#ffffff" transparent opacity={0.08} />
          </lineSegments>
        </group>
      ))}
    </>
  )
}
