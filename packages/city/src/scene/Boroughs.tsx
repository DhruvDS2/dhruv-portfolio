import { useMemo } from "react"
import * as THREE from "three"
import type { BoroughData } from "../types"

function BoroughRing({ ring, opacity }: { ring: [number, number][]; opacity: number }) {
  const geometry = useMemo(() => {
    const pts: number[] = []
    for (const [x, y] of ring) {
      pts.push(x, 0, y)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3))
    geo.computeBoundingSphere()
    return geo
  }, [ring])

  // computeLineDistances requires a Line object; we create the geometry manually
  const lineDistGeo = useMemo(() => {
    // For LineDashedMaterial we need lineDistances attribute
    const pts: number[] = []
    for (const [x, y] of ring) {
      pts.push(x, 0, y)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3))
    // compute cumulative distances
    const dists: number[] = [0]
    for (let i = 1; i < ring.length; i++) {
      const dx = ring[i][0] - ring[i - 1][0]
      const dy = ring[i][1] - ring[i - 1][1]
      dists.push(dists[i - 1] + Math.hypot(dx, dy))
    }
    geo.setAttribute("lineDistance", new THREE.Float32BufferAttribute(dists, 1))
    return geo
  }, [ring])

  return (
    <lineLoop geometry={lineDistGeo}>
      <lineDashedMaterial color="#ffffff" transparent opacity={opacity} dashSize={30} gapSize={15} />
    </lineLoop>
  )
}

export function Boroughs({ data, opacity = 0.15 }: { data: BoroughData; opacity?: number }) {
  return (
    <>
      {data.boroughs.map(borough =>
        borough.rings.map((ring, i) => (
          <BoroughRing key={`${borough.id}-${i}`} ring={ring} opacity={opacity} />
        ))
      )}
    </>
  )
}
