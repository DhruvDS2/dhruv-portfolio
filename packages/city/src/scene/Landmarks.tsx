"use client"
import { useMemo, useRef, useEffect } from "react"
import * as THREE from "three"

// Seeded PRNG so fabric blocks are deterministic
function seededRng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1) >>> 0
    s = (s ^ (s + (Math.imul(s ^ (s >>> 7), s | 61) >>> 0))) >>> 0
    s = (s ^ (s >>> 14)) >>> 0
    return s / 0x100000000
  }
}

interface Block { x: number; z: number; h: number; w: number; d: number }

function buildFabric(): Block[] {
  const rng = seededRng(42)
  const blocks: Block[] = []

  const zones: Array<{ xMin: number; xMax: number; zMin: number; zMax: number; n: number }> = [
    // Chelsea / Flatiron / Gramercy
    { xMin: -1600, xMax:  600, zMin: -3200, zMax: -1600, n: 30 },
    // Midtown core — Times Sq to Grand Central
    { xMin: -1000, xMax:  900, zMin: -1600, zMax:  -100, n: 50 },
    // Hudson Yards / Hell's Kitchen
    { xMin: -2200, xMax: -800, zMin: -1200, zMax:   300, n: 25 },
    // Midtown East / Turtle Bay / Sutton Place
    { xMin:   900, xMax: 1800, zMin: -1300, zMax:   200, n: 20 },
    // Upper West / Upper East
    { xMin: -1300, xMax:  900, zMin:   100, zMax:  2200, n: 25 },
    // Downtown Brooklyn
    { xMin: -1600, xMax:  300, zMin: -9800, zMax: -7200, n: 22 },
    // Queens LIC
    { xMin:  2000, xMax: 4800, zMin: -3000, zMax:  -300, n: 15 },
  ]

  for (const zone of zones) {
    for (let i = 0; i < zone.n; i++) {
      blocks.push({
        x: zone.xMin + rng() * (zone.xMax - zone.xMin),
        z: zone.zMin + rng() * (zone.zMax - zone.zMin),
        h: 40 + rng() * 90,
        w: 55 + rng() * 55,
        d: 55 + rng() * 55,
      })
    }
  }
  return blocks
}

// Positions from lat/lon using same projection as build-subway.mjs
// LON0=-73.9855, LAT0=40.758, K=111320, cosLat≈0.75684
// x = (lon - LON0) * cosLat * K   z = (lat - LAT0) * K
interface Lm { id: string; x: number; z: number; h: number; w: number; d: number }

// Heights are 2× real-world to read clearly at isometric zoom (art direction, not strict scale)
const LANDMARKS: Lm[] = [
  { id: "wtc1",   x: -2350, z: -5041, h: 540, w: 110, d: 110 }, // One World Trade Center  541m
  { id: "esb",    x:    -8, z: -1069, h: 440, w:  80, d:  80 }, // Empire State Building   443m
  { id: "chrys",  x:   842, z:  -712, h: 320, w:  60, d:  60 }, // Chrysler Building        319m
  { id: "1vand",  x:   497, z:  -590, h: 425, w:  65, d:  65 }, // One Vanderbilt           427m
  { id: "cpt",    x:   362, z:   879, h: 470, w:  55, d:  55 }, // Central Park Tower       472m
  { id: "hud30",  x: -1423, z:  -445, h: 385, w:  70, d:  70 }, // 30 Hudson Yards          387m
  { id: "rock30", x:   573, z:    78, h: 260, w:  65, d:  65 }, // 30 Rockefeller Plaza     260m
  { id: "flat",   x:  -354, z: -1881, h:  88, w:  40, d:  90 }, // Flatiron Building         87m
  { id: "wool",   x: -1920, z: -5097, h: 240, w:  55, d:  55 }, // Woolworth Building       241m
  { id: "oculus", x: -2333, z: -5164, h:  60, w: 120, d:  60 }, // The Oculus
]

export function Landmarks() {
  const fabric = useMemo(buildFabric, [])
  const meshRef = useRef<THREE.InstancedMesh | null>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  useEffect(() => {
    const m = meshRef.current
    if (!m) return
    fabric.forEach((b, i) => {
      dummy.position.set(b.x, b.h / 2, b.z)
      dummy.scale.set(b.w, b.h, b.d)
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  }, [fabric, dummy])

  const lmGeos = useMemo(() =>
    LANDMARKS.map(lm => ({
      ...lm,
      geo: new THREE.BoxGeometry(lm.w, lm.h, lm.d),
      edges: new THREE.EdgesGeometry(new THREE.BoxGeometry(lm.w, lm.h, lm.d)),
    }))
  , [])

  return (
    <>
      {/* Urban fabric — one draw call for all background blocks */}
      <instancedMesh
        ref={meshRef}
        args={[undefined, undefined, fabric.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshLambertMaterial color="#1E2A36" />
      </instancedMesh>

      {/* Landmark buildings */}
      {lmGeos.map(lm => (
        <group key={lm.id} position={[lm.x, lm.h / 2, lm.z]}>
          <mesh geometry={lm.geo}>
            <meshLambertMaterial color="#2E4A60" />
          </mesh>
          <lineSegments geometry={lm.edges}>
            <lineBasicMaterial color="#ffffff" transparent opacity={0.55} />
          </lineSegments>
        </group>
      ))}
    </>
  )
}
