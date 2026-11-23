"use client"
// Zone label slabs: the TEXT (zones v2 Lane E; replaces the teal 300 × 20 × 150 m boxes). Mounted in the
// street layer (L2) group. The slab itself (teal top face, the route bullet's disc, the side band and
// the stem down to the anchor) is drawn by the zone layer's tint mesh (zones/index.tsx), from the same
// per-frame layout (zones/state.ts), so face and text never disagree by a pixel.
//
//   text     the bullet letter (white or #0B0B0B, whichever contrasts more), the section name (ink) and the
//            subtitle (ink at ZONE_LABEL.subOpacity), JetBrains Mono, constant CSS px (desktop 11/13/11,
//            phones 10/11 without the subtitle), billboarded upright and drawn over everything (depthTest
//            off) in ONE troika BatchedText draw call. Troika text only, never drei <Html>.
//   anchors  ZONES (constants.ts) at street level: zones/labelAnchor.ts is the one source for the slab
//            and for CityApi.getLabelRect (lane S1). `sections` only picks which zones get a label.
//   events   none here: the zone layer's pick covers the slab (hover lifts it ZONE_STYLE.labelLiftPx,
//            a click opens the section through Zones' onOpen).
import { Suspense, useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { Text } from "@react-three/drei"
import * as THREE from "three"
import { BatchedText, type Text as TroikaText } from "troika-three-text"
import type { SectionDef, SectionId } from "../types"
import { COLORS, ZONES } from "../constants"
import { LABEL_STYLE } from "./labels/config"
import { ZONE_LABEL } from "../zones/labelAnchor"
import { ZONE_ORDER, stepZones, zoneScene } from "../zones/state"
import { pxPerUnitAt, viewCamera } from "../view"
import { crownObstacles } from "./labels/crowns"

// troika reads a member's colour as sRGB hex bytes, unpacks them as LINEAR values and the material then
// encodes to sRGB, so pass the linear components to land the token on screen (as LandmarkLabels does).
function batchHex(css: string) {
  const c = new THREE.Color(css)
  const b = (v: number) => Math.min(255, Math.round(v * 256))
  return (b(c.r) << 16) | (b(c.g) << 8) | b(c.b)
}
const INK = batchHex(COLORS.ink)
// The route bullet's letter, as @dhruv/ui's bulletInk: black on the N Q R W yellow, white otherwise.
// Same rule as @dhruv/ui ink.ts (bulletInk): white or #0B0B0B, whichever contrasts more (WCAG 1.4.3;
// p3-to-i #2). Inlined, not imported: @dhruv/ui already imports @dhruv/city/constants.
const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
}
const inkFor = (accent: string) => (1.05 / (lum(accent) + 0.05) >= (lum(accent) + 0.05) / (lum("#0B0B0B") + 0.05) ? "#FFFFFF" : "#0B0B0B")
const letterInk = (accent: string) => batchHex(inkFor(accent))

// Members per zone, in draw order: letter, name, subtitle. Font sizes are the desktop px; phones scale.
const PARTS = 3
const D = ZONE_LABEL.desktop.full
const BASE_PX = [D.letterPx, D.namePx, D.subPx] as const

// Scratch (no per-frame allocation).
const _right = new THREE.Vector3()
const _up = new THREE.Vector3()
const _anchor = new THREE.Vector3()
const _world = new THREE.Vector3()

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
}

export interface SectionSlabsProps {
  sections: SectionDef[]
  /** Kept for <City>'s mount; slab clicks go through the zone layer's onOpen (CityProps.onSectionOpen). */
  onFocus?: (id: SectionId) => void
}

