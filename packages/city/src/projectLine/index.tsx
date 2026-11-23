"use client"
// The project line (zones v2, Lane C; CITY-BUILD §2.6, decision #7). Mounted inside the
// street layer (L2) group, so y = 0 is street level.
//
//   path      Broadway, 34 St–Herald Sq → Canal St, cut from the R train's GTFS shape in
//             /data/subway.json (path.ts). No hand-typed coordinates.
//   stations  one per project, ordered by `date` (YYYY-MM): oldest north at Herald Sq, newest
//             south toward Canal (next to Experience); undated after the dated ones. Evenly
//             spaced by arc length, so adding a project re-spaces the line.
//   featured  (max 4) a full marker + a resting label; the rest are small dots, labelled on
//             hover. Click (or tap) a station → onOpen(slug).
//   hover     a screen-space "raycast" (the nearest visible station within its marker radius +
//             a few px, or its shown label) on one invisible object; state lives in refs.
//   draw      line (1) + stations (1, instanced) + labels (1, troika BatchedText) = 3 calls,
//             whatever the number of projects. All drawn on top of the buildings.
//   intro     after the buildings rise (INTRO.riseMs from mount) the line draws north → south;
//             each station pops, and its label fades in, as the line reaches it. Reduced
//             motion: the final state from the first frame.
import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber"
import { Text } from "@react-three/drei"
import * as THREE from "three"
import { BatchedText, type Text as TroikaText } from "troika-three-text"
import type { ProjectStation, SubwayData } from "../types"
import { FRAMING, INTRO } from "../constants"
import { loadSubway } from "../loaders"
import { ribbonWidth, type RibbonWidth } from "../scene/SubwayLines"
import { LABEL_STYLE as L } from "../scene/labels/config"
import { createKeepOutProbe } from "../scene/labels/keepout"
import { broadwayPath, layoutStations, type LinePath, type StationLayout } from "./path"
import { createLineMesh, LINE_STYLE } from "./line"
import { createStationMesh, stationPx, STATION_STYLE } from "./stations"
import { circleBoxDist, hit, segNearBox, SPOT_COUNT, spotAt, type Box } from "./place"
import { useThemeName } from "../theme"
import { mapOverlay } from "../travel/overlay"

export interface ProjectLineProps {
  projects: ProjectStation[]        // from content/projects.ts via <CityHero>; sorted by the line, not the caller
  reducedMotion: boolean
  onOpen?: (slug: string) => void   // station clicked → open that project
  /** Optional (additive): the subway.json City already loaded (handoff zc-to-i.md). Without it
   *  the line loads SUBWAY_URL itself (same file, usually from the HTTP cache). */
  subway?: SubwayData | null
}

const SUBWAY_URL = "/data/subway.json"

const MOTION = {
  delayMs: INTRO.riseMs,     // the line draws once the buildings have risen (from mount) …
  drawMs: 900,               // … north → south over this long
  popM: 120,                 // a station fades in over the last this-many metres of the draw
  hoverS: 0.12,              // hover grow / tint ease
  labelFadeS: L.fadeS,
} as const

const LABEL = {
  gapPx: 6,                  // label clearance from its marker
  hoverOpacity: 1,           // hovered label: full ink (resting labels: LABEL_STYLE.opacity)
  lineClearPx: 2,            // labels keep this far off the line's outer edge
  markerClearPx: 2,          // … and off every station marker
  renderOrder: 42,           // over the landmark labels (41)
} as const

// ── data ────────────────────────────────────────────────────────────────────

const subwayCache = new Map<string, Promise<SubwayData | null>>()
function useSubway(given: SubwayData | null | undefined): SubwayData | null {
  const [fetched, setFetched] = useState<SubwayData | null>(null)
  useEffect(() => {
    if (given) return
    let live = true
    let p = subwayCache.get(SUBWAY_URL)
    if (!p) {
      p = loadSubway(SUBWAY_URL)
      subwayCache.set(SUBWAY_URL, p)
      p.then(d => { if (!d) subwayCache.delete(SUBWAY_URL) }, () => subwayCache.delete(SUBWAY_URL))
    }
    p.then(d => { if (live) setFetched(d) }, () => {})
    return () => { live = false }
  }, [given])
  return given ?? fetched
}

