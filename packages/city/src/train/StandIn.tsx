"use client"
// R4 STAND-IN for lane R3's platform scene (packages/city/src/platform/*), so the train, the stairs camera and
// the doorway can be built and captured before R3's scene lands: grey boxes only (floor + tactile edge, back
// and far walls with a band, ceiling + light strips, track bed + rails, the stair ramp and its walls), from
// the same platforms.json. ONE instanced draw call, only for the platforms the camera shows (0 on the map).
// LANE I: delete this file and its <PlatformStandIn> mount in City.tsx when R3's <Platforms> is mounted.
import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import type { SectionId } from "../types"
import { PLATFORM } from "../constants"
import { toWorld, type PlatformGeo, type PlatformState } from "../travel/platform"

interface Box { lx: [number, number]; ly: [number, number]; lz: [number, number]; color: string }

function boxesFor(g: PlatformGeo): { m: THREE.Matrix4; color: THREE.Color }[] {
  const L = g.def.platform.lengthM / 2, w = g.def.platform.widthM / 2, H = PLATFORM.ceilingM
  const rail = g.railY - g.origin[1], tz = g.trackZ, far = tz - 2.3
  const boxes: Box[] = [
    { lx: [-L, L], ly: [rail - 0.05, 0], lz: [-w, w], color: "#7E7C77" },               // platform slab
    { lx: [-L, L], ly: [0, 0.012], lz: [-w, -w + 0.6], color: "#D9B215" },             // tactile edge
    { lx: [-L, L], ly: [0, H], lz: [w, w + 0.3], color: "#E4E1D8" },                    // back wall (tile)
    { lx: [-L, L], ly: [2.45, 2.75], lz: [w - 0.01, w], color: "#6E3428" },            // its mosaic band
    { lx: [-L, L], ly: [rail - 0.6, H], lz: [far - 0.3, far], color: "#E4E1D8" },       // far wall
    { lx: [-L, L], ly: [2.45, 2.75], lz: [far, far + 0.01], color: "#6E3428" },        // its band
    { lx: [-L, L], ly: [H, H + 0.3], lz: [far - 0.3, w + 0.3], color: "#4E5052" },      // ceiling
    { lx: [-L, L], ly: [rail - 0.6, rail - 0.2], lz: [far, -w], color: "#2A2826" },     // track bed
    { lx: [-L, L], ly: [rail - 0.18, rail], lz: [tz - 0.78, tz - 0.7], color: "#6B6157" }, // rails
    { lx: [-L, L], ly: [rail - 0.18, rail], lz: [tz + 0.7, tz + 0.78], color: "#6B6157" },
  ]
  for (let x = -L + 3; x < L; x += 6) boxes.push({ lx: [x - 1.2, x + 1.2], ly: [H - 0.08, H], lz: [-1.6, -1.4], color: "#FFFFFF" })
  const out: { m: THREE.Matrix4; color: THREE.Color }[] = []
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), g.def.platform.heading)
  for (const b of boxes) {
    const c = toWorld(g, (b.lx[0] + b.lx[1]) / 2, (b.ly[0] + b.ly[1]) / 2, (b.lz[0] + b.lz[1]) / 2)
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...c), q, new THREE.Vector3(b.lx[1] - b.lx[0], b.ly[1] - b.ly[0], b.lz[1] - b.lz[0]))
    out.push({ m, color: new THREE.Color(b.color) })
  }
  // The stairs: a ramp from the street to the platform floor, walls either side, a ceiling once below grade.
  const top = new THREE.Vector3(...g.def.stairs.top), bot = new THREE.Vector3(...g.def.stairs.bottom)
  const along = bot.clone().sub(top), len = along.length()
  const dir = along.clone().normalize()
  const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize()
  const up = new THREE.Vector3().crossVectors(side, dir).normalize()
  if (up.y < 0) { up.negate(); side.negate() }
  const basis = new THREE.Matrix4().makeBasis(dir, up, side)
  const qs = new THREE.Quaternion().setFromRotationMatrix(basis)
  const sw = g.def.stairs.widthM
  const part = (offU: number, offS: number, size: [number, number, number], color: string, from = 0, to = 1) => {
    const c = top.clone().addScaledVector(along, (from + to) / 2).addScaledVector(up, offU).addScaledVector(side, offS)
    out.push({ m: new THREE.Matrix4().compose(c, qs, new THREE.Vector3(len * (to - from), size[1], size[2])), color: new THREE.Color(color) })
  }
  part(-0.15, 0, [len, 0.3, sw], "#77736C")                    // the ramp (treads)
  part(1.2, sw / 2 + 0.15, [len, 2.7, 0.3], "#E4E1D8")         // walls
  part(1.2, -sw / 2 - 0.15, [len, 2.7, 0.3], "#E4E1D8")
  part(2.6, 0, [len, 0.25, sw + 0.6], "#4E5052", 0.25, 1)      // its ceiling, below grade only
  return out
}

export function PlatformStandIn({ state }: { state: PlatformState }) {
  const MAX = 64
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), MAX)
    m.count = 0
    m.frustumCulled = false
    m.visible = false
    return m
  }, [])
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose() }, [mesh])
  const cache = useRef(new Map<SectionId, ReturnType<typeof boxesFor>>())
  const shown = useRef("")

  useFrame(() => {
    const ids = state.visible
    const key = ids.join(",") + ":" + state.source
    if (key === shown.current) return
    shown.current = key
    let n = 0
    for (const id of ids) {
      const g = state.geo.get(id)
      if (!g) continue
      let boxes = cache.current.get(id)
      if (!boxes || state.source === "file") { boxes = boxesFor(g); cache.current.set(id, boxes) }
      for (const b of boxes) { if (n >= MAX) break; mesh.setMatrixAt(n, b.m); mesh.setColorAt(n, b.color); n++ }
    }
    mesh.count = n
    mesh.visible = n > 0
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  })
  return <primitive object={mesh} />
}
