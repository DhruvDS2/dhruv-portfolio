// Per-canvas zone state shared by the zone layer (zones/index.tsx: tint, edges, slab faces, picking)
// and the label text (scene/SectionSlabs.tsx). Kept on the r3f scene's userData, like the entrance
// pulses, so it needs no React state and no new <City> props. Everything per frame lives here.
//
// stepZones() runs ONCE per frame (stamped with the renderer's frame counter), from whichever of the
// two components' useFrame comes first: hover easing, the intro fade, and the slab layout (mode +
// placement per zone, collision-free, hysteresis so nothing flickers).
import type * as THREE from "three"
import type { SectionId } from "../types"
import { FRAMING, INTRO, ZONES } from "../constants"
import { PLACEMENTS, SLAB_MODES, ZONE_LABEL, isPhoneWidth, placeSlab, slabLayout, type SlabBoxes, type SlabLayout, type SlabMode } from "./labelAnchor"
import { project } from "../projection"
import { assignBuildingZones, type ZonePolygons } from "./data"
import { mapOverlay } from "../travel/overlay"
import type { CrownBox } from "../scene/labels/crowns"

const N = ZONES.length
const KEY = "cityZones"

/** Render orders: edges with the L2 outlines (Boroughs −4/−3), under everything; the tint + slab faces
 *  over the project line (38/39), the landmark markers/labels (40/41) and the project labels (42); the
 *  slab text last. */
export const ZONE_ORDER = { edge: -2.4, tint: 42.5, label: 43 } as const

/** Hover ease per 60 fps frame (DESIGN.md §5 "ease 0.18 per frame"); instant under reduced motion. */
const HOVER_EASE = 0.18
/** Slab show/hide fade (s), like the landmark labels. */
const FADE_S = 0.18
/** Clearance (px) between slabs; a slab that isn't already placed there needs SHOW_PAD (no flicker). */
const PAD = 3
const SHOW_PAD = 8

export interface ZoneSlot {
  layout: SlabLayout | null   // null = hidden this frame
  place: number
  boxes: SlabBoxes
  ax: number; ay: number      // anchor on screen, CSS px, y down (unsnapped)
  sx: number; sy: number      // … snapped (what the boxes use)
}

export interface ZoneScene {
  /** Pointer hover (ZONES index, −1 none), written by the zone layer's events. */
  hover: number
  /** Keyboard focus from the page (ZoneKeys → CityProps.focus), −1 none. */
  focus: number
  /** Dev-only forced hover (?zoneHover=<id>), −1 none. */
  forced: number
  reducedMotion: boolean | null
  /** Eased hover per ZONES index, 0..1: tint opacity, slab lift (and P6's window boost). */
  level: Float32Array
  /** Slab opacity per ZONES index (intro × placement fade), 0..1. */
  alpha: Float32Array
  /** Placement fade per ZONES index (without the intro). */
  fade: Float32Array
  slots: ZoneSlot[]
  phone: boolean
  width: number; height: number
  /** Anchors in the layer's local space (y = 0 street level). */
  anchors: Float32Array
  intro: number
  start: number
  stamp: number
  /** zones.json once the zone layer has loaded it (null before, or without a zone layer). */
  polys: ZonePolygons | null
}

function emptyBoxes(): SlabBoxes {
  return { faceX: 0, faceY: 0, faceW: 0, faceH: 0, bandY0: 0, bandY1: 0, stemX: 0, stemY0: 0, stemY1: 0 }
}

export function zoneScene(scene: THREE.Object3D): ZoneScene {
  let s = scene.userData[KEY] as ZoneScene | undefined
  if (!s) {
    const anchors = new Float32Array(N * 3)
    ZONES.forEach((z, i) => {
      const [x, zz] = project(z.anchorLatLon[1], z.anchorLatLon[0])
      anchors.set([x, 0, zz], i * 3)
    })
    s = {
      hover: -1, focus: -1, forced: -1, reducedMotion: null,
      level: new Float32Array(N), alpha: new Float32Array(N), fade: new Float32Array(N),
      slots: ZONES.map(() => ({ layout: null, place: 0, boxes: emptyBoxes(), ax: 0, ay: 0, sx: 0, sy: 0 })),
      phone: false, width: 1, height: 1, anchors, intro: 0, start: -1, stamp: -1, polys: null,
    }
    scene.userData[KEY] = s
  }
  return s
}

/** Eased hover/focus level per ZONES index, 0..1, updated in place every frame (P6: `uZoneLevel`). */
export const zoneLevels = (scene: THREE.Object3D) => zoneScene(scene).level

const assigned = new WeakMap<Float32Array, Uint8Array>()
/**
 * Window boost (P6): the ZONES index of every building (footprint centre; 255 = no zone), or null until
 * the zone layer has loaded zones.json. Computed once per city data array, then cached. `data` holds
 * `count` records of `stride` floats with cx, cz first (CTY2/CTY3).
 */