export function SectionSlabs({ sections }: SectionSlabsProps) {
  const scene = useThree(s => s.scene)
  const zs = useMemo(() => zoneScene(scene), [scene])
  const groupRef = useRef<THREE.Group>(null)
  const shown = useMemo(() => {
    const ids = new Set(sections.map(s => s.id))
    return ZONES.map(z => ids.has(z.id))
  }, [sections])

  const { batch, material } = useMemo(() => {
    const material = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false , fog: false})
    const batch = new BatchedText()
    batch.material = material
    batch.frustumCulled = false
    batch.renderOrder = ZONE_ORDER.label
    return { batch, material }
  }, [])
  useEffect(() => () => { batch.dispose(); material.dispose() }, [batch, material])
  const members = useRef<(TroikaText | null)[]>([])

  useFrame((state, delta) => {
    const group = groupRef.current
    if (!group) return
    if (zs.reducedMotion === null) zs.reducedMotion = prefersReducedMotion() // no zone layer mounted
    const layer = group.parent ?? group
    layer.updateWorldMatrix(true, false)
    // The camera that draws the frame (decision 77: the perspective map camera, view.ts); r3f's own otherwise.
    const cam = (viewCamera() ?? state.camera) as THREE.Camera
    cam.updateMatrixWorld()
    stepZones(zs, {
      camera: cam, width: state.size.width, height: state.size.height,
      layerMatrix: layer.matrixWorld, time: state.clock.elapsedTime, delta, frame: state.gl.info.render.frame,
      crowns: crownObstacles(state.scene),
    })
    _right.set(1, 0, 0).applyQuaternion(cam.quaternion)
    _up.set(0, 1, 0).applyQuaternion(cam.quaternion)

    for (let i = 0; i < ZONES.length; i++) {
      const slot = zs.slots[i], l = slot.layout, b = slot.boxes
      const a = shown[i] && l ? zs.alpha[i] : 0
      _anchor.fromArray(zs.anchors, i * 3)
      // CSS px per world unit at the anchor (perspective: its depth; orthographic: the zoom), view.ts.
      _world.copy(_anchor).applyMatrix4(layer.matrixWorld)
      const zoom = pxPerUnitAt(_world.x, _world.y, _world.z) || 1
      for (let k = 0; k < PARTS; k++) {
        const m = members.current[i * PARTS + k]
        if (!m) continue
        if (!l || a <= 0) { m.fillOpacity = 0; continue }
        // Where the glyph's anchor goes (canvas CSS px, y down), and its size.
        let x = 0, y = 0, px = 0, alpha = a
        if (k === 0) { x = b.faceX + l.bulletX; y = b.faceY + l.letterBaseline; px = l.letterPx }
        else if (k === 1) { x = b.faceX + l.nameX; y = b.faceY + l.nameBaseline; px = l.namePx }
        else { x = b.faceX + l.subX; y = b.faceY + l.subBaseline; px = l.subPx; alpha = a * ZONE_LABEL.subOpacity }
        if (px <= 0) { m.fillOpacity = 0; continue }
        // Billboard: upright, facing the camera; 1 local unit = 1 CSS px at this zoom.
        const dx = (x - slot.ax) / zoom, dy = -(y - slot.ay) / zoom
        m.position.copy(_anchor).addScaledVector(_right, dx).addScaledVector(_up, dy)
        m.quaternion.copy(cam.quaternion)
        m.scale.setScalar(px / BASE_PX[k] / zoom)
        m.fillOpacity = alpha
      }
    }
  })

  return (
    <group ref={groupRef}>
      <Suspense fallback={null}>
        <primitive object={batch}>
          {ZONES.flatMap((z, i) => [
            <Text key={`${z.id}-letter`} ref={(m: TroikaText | null) => { if (m && members.current[i * PARTS] !== m) m.fillOpacity = 0; members.current[i * PARTS] = m }}
              font={LABEL_STYLE.fontUrl} fontSize={BASE_PX[0]} color={letterInk(z.accent)} anchorX="center" anchorY="bottom-baseline">
              {z.letter}
            </Text>,
            <Text key={`${z.id}-name`} ref={(m: TroikaText | null) => { if (m && members.current[i * PARTS + 1] !== m) m.fillOpacity = 0; members.current[i * PARTS + 1] = m }}
              font={LABEL_STYLE.fontUrl} fontSize={BASE_PX[1]} color={INK} anchorX="left" anchorY="bottom-baseline">
              {z.label}
            </Text>,
            <Text key={`${z.id}-sub`} ref={(m: TroikaText | null) => { if (m && members.current[i * PARTS + 2] !== m) m.fillOpacity = 0; members.current[i * PARTS + 2] = m }}
              font={LABEL_STYLE.fontUrl} fontSize={BASE_PX[2]} color={INK} anchorX="left" anchorY="bottom-baseline">
              {z.subtitle}
            </Text>,
          ])}
        </primitive>
      </Suspense>
    </group>
  )
}