const pathCache = new WeakMap<SubwayData, LinePath | null>()
function pathOf(subway: SubwayData): LinePath | null {
  if (!pathCache.has(subway)) {
    const p = broadwayPath(subway)
    if (!p && process.env.NODE_ENV !== "production") console.warn("[ProjectLine] no Broadway path in subway.json")
    pathCache.set(subway, p)
  }
  return pathCache.get(subway) ?? null
}

// ── component ───────────────────────────────────────────────────────────────

export function ProjectLine({ projects, reducedMotion, onOpen, subway }: ProjectLineProps) {
  // Intro clock: mounted with the scene, so a late subway.json doesn't push the draw later
  // than the building rise; the line draws at mount + MOTION.delayMs, or at once if later.
  const mountAt = useRef(-1)
  useFrame(({ clock }) => { if (mountAt.current < 0) mountAt.current = clock.elapsedTime })
  const data = useSubway(subway)
  const path = useMemo(() => (data ? pathOf(data) : null), [data])
  // Content key: a new array with the same projects doesn't rebuild the meshes.
  const key = JSON.stringify(projects.map(p => [p.slug, p.name, p.date ?? null, !!p.featured]))
  const stable = useMemo(() => (JSON.parse(key) as [string, string, string | null, boolean][])
    .map(([slug, name, date, featured]): ProjectStation => ({ slug, name, date: date ?? undefined, featured })), [key])
  const stations = useMemo(() => (path ? layoutStations(stable, path) : []), [stable, path])
  if (!path || stations.length === 0) return null
  return <Line path={path} stations={stations} reducedMotion={reducedMotion} onOpen={onOpen} mountAt={mountAt} />
}

// troika reads a member's colour as sRGB hex bytes, unpacks them as LINEAR values and the
// material then encodes to sRGB, so pass the linear components (as LandmarkLabels does).
function batchHex(css: string) {
  const c = new THREE.Color(css)
  const b = (v: number) => Math.min(255, Math.round(v * 256))
  return (b(c.r) << 16) | (b(c.g) << 8) | b(c.b)
}
// Label ink per theme (C5): COLORS.ink at night, THEME.light.ink by day (a re-render on a switch only).
const INK = { dark: batchHex(L.color), light: batchHex(L.colorDay) } as const

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

// Label boxes shared on the camera (CSS px, y up, [x0, y0, x1, y1]), so the two label systems
// keep off each other: the landmark labels (LandmarkLabels, handoff zc-to-i.md) win, the
// project labels avoid them, and publish their own for anything placed after them.
const LANDMARK_BOXES = "landmarkLabelBoxes"
const ZONE_BOXES = "zoneLabelBoxes"
const OBSTACLES: unknown[] = []
const PROJECT_BOXES = "projectLabelBoxes"
const isBox = (b: unknown): b is Box =>
  Array.isArray(b) && b.length === 4 && b.every(v => typeof v === "number")
const easeOut = (t: number) => 1 - (1 - t) * (1 - t)

// Dev-only, for the screenshot harness: `?plHover=<slug | line index>` holds a station hovered.
function devHover(stations: readonly StationLayout[]): number {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return -1
  const q = new URLSearchParams(window.location.search).get("plHover")
  if (q === null) return -1
  const bySlug = stations.findIndex(s => s.slug === q)
  if (bySlug >= 0) return bySlug
  const i = Number(q)
  return Number.isInteger(i) && i >= 0 && i < stations.length ? i : -1
}

// Scratch (no per-frame allocation).
const _v = new THREE.Vector3()
const _right = new THREE.Vector3()
const _up = new THREE.Vector3()
const _ray = new THREE.Vector3()
const _w = new THREE.Vector3()
const _box: Box = [0, 0, 0, 0]