export function buildingZones(scene: THREE.Object3D, data: Float32Array, count: number, stride: number): Uint8Array | null {
  let z = assigned.get(data)
  if (z) return z
  const polys = zoneScene(scene).polys
  if (!polys) return null
  z = assignBuildingZones(polys, data, count, stride)
  assigned.set(data, z)
  return z
}

// Layout cache: (zone, mode, phone) → SlabLayout.
const layouts = new Map<string, SlabLayout>()
function layoutOf(i: number, mode: SlabMode, phone: boolean): SlabLayout {
  const k = `${i}|${mode}|${phone ? 1 : 0}`
  let l = layouts.get(k)
  if (!l) { l = slabLayout(ZONES[i], mode, phone); layouts.set(k, l) }
  return l
}

// Placement priority: nav order (About first), so the home zone always keeps its full slab.
const PRIORITY = ZONES.map((_, i) => i).sort((a, b) => ZONES[a].navOrder - ZONES[b].navOrder)

type Box = [number, number, number, number] // x0, y0, x1, y1 (CSS px, y down)
const hit = (a: Box, b: Box, grow: number) =>
  a[0] - grow < b[2] && a[2] + grow > b[0] && a[1] - grow < b[3] && a[3] + grow > b[1]
const _pool: Box[] = ZONES.map(() => [0, 0, 0, 0])
const _placed: Box[] = []
const _box: Box = [0, 0, 0, 0]
const _try = emptyBoxes()
const _v = { x: 0, y: 0, z: 0 }

function blockBox(b: SlabBoxes, out: Box): Box {
  out[0] = b.faceX; out[1] = Math.min(b.faceY, b.stemY0); out[2] = b.faceX + b.faceW; out[3] = Math.max(b.bandY1, b.stemY1)
  return out
}

export interface StepInput {
  camera: THREE.Camera
  width: number; height: number
  layerMatrix: THREE.Matrix4  // the street layer's matrixWorld (both components sit directly in it)
  time: number; delta: number
  frame: number
  /** Lit landmark crowns on the canvas (CSS px, y down; R1's scene/labels/crowns.ts): no slab sits on one
   *  (decision 82). */
  crowns?: readonly CrownBox[]
}
const NO_CROWNS: readonly CrownBox[] = []
let _crowns: readonly CrownBox[] = NO_CROWNS

export function stepZones(s: ZoneScene, f: StepInput) {
  if (s.stamp === f.frame) return
  s.stamp = f.frame
  _crowns = f.crowns ?? NO_CROWNS
  const rm = s.reducedMotion === true
  const { width, height } = f
  const phone = isPhoneWidth(width)
  s.phone = phone; s.width = width; s.height = height

  // Intro: slabs and tint fade in after the rise (DESIGN.md §5), like the landmark labels.
  if (s.start < 0) s.start = f.time
  s.intro = (rm ? 1 : Math.min(1, Math.max(0, ((f.time - s.start) * 1000 - INTRO.riseMs) / INTRO.labelsMs))) * mapOverlay.value // R4: out in the dive

  // Hover / focus levels.
  const k = rm ? 1 : 1 - Math.pow(1 - HOVER_EASE, Math.min(4, f.delta * 60))
  for (let i = 0; i < N; i++) {
    const want = i === s.hover || i === s.focus || i === s.forced ? 1 : 0
    s.level[i] += (want - s.level[i]) * k
    if (Math.abs(want - s.level[i]) < 0.002) s.level[i] = want
  }

  // Project the anchors.
  const e = f.layerMatrix.elements
  for (let i = 0; i < N; i++) {
    const x = s.anchors[i * 3], y = s.anchors[i * 3 + 1], z = s.anchors[i * 3 + 2]
    _v.x = e[0] * x + e[4] * y + e[8] * z + e[12]
    _v.y = e[1] * x + e[5] * y + e[9] * z + e[13]
    _v.z = e[2] * x + e[6] * y + e[10] * z + e[14]
    const p = projectToScreen(f.camera, _v, width, height)
    const slot = s.slots[i]
    slot.ax = p.x; slot.ay = p.y
    slot.sx = Math.round(p.x); slot.sy = Math.round(p.y)
  }

  // Keep off the hero copy (FRAMING), like the landmark labels: the left column on desktop, the top on phones.
  const keepOut: Box = phone
    ? [-Infinity, -Infinity, Infinity, height * FRAMING.mobileCopyFrac]
    : [-Infinity, -Infinity, FRAMING.desktopCopyPx, Infinity]

  // Place the slabs in priority order: the first (mode, placement) that is on the canvas, off the
  // copy and clear of every slab placed so far. Each slab tries what it had last frame first (no
  // clearance bonus needed), so a slab only changes when it must.
  _placed.length = 0
  const modes: readonly SlabMode[] = phone ? ZONE_LABEL.modes.phone : ZONE_LABEL.modes.desktop
  const step = rm ? 1 : Math.min(1, f.delta / FADE_S)
  for (const i of PRIORITY) {
    const slot = s.slots[i]
    const prev = slot.layout && modes.includes(slot.layout.mode) ? slot.layout.mode : null
    let mode: SlabMode | null = null
    let place = 0
    if (prev && fits(i, prev, slot.place, phone, slot, width, height, keepOut, PAD)) { mode = prev; place = slot.place }
    else {
      search: for (const m of modes) {
        // A bigger slab than the current one must clear SHOW_PAD before it comes back.
        const grow = prev && SLAB_MODES.indexOf(m) < SLAB_MODES.indexOf(prev) ? SHOW_PAD : PAD
        for (let p = 0; p < PLACEMENTS.length; p++) {
          if (fits(i, m, p, phone, slot, width, height, keepOut, grow)) { mode = m; place = p; break search }
        }
      }
    }
    // Fade: a placed slab fades in; one with no room fades out where it was, then lets go of its layout.
    const target = mode ? 1 : 0
    let next = s.fade[i] + (target - s.fade[i]) * step
    if (Math.abs(target - next) < 0.01) next = target
    s.fade[i] = next
    if (mode) { slot.layout = layoutOf(i, mode, phone); slot.place = place }
    else if (next <= 0) slot.layout = null
    if (slot.layout) placeSlab(slot.sx, slot.sy, slot.layout.w, slot.layout.h, slot.place, phone, ZONE_LABEL.liftPx * s.level[i], slot.boxes)
    s.alpha[i] = slot.layout ? next * s.intro : 0
  }
}

