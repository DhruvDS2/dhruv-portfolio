"use client"
import { useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import type { SectionDef } from "../types"

import { project } from "../projection"

const POSITIONS: Record<string, [number, number]> = {
  about:      project(-73.9857, 40.758),
  projects:   project(-73.990,  40.692),
  experience: project(-73.907,  40.837),
  travel:     project(-73.794,  40.728),
  interests:  project(-74.151,  40.579),
  sayhi:      project(-73.990,  40.750),
}

const BASE_Y = 10
const HOVER_Y = 24
const EASE = 0.18
const COLOR_IDLE = new THREE.Color("#2E6E5E")
const COLOR_HOVER = new THREE.Color("#3B8F79")

interface SlabItemProps {
  section: SectionDef
  onFocus?: (id: string) => void
}

function SlabItem({ section, onFocus }: SlabItemProps) {
  const [x, z] = POSITIONS[section.id] ?? [0, 0]
  const meshRef = useRef<THREE.Mesh>(null)
  const matRef = useRef<THREE.MeshLambertMaterial>(null)
  const hoverRef = useRef(false)

  useFrame(() => {
    const mesh = meshRef.current
    const mat = matRef.current
    if (!mesh || !mat) return
    const targetY = hoverRef.current ? HOVER_Y : BASE_Y
    mesh.position.y += (targetY - mesh.position.y) * EASE
    mat.color.lerp(hoverRef.current ? COLOR_HOVER : COLOR_IDLE, EASE)
  })

  return (
    <mesh
      ref={meshRef}
      position={[x, BASE_Y, z]}
      onPointerOver={() => { hoverRef.current = true }}
      onPointerOut={() => { hoverRef.current = false }}
      onClick={() => onFocus?.(section.id)}
    >
      <boxGeometry args={[300, 20, 150]} />
      <meshLambertMaterial ref={matRef} color="#2E6E5E" />
    </mesh>
  )
}

export interface SectionSlabsProps {
  sections: SectionDef[]
  onFocus?: (id: string) => void
}

export function SectionSlabs({ sections, onFocus }: SectionSlabsProps) {
  return (
    <>
      {sections.map((s) => (
        <SlabItem key={s.id} section={s} onFocus={onFocus} />
      ))}
    </>
  )
}