interface FrameState {
  px: Float32Array        // station centres, CSS px, y up
  radius: Float32Array    // drawn disc radius incl. casing, CSS px
  normal: Float32Array    // unit screen normal of the line at each station (x ≥ 0)
  linePx: Float32Array    // path vertices, CSS px, y up
  label: Float32Array     // label fade 0..1
  shown: Uint8Array       // placed last frame (hysteresis)
  spot: Uint8Array        // label spot (place.ts spotAt)
  boxes: (Box | null)[]   // shown label boxes (also click targets)
  placed: Box[]
  order: number[]         // label placement order this frame
  placedAt: Int8Array     // spot placed this frame, −1 = none
  width: number
  height: number
  start: number           // clock time the line starts drawing (intro); −1 before the first frame
}

function Line({ path, stations, reducedMotion, onOpen, mountAt }: {
  path: LinePath; stations: StationLayout[]; reducedMotion: boolean; onOpen?: (slug: string) => void
  mountAt: { current: number }
}) {
  const n = stations.length
  const ink = INK[useThemeName()]
  const groupRef = useRef<THREE.Group>(null)
  const hitRef = useRef<THREE.Group>(null)
  const { gl, camera } = useThree()

  const line = useMemo(() => createLineMesh(path), [path])
  useEffect(() => () => line.dispose(), [line])
  const marks = useMemo(() => createStationMesh(stations), [stations])
  useEffect(() => () => marks.dispose(), [marks])

  // One BatchedText holds every station label: a single draw call, drawn over the buildings.
  const { batch, baseMaterial } = useMemo(() => {
    const baseMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }) // crisp under the scene fog (decision 62)
    const batch = new BatchedText()
    batch.material = baseMaterial
    batch.frustumCulled = false
    batch.renderOrder = LABEL.renderOrder
    return { batch, baseMaterial }
  }, [])
  useEffect(() => () => { batch.dispose(); baseMaterial.dispose() }, [batch, baseMaterial])
  const members = useRef<(TroikaText | null)[]>([])

  const st = useMemo<FrameState>(() => ({
    px: new Float32Array(n * 2), radius: new Float32Array(n), normal: new Float32Array(n * 2), linePx: new Float32Array(path.x.length * 2),
    label: new Float32Array(n), shown: new Uint8Array(n), spot: new Uint8Array(n),
    boxes: new Array<Box | null>(n).fill(null), placed: [], order: [], placedAt: new Int8Array(n), width: 1, height: 1, start: -1,
  }), [n, path])

  const hover = useRef(-1)
  const forced = useMemo(() => devHover(stations), [stations])
  const onOpenRef = useRef(onOpen)
  useEffect(() => { onOpenRef.current = onOpen })
  useEffect(() => () => { gl.domElement.style.cursor = "" }, [gl])
  useEffect(() => () => { delete camera.userData[PROJECT_BOXES] }, [camera])

  // Screen-space pick: the nearest visible station within its radius + hitPadPx, else a shown
  // label under the pointer. Reports distance 0, so (drawn on top) it wins over the zones.
  const raycast = useMemo(() => (raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) => {
    const cam = raycaster.camera as THREE.Camera | undefined
    const obj = hitRef.current
    if (!cam || !obj || st.start < 0) return
    _ray.copy(raycaster.ray.origin).project(cam)
    const qx = (_ray.x * 0.5 + 0.5) * st.width, qy = (_ray.y * 0.5 + 0.5) * st.height
    let best = -1, bestD = Infinity
    for (let k = 0; k < n; k++) {
      if (marks.alpha[k] < 0.5) continue
      const d = Math.hypot(st.px[k * 2] - qx, st.px[k * 2 + 1] - qy)
      if (d <= st.radius[k] + STATION_STYLE.hitPadPx && d < bestD) { best = k; bestD = d }
    }
    if (best < 0) for (let k = 0; k < n; k++) {
      const b = st.boxes[k]
      if (b && st.label[k] > 0.5 && qx >= b[0] && qx <= b[2] && qy >= b[1] && qy <= b[3]) { best = k; break }
    }
    if (best < 0) return
    const s = stations[best]
    const point = new THREE.Vector3(s.x, 0, s.z).applyMatrix4(obj.matrixWorld)
    intersects.push({ distance: 0, point, object: obj, instanceId: best })
  }, [n, st, marks, stations])

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (e.instanceId === undefined) return
    e.stopPropagation()
    hover.current = e.instanceId
    gl.domElement.style.cursor = "pointer"
  }
  const onOut = (e: ThreeEvent<PointerEvent>) => {
    if (hover.current === e.instanceId) hover.current = -1
    gl.domElement.style.cursor = ""
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId === undefined || e.delta > 6) return // a drag-pan, not a click
    e.stopPropagation()
    const s = stations[e.instanceId]
    if (s) onOpenRef.current?.(s.slug)
  }

  const widthScratch = useMemo<RibbonWidth>(() => ({ scale: 1, core: 1, gap: 1, spacing: 1 }), [])
  // Same phone keep-out band as the landmark labels: the hero copy's measured fade (p6-to-i #2).
  const keepOutProbe = useMemo(createKeepOutProbe, [])

  useFrame((state, delta) => {
    const group = groupRef.current
    if (!group) return
    const cam = state.camera as THREE.OrthographicCamera
    cam.updateMatrixWorld()
    group.updateWorldMatrix(true, false)
    const { width, height } = state.size
    st.width = width; st.height = height
    const zoom = cam.zoom || 1
    const zoomFactor = typeof cam.userData.zoomFactor === "number" ? cam.userData.zoomFactor : 1
    const t = state.clock.elapsedTime
    if (st.start < 0) st.start = Math.max(t, (mountAt.current >= 0 ? mountAt.current : t) + MOTION.delayMs / 1000)
    const ms = (t - st.start) * 1000

    // 1. Intro: draw the line north → south, then the labels.
    const draw = reducedMotion ? 1 : clamp01(ms / MOTION.drawMs)
    const reveal = draw >= 1 ? Infinity : path.length * easeOut(draw)
    const w = ribbonWidth(zoomFactor, width, widthScratch)
    line.update(width, height, w.core * LINE_STYLE.coreFrac * w.scale, LINE_STYLE.casingPx * w.scale,
      Number.isFinite(reveal) ? reveal : 1e9)

    // 2. Project the stations and the path; ease hover; stations pop as the line reaches them.
    const m = group.matrixWorld
    for (let k = 0; k < path.x.length; k++) {
      _v.set(path.x[k], 0, path.z[k]).applyMatrix4(m).project(cam)
      st.linePx[k * 2] = (_v.x * 0.5 + 0.5) * width
      st.linePx[k * 2 + 1] = (_v.y * 0.5 + 0.5) * height
    }
    const hv = hover.current >= 0 ? hover.current : forced
    const step = reducedMotion ? 1 : Math.min(1, delta / MOTION.hoverS)
    for (let k = 0; k < n; k++) {
      const s = stations[k]
      _v.set(s.x, 0, s.z).applyMatrix4(m).project(cam)
      const sx = (_v.x * 0.5 + 0.5) * width, sy = (_v.y * 0.5 + 0.5) * height
      st.px[k * 2] = sx
      st.px[k * 2 + 1] = sy
      // Screen normal of the line here: project a point 20 m down the line.
      _w.set(s.x + s.tx * 20, 0, s.z + s.tz * 20).applyMatrix4(m).project(cam)
      const dx = (_w.x * 0.5 + 0.5) * width - sx, dy = (_w.y * 0.5 + 0.5) * height - sy
      const dl = Math.hypot(dx, dy)
      let nx = dl > 1e-6 ? dy / dl : 1, ny = dl > 1e-6 ? -dx / dl : 0
      if (nx < 0 || (nx === 0 && ny < 0)) { nx = -nx; ny = -ny }
      st.normal[k * 2] = nx
      st.normal[k * 2 + 1] = ny
      marks.alpha[k] = Number.isFinite(reveal) ? clamp01((reveal - s.s) / MOTION.popM) : 1
      const want = k === hv ? 1 : 0
      marks.hover[k] += (want - marks.hover[k]) * step
      if (Math.abs(want - marks.hover[k]) < 0.01) marks.hover[k] = want
      st.radius[k] = 0.5 * stationPx(s.featured) * (1 + STATION_STYLE.hoverGrow * marks.hover[k]) + STATION_STYLE.casingPx
    }
    marks.commit()

    // 3. Labels: the hovered station first (always shown), then the featured ones north →
    //    south, each at the first free spot (place.ts: across the line, right side first, then
    //    left, then one and two label heights further out; sticky: its last spot first). A spot
    //    must stay on screen, off the hero copy (FRAMING), off the line, off every visible
    //    marker and off the labels already placed; a featured label with no free spot fades out.
    const mobile = width < FRAMING.mobileBreakpointPx
    const fontPx = mobile ? L.mobileFontPx : L.fontPx
    const ks = fontPx / L.fontPx
    const keepOut: Box = mobile
      ? [-Infinity, height - keepOutProbe.topBandPx(state.gl.domElement), Infinity, Infinity]
      : [-Infinity, -Infinity, FRAMING.desktopCopyPx, Infinity]
    const cap = L.capEm * fontPx, desc = L.descentEm * fontPx
    const halfH = (cap + desc) / 2, stepPx = cap + desc + 2 * L.padPx + 1
    const fade = reducedMotion ? 1 : Math.min(1, delta / MOTION.labelFadeS)
    const lineHalf = 0.5 * w.core * LINE_STYLE.coreFrac * w.scale + LINE_STYLE.casingPx * w.scale + LABEL.lineClearPx
    st.placed.length = 0
    // Obstacles: the placed landmark labels and the zone label slabs (Lane E publishes
    // cam.userData.zoneLabelBoxes, same convention; e-to-i.md #4). One scratch array, no per-frame alloc.
    const shared: unknown = cam.userData[LANDMARK_BOXES]
    const zoneShared: unknown = cam.userData[ZONE_BOXES]
    OBSTACLES.length = 0
    if (Array.isArray(shared)) for (const b of shared) OBSTACLES.push(b)
    if (Array.isArray(zoneShared)) for (const b of zoneShared) OBSTACLES.push(b)
    const landmarkBoxes: readonly unknown[] = OBSTACLES
    const wantLabel = (k: number) => marks.alpha[k] > 0.5 && (k === hv || stations[k].featured)
    const order = st.order, placedAt = st.placedAt
    order.length = 0
    placedAt.fill(-1)
    if (hv >= 0 && hv < n) order.push(hv)
    for (let k = 0; k < n; k++) if (k !== hv && stations[k].featured) order.push(k)
    for (const k of order) {
      if (!wantLabel(k)) continue
      const mem = members.current[k]
      const sx = st.px[k * 2], sy = st.px[k * 2 + 1], r = st.radius[k]
      const bb = mem?.textRenderInfo?.blockBounds
      const tw = (bb ? bb[2] - bb[0] : stations[k].name.length * L.advanceEm * L.fontPx) * ks
      const nx = st.normal[k * 2], ny = st.normal[k * 2 + 1]
      let chosen = -1
      for (let c = 0; c < SPOT_COUNT; c++) {
        const sp = c === 0 ? st.spot[k] : c <= st.spot[k] ? c - 1 : c
        const [x0, base] = spotAt(sp, sx, sy, nx, ny, r, tw, cap, halfH, LABEL.gapPx, stepPx)
        const box = _box
        box[0] = x0 - L.padPx; box[1] = base - desc - L.padPx; box[2] = x0 + tw + L.padPx; box[3] = base + cap + L.padPx
        if (!(box[0] >= 0 && box[2] <= width && box[1] >= 0 && box[3] <= height) || hit(box, keepOut, 0)) continue
        const grow = st.shown[k] && sp === st.spot[k] ? 0 : L.showPadPx - L.padPx
        let clear = true
        for (const b of st.placed) if (hit(box, b, grow)) { clear = false; break }
        if (clear) for (const b of landmarkBoxes) {
          if (isBox(b) && hit(box, b, grow)) { clear = false; break }
        }
        if (clear) for (let j = 0; j < n; j++) {
          if (marks.alpha[j] < 0.5) continue
          const need = st.radius[j] + LABEL.markerClearPx + (j === k ? 0 : grow)
          if (circleBoxDist(st.px[j * 2], st.px[j * 2 + 1], box) < need) { clear = false; break }
        }
        if (clear) for (let i = 0; i < path.x.length - 1; i++) {
          if (segNearBox(st.linePx[i * 2], st.linePx[i * 2 + 1], st.linePx[i * 2 + 2], st.linePx[i * 2 + 3], box, lineHalf)) {
            clear = false; break
          }
        }
        if (clear) { chosen = sp; break }
      }
      if (chosen < 0 && k === hv) chosen = st.spot[k] // the hovered label always shows
      if (chosen < 0) continue
      st.spot[k] = chosen
      placedAt[k] = chosen
      const [x0, base] = spotAt(chosen, sx, sy, nx, ny, r, tw, cap, halfH, LABEL.gapPx, stepPx)
      const box: Box = st.boxes[k] ?? [0, 0, 0, 0]
      box[0] = x0 - L.padPx; box[1] = base - desc - L.padPx; box[2] = x0 + tw + L.padPx; box[3] = base + cap + L.padPx
      st.placed.push(box)
      st.boxes[k] = box
    }

    cam.userData[PROJECT_BOXES] = st.placed

    // 4. Billboard every member (upright, facing the camera, 1 local unit = 1 CSS px) and fade.
    _right.set(1, 0, 0).applyQuaternion(cam.quaternion)
    _up.set(0, 1, 0).applyQuaternion(cam.quaternion)
    for (let k = 0; k < n; k++) {
      const mem = members.current[k]
      const want = placedAt[k] >= 0 ? 1 : 0
      st.shown[k] = want
      st.label[k] += (want - st.label[k]) * fade
      if (Math.abs(want - st.label[k]) < 0.01) st.label[k] = want
      if (st.label[k] === 0) st.boxes[k] = null
      if (!mem) continue
      const s = stations[k]
      const sx = st.px[k * 2], sy = st.px[k * 2 + 1]
      const bb = mem.textRenderInfo?.blockBounds
      const tw = (bb ? bb[2] - bb[0] : s.name.length * L.advanceEm * L.fontPx) * ks
      const [x0, base] = spotAt(st.spot[k], sx, sy, st.normal[k * 2], st.normal[k * 2 + 1], st.radius[k], tw, cap, halfH, LABEL.gapPx, stepPx)
      mem.position.set(s.x, 0, s.z).addScaledVector(_right, (x0 - sx) / zoom).addScaledVector(_up, (base - sy) / zoom)
      mem.quaternion.copy(cam.quaternion)
      mem.scale.setScalar(ks / zoom)
      const base0 = L.opacity + (LABEL.hoverOpacity - L.opacity) * marks.hover[k]
      mem.fillOpacity = base0 * st.label[k] * mapOverlay.value // R4: out in the dive
    }
  })

  return (
    <group ref={groupRef}>
      <primitive object={line.mesh} />
      <primitive object={marks.mesh} />
      <group ref={hitRef} raycast={raycast} onPointerMove={onMove} onPointerOut={onOut} onClick={onClick} />
      <Suspense fallback={null}>
        <primitive object={batch}>
          {stations.map((s, i) => (
            <Text
              key={s.slug}
              ref={(mem: TroikaText | null) => {
                if (mem && members.current[i] !== mem) mem.fillOpacity = 0 // hidden until placed
                members.current[i] = mem
              }}
              font={L.fontUrl}
              fontSize={L.fontPx}
              color={ink}
              anchorX="left"
              anchorY="bottom-baseline"
            >
              {s.name}
            </Text>
          ))}
        </primitive>
      </Suspense>
    </group>
  )
}
