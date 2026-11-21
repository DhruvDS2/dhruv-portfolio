"use client"
import { useMemo, useRef, useLayoutEffect } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import type { CityData } from "../loaders"

// Flat face-by-normal shading — no lighting noise. Colors come straight from
// DESIGN.md tokens. The world normal includes the per-instance rotation (and
// scale, which is harmless for the axis-aligned box faces). A uRise uniform
// scales local y to grow each building up from the ground, staggered from
// Times Square by aDelay.
const vertexShader = /* glsl */ `
  attribute float aDelay;
  attribute float aHeight;
  uniform float uRise;
  varying vec3 vWorldNormal;
  varying float vHeight;

  void main() {
    vHeight = aHeight;
    // world-space normal including the instanceMatrix rotation (correction 2)
    vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);

    // rise: box base is at local y=0 (geometry translated +0.5), so scaling
    // local y grows the building upward from the ground.
    float progress = clamp((uRise - aDelay * 0.6) / 0.4, 0.0, 1.0);
    float eased = 1.0 - pow(1.0 - progress, 3.0);
    vec3 pos = position;
    pos.y *= eased;

    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vWorldNormal;
  varying float vHeight;

  void main() {
    vec3 n = normalize(vWorldNormal);
    float ny = abs(n.y);
    vec3 color;
    if (ny > 0.5) {
      // top face: #3A3F47 (short) → #4A505A (tall)
      color = mix(vec3(0.227, 0.247, 0.278), vec3(0.290, 0.314, 0.353), clamp(vHeight / 300.0, 0.0, 1.0));
    } else {
      // side faces: #1A1D21 (dark) → #22262B (lit), by orientation to the sun
      float side = dot(normalize(n.xz), vec2(0.707, 0.707));
      color = mix(vec3(0.102, 0.114, 0.129), vec3(0.133, 0.149, 0.169), clamp(side * 0.5 + 0.5, 0.0, 1.0));
    }
    gl_FragColor = vec4(color, 1.0);
  }
`

// One InstancedMesh for every Manhattan building — a single draw call.
// Interface contract (orchestrator, Phase 1): Lane A passes verticalScale from <City>;
// Lane B implements it (heights in metres × verticalScale × UNITS_PER_METRE).
export function CityBuildings({ city, reducedMotion = false }: { city: CityData; reducedMotion?: boolean; verticalScale?: number }) {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const riseStart = useRef<number | null>(null)

  const geometry = useMemo(() => {
    const geo = new THREE.BoxGeometry(1, 1, 1)
    geo.translate(0, 0.5, 0) // base at local y=0 so the rise grows upward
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

  const material = useMemo(() => new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { uRise: { value: reducedMotion ? 1 : 0 } },
  }), [reducedMotion])

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const { count, data } = city
    const dummy = new THREE.Object3D()
    for (let i = 0; i < count; i++) {
      const o = i * 7
      dummy.position.set(data[o], 0, data[o + 1])
      dummy.rotation.set(0, data[o + 4], 0)
      dummy.scale.set(data[o + 2], data[o + 5], data[o + 3])
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.count = count
  }, [city])

  // Rise intro: 0 → 1 over 1.8s, once on mount. Skipped under reduced motion.
  useFrame(({ clock }) => {
    if (reducedMotion) return
    const u = material.uniforms.uRise
    if (u.value >= 1) return
    if (riseStart.current === null) riseStart.current = clock.elapsedTime
    u.value = Math.min((clock.elapsedTime - riseStart.current) / 1.8, 1)
  })

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, city.count]}
      frustumCulled={false}
    />
  )
}
