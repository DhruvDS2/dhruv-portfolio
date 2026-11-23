"use client"
// Landmark markers and labels (v1 part 5, CITY-BUILD.md B4). Mounted inside the street
// layer (L2) group, so y = 0 is street level.
//
//   markers  one instanced mesh: a 6px teal square on each landmark's roof, plus the red
//            "you are here" ring (2s loop, off under reduced motion) at the station the next
//            trip leaves from: <html data-travel-at="<section>"> (lane T4, apps/web lib/travel.ts)
//            → that section's RIDE_STATIONS stop, the centroid of its GTFS stops in subway.json.
//            One ring instance per section, only the active one visible; Times Sq (about)
//            before any trip, or if subway.json is missing (then on the Times Square marker)
//   labels   drei <Text> (troika SDF, self-hosted JetBrains Mono) batched by troika's
//            BatchedText into ONE draw call, billboarded upright, a constant 11 CSS px
//            (10 on phones), drawn on top of the buildings (depthTest off), kept off the
//            hero copy (desktop: FRAMING.desktopCopyPx; phones: the copy's measured fade,
//            labels/keepout.ts); the text (troika's glyph pass and SDF warm-up) mounts when the
//            main thread is first idle after the scene appears (labels/preload.ts, PERF-RUN item 4)
//   tiers    tier 1 at the default view; tier 2 when camera.userData.zoomFactor > 1.6
//   overlap  every frame, in screen space, refs only: labels are placed in priority order
//            (config.ts) at the first free spot around their marker (up-right, up-left,
//            down-right, down-left); one that would overlap a placed label or another
//            visible marker everywhere fades out. Extra clearance to come back: no flicker
//
// Draw calls: 2 (markers + labels), whatever the number of labels.
import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import { useFrame } from "@react-three/fiber"
import { Text } from "@react-three/drei"
import * as THREE from "three"
import { BatchedText, type Text as TroikaText } from "troika-three-text"
import type { LandmarkDef, Station } from "../types"
import type { CityData } from "../loaders"
import { LANDMARKS } from "../data/landmarks"
import { FRAMING, RIDE_STATIONS, VERTICAL } from "../constants"
import { LABEL_STYLE as L, MARKER_STYLE as M } from "./labels/config"
import { anchorY, labelSpecs } from "./labels/anchors"
import { createMarkerMesh, pulseAt, type MarkerInstance } from "./labels/markers"
import { createKeepOutProbe } from "./labels/keepout"
import { preloadLabelGlyphs } from "./labels/preload"
import { whenIdle } from "./landmarks/state"
import { useThemeName } from "../theme"
import { mapOverlay } from "../travel/overlay"
import { pxPerUnitAt, viewCamera } from "../view"

// troika reads a member's colour as sRGB hex bytes, unpacks them as LINEAR values and the
// material then encodes to sRGB, so pass the linear components to land the token on screen.
function batchHex(css: string) {
  const c = new THREE.Color(css)
  const b = (v: number) => Math.min(255, Math.round(v * 256))
  return (b(c.r) << 16) | (b(c.g) << 8) | b(c.b)
}
// Label ink per theme (C5): COLORS.ink at night, THEME.light.ink by day (a re-render on a switch only).
const INK = { dark: batchHex(L.color), light: batchHex(L.colorDay) } as const

// Screen boxes, CSS px, y up: [x0, y0, x1, y1].
type Box = [number, number, number, number]
const hit = (a: Box, b: Box, grow: number) =>
  a[0] - grow < b[2] && a[2] + grow > b[0] && a[1] - grow < b[3] && a[3] + grow > b[1]

