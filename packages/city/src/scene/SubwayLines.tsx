import { useMemo } from "react"
import * as THREE from "three"
import type { SubwayRoute } from "../types"

export function SubwayLines({ routes }: { routes: SubwayRoute[] }) {
  return (
    <>
      {routes.map(route => (
        <RouteLines key={route.id} route={route} />
      ))}
    </>
  )
}

function RouteLines({ route }: { route: SubwayRoute }) {
  const geometry = useMemo(() => {
    const pts: number[] = []
    for (const shape of route.shapes) {
      for (let i = 0; i < shape.length - 1; i++) {
        pts.push(shape[i][0], 0, shape[i][1])
        pts.push(shape[i + 1][0], 0, shape[i + 1][1])
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3))
    return geo
  }, [route.shapes])

  if (route.shapes.length === 0) return null

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color={route.color} linewidth={1} />
    </lineSegments>
  )
}
