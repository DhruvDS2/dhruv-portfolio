"use client"
import { useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import type { SectionDef, SectionId } from "../types"

import { project } from "../projection"

// Slab anchors come from each SectionDef's lat/lon (CITY-BUILD.md §2.6), projected
// with the shared projection — no hand-placed scene coordinates.
const BASE_Y = 10
const HOVER_Y = 24
const EASE = 0.18
const COLOR_IDLE = new THREE.Color("#2E6E5E")
const COLOR_HOVER = new THREE.Color("#3B8F79")

interface SlabItemProps {
  section: SectionDef
  onFocus?: (id: SectionId) => void
}

function SlabItem({ section, onFocus }: SlabItemProps) {
  const [x, z] = project(section.lon, section.lat)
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
  onFocus?: (id: SectionId) => void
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
