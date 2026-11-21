import { useMemo } from "react"
import * as THREE from "three"

// Renders a grid on the XZ plane. One draw call.
export function GridPlane({ size = 2000, divisions = 40 }: { size?: number; divisions?: number }) {
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    const pts: number[] = []
    const step = size / divisions
    const half = size / 2
    for (let i = 0; i <= divisions; i++) {
      const p = -half + i * step
      pts.push(-half, 0, p,  half, 0, p)  // along X
      pts.push(p, 0, -half,  p, 0, half)  // along Z
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3))
    return geo
  }, [size, divisions])
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[size, size]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.045} depthWrite={false} />
      </mesh>
      <lineSegments geometry={geometry}>
        <lineBasicMaterial color="#ffffff" transparent opacity={0.065} />
      </lineSegments>
    </group>
  )
}
