"use client"
import { useMemo, useRef, useLayoutEffect } from "react"
import * as THREE from "three"
import type { CityData } from "../loaders"

// One InstancedMesh for every Manhattan building — a single draw call.
// The unit box is translated +0.5 so its base sits at local y=0; instances are
// positioned at y=0 and scaled by height, so the step-2 rise shader can grow
// each building up from the ground by scaling local y.
export function CityBuildings({ city }: { city: CityData }) {
  const meshRef = useRef<THREE.InstancedMesh>(null)

  // Geometry carries the per-instance attributes (aDelay, aHeight) the shader reads.
  const geometry = useMemo(() => {
    const geo = new THREE.BoxGeometry(1, 1, 1)
    geo.translate(0, 0.5, 0)
    const { count, data } = city
    const delay = new Float32Array(count)
    const height = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      height[i] = data[i * 7 + 5]
      delay[i] = data[i * 7 + 6]
    }
    geo.setAttribute("aHeight", new THREE.InstancedBufferAttribute(height, 1))
    geo.setAttribute("aDelay", new THREE.InstancedBufferAttribute(delay, 1))
    return geo
  }, [city])

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const { count, data } = city
    const dummy = new THREE.Object3D()
    for (let i = 0; i < count; i++) {
      const o = i * 7
      const cx = data[o], cz = data[o + 1], w = data[o + 2], d = data[o + 3]
      const angle = data[o + 4], h = data[o + 5]
      dummy.position.set(cx, 0, cz)
      dummy.rotation.set(0, angle, 0)
      dummy.scale.set(w, h, d)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.count = count
  }, [city])

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, undefined, city.count]}
      frustumCulled={false}
    >
      <meshLambertMaterial color="#2A2E35" />
    </instancedMesh>
  )
}