// Candidate placements around the marker, in order of preference: [x dir, y dir] (y up).
const PLACES = [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const

// "You are here": one ring per RIDE_STATIONS section, at the centroid of its GTFS stops
// (street level). Sections whose stops aren't in subway.json are left out.
type HereSection = keyof typeof RIDE_STATIONS
function hereStops(stations: readonly Station[] | undefined): { section: HereSection; x: number; z: number }[] {
  if (!stations) return []
  const out: { section: HereSection; x: number; z: number }[] = []
  for (const section of Object.keys(RIDE_STATIONS) as HereSection[]) {
    const ids: readonly string[] = RIDE_STATIONS[section].stopIds
    const at = stations.filter(s => ids.includes(s.id))
    if (!at.length) continue
    out.push({ section, x: at.reduce((a, s) => a + s.x, 0) / at.length, z: at.reduce((a, s) => a + s.y, 0) / at.length })
  }
  return out
}
const travelAt = () => (typeof document === "undefined" ? undefined : document.documentElement.dataset.travelAt)

// Scratch (no per-frame allocation).
const _v = new THREE.Vector3()
const _w = new THREE.Vector3()
const _right = new THREE.Vector3()
const _up = new THREE.Vector3()

export function LandmarkLabels({
  city,
  landmarks = LANDMARKS,
  verticalScale = VERTICAL.scaleDefault,
  reducedMotion = false,
  stations,
}: {
  city: CityData | null
  landmarks?: readonly LandmarkDef[]
  verticalScale?: number
  reducedMotion?: boolean
  /** subway.json stations, for the "you are here" ring at RIDE_STATIONS stops (part 6). */
  stations?: readonly Station[]
}) {
  const groupRef = useRef<THREE.Group>(null)
  const ink = INK[useThemeName()]
  const specs = useMemo(() => labelSpecs(landmarks, city), [landmarks, city])
  const n = specs.length

  // Marker instance i = spec i; then the "you are here" rings: one per RIDE_STATIONS section
  // (hereRings), or, without stations, the old ring on the Times Square marker (ringOf).
  const here = useMemo(() => hereStops(stations), [stations])
  const { markers, ringOf, hereRings } = useMemo(() => {
    const inst: MarkerInstance[] = specs.map(s => ({
      x: s.x, y: anchorY(s, verticalScale), z: s.z, ring: false, liftPx: s.topM > 0 ? M.liftPx : 0,
    }))
    const ring = specs.map(s => {
      if (!s.pulse || here.length) return -1
      inst.push({ x: s.x, y: anchorY(s, verticalScale), z: s.z, ring: true, liftPx: 0 })
      return inst.length - 1
    })
    const rings = here.map(h => {
      inst.push({ x: h.x, y: 0, z: h.z, ring: true, liftPx: 0 })
      return { section: h.section as string, index: inst.length - 1 }
    })
    return { markers: createMarkerMesh(inst), ringOf: ring, hereRings: rings }
  }, [specs, verticalScale, here])
  useEffect(() => () => markers.dispose(), [markers])

  // One BatchedText holds every label: a single draw call, drawn over the buildings.
  const { batch, baseMaterial } = useMemo(() => {
    const baseMaterial = new THREE.MeshBasicMaterial({
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      fog: false, // labels stay crisp under C2's scene fog (decision 62)
    })
    const batch = new BatchedText()
    batch.material = baseMaterial
    batch.frustumCulled = false
    batch.renderOrder = L.renderOrder
    return { batch, baseMaterial }
  }, [])
  useEffect(() => () => { batch.dispose(); baseMaterial.dispose() }, [batch, baseMaterial])

  // Per-frame state, refs only.
  const members = useRef<(TroikaText | null)[]>([])
  const st = useRef({
    tier: new Float32Array(0),   // tier fade 0..1
    label: new Float32Array(0),  // collision fade 0..1
    shown: new Uint8Array(0),    // placed last frame (hysteresis)
    side: new Uint8Array(0),     // placement: index into PLACES (0 = up-right, preferred)
    start: -1,                   // clock time of the first frame (intro)
    boxes: [] as Box[],
    marks: [] as (Box | null)[],
    px: new Float32Array(0),     // marker centres, CSS px, y up
  })
  useEffect(() => {
    const s = st.current
    s.tier = new Float32Array(n); s.label = new Float32Array(n); s.shown = new Uint8Array(n); s.side = new Uint8Array(n)
    s.boxes = []; s.marks = new Array(n).fill(null); s.px = new Float32Array(n * 2)
  }, [n])
  const keepOutProbe = useMemo(createKeepOutProbe, [])
  // Labels fade in after the rise (INTRO), so the text can wait for the first idle moment: then
  // troika builds every label glyph in one pass (preload.ts) and the Text members mount.
  const [textOn, setTextOn] = useState(false)
  useEffect(() => whenIdle(() => { preloadLabelGlyphs(); setTextOn(true) }, 1000), [])

  useFrame((state, delta) => {
    const group = groupRef.current
    const s = st.current
    if (!group || s.tier.length !== n) return
    const cam = (viewCamera() ?? state.camera) as THREE.OrthographicCamera // R1: the drawing camera (view.ts, decision 78)
    cam.updateMatrixWorld()
    group.updateWorldMatrix(true, false)
    const { width, height } = state.size
    const zoom = cam.zoom
    const zoomFactor = typeof cam.userData.zoomFactor === "number" ? cam.userData.zoomFactor : 1
    // Phones: 10px labels (DESIGN.md §3 allows ≥ 10px on the map), scaled, so no re-layout.
    const mobile = width < FRAMING.mobileBreakpointPx
    const fontPx = mobile ? L.mobileFontPx : L.fontPx
    const k = fontPx / L.fontPx
    // Keep labels off the hero copy: the left column on desktop (FRAMING.desktopCopyPx); on
    // phones the band the copy's fade really covers, measured (labels/keepout.ts; none without
    // the hero copy). Boxes are y up, so the band is everything above height − band.
    const keepOut: Box = mobile
      ? [-Infinity, height - keepOutProbe.topBandPx(state.gl.domElement), Infinity, Infinity]
      : [-Infinity, -Infinity, FRAMING.desktopCopyPx, Infinity]
    const t = state.clock.elapsedTime
    if (s.start < 0) s.start = t
    const intro = (reducedMotion ? 1
      : Math.min(1, Math.max(0, ((t - s.start) * 1000 - L.introDelayMs) / L.introMs))) * mapOverlay.value // R4: out in the dive
    const step = reducedMotion ? 1 : Math.min(1, delta / L.fadeS)
    _right.set(1, 0, 0).applyQuaternion(cam.quaternion)
    _up.set(0, 1, 0).applyQuaternion(cam.quaternion)

    // 1. Project every anchor; fade tiers; visible markers become obstacles.
    const px = s.px
    const alphaArr = markers.alpha.array as Float32Array
    for (let i = 0; i < n; i++) {
      const sp = specs[i]
      _v.set(sp.x, anchorY(sp, verticalScale), sp.z).applyMatrix4(group.matrixWorld).project(cam)
      const sx = (_v.x * 0.5 + 0.5) * width
      const sy = (_v.y * 0.5 + 0.5) * height + (sp.topM > 0 ? M.liftPx : 0)
      px[i * 2] = sx; px[i * 2 + 1] = sy
      const want = sp.tier === 1 || zoomFactor > L.tier2Zoom ? 1 : 0
      s.tier[i] += (want - s.tier[i]) * step
      if (Math.abs(want - s.tier[i]) < 0.01) s.tier[i] = want
      const a = s.tier[i] * intro
      alphaArr[i] = a
      if (ringOf[i] >= 0) alphaArr[ringOf[i]] = reducedMotion ? 0 : a
      const h = M.sizePx / 2 + 1
      s.marks[i] = a > 0.5 ? [sx - h, sy - h, sx + h, sy + h] : null
    }
    // The ring at the station the next trip leaves from (Times Sq = about before any trip).
    const at = travelAt() ?? "about"
    for (const r of hereRings) alphaArr[r.index] = reducedMotion || r.section !== at ? 0 : intro
    markers.alpha.needsUpdate = true
    if (!reducedMotion) {
      const p = pulseAt(t - s.start)
      markers.material.uniforms.uRingPx.value = p.radius
      markers.material.uniforms.uRingAlpha.value = p.alpha
    } else {
      markers.material.uniforms.uRingAlpha.value = 0
    }

    // 2. Place labels in priority order at the first free spot of PLACES (up-right, up-left,
    //    down-right, down-left of the marker). A label with no free spot (every one overlaps
    //    a placed label or another visible marker) fades out where it is. Each tries its last
    //    spot first, and a hidden or moving label needs extra room, so nothing flickers.
    s.boxes.length = 0
    const cap = L.capEm * fontPx, desc = L.descentEm * fontPx
    const zoneBoxes = (cam.userData.zoneLabelBoxes as Box[] | undefined) ?? [] // CSS px, y up (e-to-i #4)
    for (let i = 0; i < n; i++) {
      const m = members.current[i]
      if (!m) continue
      const sp = specs[i]
      const sx = px[i * 2], sy = px[i * 2 + 1]
      const bb = m.textRenderInfo?.blockBounds
      const w = (bb ? bb[2] - bb[0] : sp.text.length * L.advanceEm * L.fontPx) * k
      // Baseline-left of a placement, snapped to whole CSS px so glyphs sit on the pixel grid.
      const at = (k: number): [number, number] => {
        const [dx, dy] = PLACES[k]
        return [
          Math.round(dx > 0 ? sx + L.offsetPx[0] : sx - L.offsetPx[0] - w),
          Math.round(dy > 0 ? sy + L.offsetPx[1] : sy - L.offsetPx[1] - cap),
        ]
      }
      let want = 0
      if (s.tier[i] > 0.5) {
        for (let c = 0; c < PLACES.length; c++) {
          const k = c === 0 ? s.side[i] : c <= s.side[i] ? c - 1 : c
          const [x0, base] = at(k)
          const box: Box = [x0 - L.padPx, base - desc - L.padPx, x0 + w + L.padPx, base + cap + L.padPx]
          if (!(box[2] > 0 && box[0] < width && box[3] > 0 && box[1] < height) || hit(box, keepOut, 0)) continue
          const grow = s.shown[i] && k === s.side[i] ? 0 : L.showPadPx - L.padPx
          let clear = true
          for (const b of s.boxes) if (hit(box, b, grow)) { clear = false; break }
          // Zone slabs draw over the labels (Lane E: a zone sign always wins), so keep off them.
          if (clear) for (const b of zoneBoxes) if (hit(box, b, grow)) { clear = false; break }
          if (clear) for (let j = 0; j < n; j++) {
            const mk = s.marks[j]
            if (j !== i && mk && hit(box, mk, grow)) { clear = false; break }
          }
          if (clear) { want = 1; s.side[i] = k; s.boxes.push(box); break }
        }
      }
      s.shown[i] = want
      s.label[i] += (want - s.label[i]) * step
      if (Math.abs(want - s.label[i]) < 0.01) s.label[i] = want
      const [x0, base] = at(s.side[i])

      // Billboard: upright, facing the camera, 1 local unit = 1 CSS px.
      // Offset from the anchor (whose screen point is the marker centre minus the lift).
      // CSS px per world unit at the anchor (R1, decision 78: view.ts; = cam.zoom for the orthographic camera).
      const y = anchorY(sp, verticalScale)
      _w.set(sp.x, y, sp.z).applyMatrix4(group.matrixWorld)
      const ppu = viewCamera() ? pxPerUnitAt(_w.x, _w.y, _w.z) : zoom
      const dx = (x0 - sx) / ppu, dy = (base - sy + (sp.topM > 0 ? M.liftPx : 0)) / ppu
      m.position.set(sp.x, y, sp.z).addScaledVector(_right, dx).addScaledVector(_up, dy)
      m.quaternion.copy(cam.quaternion)
      m.scale.setScalar(k / ppu)
      m.fillOpacity = L.opacity * s.label[i] * s.tier[i] * intro
    }
    // Publish the placed boxes (CSS px, y up, padded) so project-line labels keep off them.
    // One-way: landmarks win (handoff zc-to-i.md; projectLine reads cam.userData.landmarkLabelBoxes).
    cam.userData.landmarkLabelBoxes = s.boxes
  })

  return (
    <group ref={groupRef}>
      <primitive object={markers.mesh} />
      {textOn && <Suspense fallback={null}>
        <primitive object={batch}>
          {specs.map((sp, i) => (
            <Text
              key={sp.id}
              ref={(m: TroikaText | null) => {
                if (m && members.current[i] !== m) m.fillOpacity = 0 // hidden until placed
                members.current[i] = m
              }}
              font={L.fontUrl}
              fontSize={L.fontPx}
              color={ink}
              anchorX="left"
              anchorY="bottom-baseline"
            >
              {sp.text}
            </Text>
          ))}
        </primitive>
      </Suspense>}
    </group>
  )
}