/** Does zone i's slab fit in (mode, place)? Tested at full hover lift, so hovering never overlaps. */
function fits(i: number, mode: SlabMode, place: number, phone: boolean, slot: ZoneSlot, width: number, height: number, keepOut: Box, grow: number): boolean {
  const l = layoutOf(i, mode, phone)
  placeSlab(slot.sx, slot.sy, l.w, l.h, place, phone, ZONE_LABEL.liftPx, _try)
  blockBox(_try, _box)
  const m = phone ? ZONE_LABEL.marginPx.phone : ZONE_LABEL.marginPx.desktop
  if (_box[0] < 0 || _box[1] < m.top || _box[2] > width || _box[3] > height - m.bottom) return false
  if (hit(_box, keepOut, 0)) return false
  for (const c of _crowns) if (hit(_box, c, 0)) return false // the lit crowns stay clear (decision 82)
  for (const b of _placed) if (hit(_box, b, grow)) return false
  const b = _pool[_placed.length]
  b[0] = _box[0]; b[1] = _box[1]; b[2] = _box[2]; b[3] = _box[3]
  _placed.push(b)
  return true
}

// World point → canvas CSS px (y down), with the camera's current matrices.
const _p = { x: 0, y: 0 }
function projectToScreen(camera: THREE.Camera, v: { x: number; y: number; z: number }, width: number, height: number) {
  const m = camera.matrixWorldInverse.elements, pm = camera.projectionMatrix.elements
  const vx = m[0] * v.x + m[4] * v.y + m[8] * v.z + m[12]
  const vy = m[1] * v.x + m[5] * v.y + m[9] * v.z + m[13]
  const vz = m[2] * v.x + m[6] * v.y + m[10] * v.z + m[14]
  const cx = pm[0] * vx + pm[4] * vy + pm[8] * vz + pm[12]
  const cy = pm[1] * vx + pm[5] * vy + pm[9] * vz + pm[13]
  const cw = pm[3] * vx + pm[7] * vy + pm[11] * vz + pm[15]
  const w = cw || 1
  _p.x = (cx / w * 0.5 + 0.5) * width
  _p.y = (1 - (cy / w * 0.5 + 0.5)) * height
  return _p
}

/** The zone whose slab (face, band or stem) is under the canvas point (CSS px, y down), or −1. */
export function slabAt(s: ZoneScene, x: number, y: number): number {
  for (let j = PRIORITY.length - 1; j >= 0; j--) {
    const i = PRIORITY[j]
    const slot = s.slots[i]
    if (!slot.layout || s.alpha[i] < 0.5) continue
    const b = slot.boxes
    if (x >= b.faceX && x <= b.faceX + b.faceW && y >= b.faceY && y <= b.bandY1) return i
  }
  return -1
}

/** Every visible slab's box (CSS px, y UP like the landmark labels' boxes), for other labels to avoid. */
export function slabBoxesYUp(s: ZoneScene, out: [number, number, number, number][]): [number, number, number, number][] {
  out.length = 0
  for (let i = 0; i < N; i++) {
    const slot = s.slots[i]
    if (!slot.layout || s.alpha[i] <= 0) continue
    const b = slot.boxes
    out.push([b.faceX, s.height - b.bandY1, b.faceX + b.faceW, s.height - b.faceY])
  }
  return out
}

export const zoneIdAt = (i: number): SectionId | null => ZONES[i]?.id ?? null
