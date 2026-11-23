// The platform's geometry, in one place (lane R3). Pure math: no React, no WebGL, so the app and R4's camera
// can share it.
//
// LOCAL FRAME (metres): origin = the centre of the platform floor; +X along the track; +Z from the track to the
// platform's back wall; y up (0 = the platform floor). A group at (platform.x, platform.y, platform.z) with
// rotation.y = platform.heading (platforms.json conventions) maps it into the world. A camera on the platform
// looking along local −Z faces the far (track) wall: the poster wall.
//
//   z  +4.5 ┃ back wall (tile)        stair foot lands here, local z +3.0 (platforms.mjs STAIR_INSET_M)
//           ┃ platform floor (concrete)                 ── camera (content view)
//      −3.3 ┃ ┃ columns (green steel, every 4.6 m)
//      −4.5 ┃ ▓ tactile edge (0.6 m)  ── platform edge
//      −6.05  ═ track (rail top −1.05; ties, ballast at −1.32)
//      −7.5   ▬ third rail + cover board
//      −8.0 ┃ far wall: posters, black station sign, mosaic band + name tablet
import { PLATFORM } from "../constants"
import type { PlatformDef, ScreenRect } from "../types"

/** A platforms.json record: the frozen PlatformDef + R3's sidecar fields (platforms.mjs header). */
export type PlatformRecord = PlatformDef & {
  entrance: PlatformDef["entrance"] & { source?: "mta" | "approx"; type?: string; street?: string | null }
  next?: { to: string; minutes: number }[]
  bullets?: { label: string; color: string }[]
  track?: { x: number; y: number; z: number; offsetM: number }
  shapeId?: string
}

export const L = {
  halfLen: PLATFORM.lengthM / 2,
  edgeZ: -PLATFORM.widthM / 2,
  backZ: PLATFORM.widthM / 2,
  trackZ: -PLATFORM.widthM / 2 - 1.55,          // platforms.mjs EDGE_TO_TRACK_M
  gauge: 1.435,
  railTopY: -1.05,                              // platforms.mjs RAIL_TOP_BELOW_FLOOR_M
  ballastY: -1.32,
  thirdRailZ: -PLATFORM.widthM / 2 - 1.55 - 1.45,
  farZ: -PLATFORM.widthM / 2 - 1.55 - 1.95,     // the far (track) wall's face
  ceilY: PLATFORM.ceilingM,
  tactileM: PLATFORM.tactileEdgeM,
  stairZ: PLATFORM.widthM / 2 - 1.5,            // the stair's centreline (platforms.json: stair foot at local z ≈ +3.0)
  stairW: PLATFORM.stairWidthM,
  columnZ: -PLATFORM.widthM / 2 + 1.2,
  columnStep: 4.6,                              // 15 ft, the IRT column bay
  tileFromY: 0.3,                               // the far wall's tile starts 0.3 m above platform level; soot concrete below
  tubeY: PLATFORM.ceilingM - 0.42 - 0.155,        // continuous tube rows hang just under the beams (diffuser height)
  depth: PLATFORM.depthM,
  riserM: 0.1778, treadM: 0.2794, landingM: 1.5, // NYC street stairs (7" / 11"), platforms.mjs
} as const

/** Phones (and any portrait viewport) get the close-up framing and the narrow wall layout. */
export const isNarrow = (aspect: number) => aspect < 1

/** Hanging signs (station sign, Exit, LED board) hang from the ceiling at this depth: in front of the column line
 *  (L.columnZ), so no column ever stands between the camera and a DOM-covered sign. */
export const HANG_Z = L.edgeZ + 1.7

/** The furniture around the content view, in local x offsets from viewX (sorted x0 < x1). `dir` = the stair
 *  foot's walking direction: the layout is designed looking down the platform (+u = away from the stairs) and
 *  mirrored for dir −1.
 *  Landscape (the resting view looks ~23° down the platform): posters on the far wall; the station sign, Exit and
 *  LED board hang in a row above them (HANG_Z). Portrait: square-on and close, so everything is wall-mounted above
 *  the posters (the frame is too narrow for a hanging row). */
export function wallLayout(aspect: number, dir = 1) {
  const narrow = isNarrow(aspect)
  const wallZ = L.farZ + 0.05
  const m = <T extends { x0: number; x1: number }>(r: T): T => ({ ...r, x0: Math.min(dir * r.x0, dir * r.x1), x1: Math.max(dir * r.x0, dir * r.x1) })
  if (narrow) {
    return {
      narrow,
      poster: m({ x0: -1.25, x1: 1.25, y0: 0.2, y1: 1.94 }),
      tablet: null,
      sign: m({ x0: -1.25, x1: 1.25, y0: 2.86, y1: 3.24, z: wallZ, hang: false }),
      board: m({ x0: -1.25, x1: 0.5, y0: 2.02, y1: 2.78, z: wallZ, hang: false }),
      exit: m({ x0: 0.58, x1: 1.25, y0: 2.02, y1: 2.78, z: wallZ, hang: false }),
    }
  }
  return {
    narrow,
    poster: m({ x0: -3.2, x1: 3.5, y0: 0.22, y1: 2.42 }),
    // The mosaic name tablet over the posters (and one every 15 m along the wall).
    tablet: { cx: dir * 0.15, halfW: 1.25, y0: 2.56, y1: 3.24 },
    sign: m({ x0: -3.3, x1: -1.15, y0: 2.62, y1: 3.02, z: HANG_Z, hang: true }),
    exit: m({ x0: -0.98, x1: 0.62, y0: 2.64, y1: 3.0, z: HANG_Z, hang: true }),
    board: m({ x0: 0.82, x1: 3.0, y0: 2.22, y1: 3.02, z: HANG_Z, hang: true }),
  }
}
export type WallLayout = ReturnType<typeof wallLayout>

/** Column x positions (local). Phased so that, from the landscape resting view, no column crosses a sight line to
 *  the posters (the DOM posters would otherwise draw over a column that stands in front of them). */
export function columnXs(def: PlatformDef): number[] {
  const vx = viewX(def), d = stairFootLocal(def).dir
  const out: number[] = []
  const phase = vx + d * 0.9
  for (let k = -40; k <= 40; k++) {
    const x = phase + k * L.columnStep
    if (Math.abs(x) < L.halfLen - 1) out.push(x)
  }
  return out
}

/** Where the stair foot meets the platform, local x (from platforms.json, so R4's camera and the scene agree). */
export function stairFootLocal(def: PlatformDef): { x: number; z: number; dir: number } {
  const [bx, , bz] = def.stairs.bottom, [tx, , tz] = def.stairs.top
  const toLocal = localFromWorld(def)
  const b = toLocal(bx, bz), t = toLocal(tx, tz)
  return { x: b.x, z: b.z, dir: Math.sign(b.x - t.x) || 1 } // dir: +1 = walking down the stairs goes towards +X
}

/** The content view's centre along the platform: a few metres past the stair foot, clear of the stairwell. */
export function viewX(def: PlatformDef): number {
  const foot = stairFootLocal(def)
  const x = foot.x + foot.dir * 9
  const lim = L.halfLen - 12
  return Math.max(-lim, Math.min(lim, x))
}

/** world (x, z) → local (x, z) for this platform. */
export function localFromWorld(def: PlatformDef) {
  const { x: ox, z: oz, heading: h } = def.platform
  const c = Math.cos(h), s = Math.sin(h)
  // local +X = (cos h, −sin h), local +Z = (sin h, cos h) in world x/z
  return (wx: number, wz: number) => {
    const dx = wx - ox, dz = wz - oz
    return { x: dx * c - dz * s, z: dx * s + dz * c }
  }
}

/** local (x, y, z) → world [x, y, z]. */
export function worldFromLocal(def: PlatformDef) {
  const { x: ox, y: oy, z: oz, heading: h } = def.platform
  const c = Math.cos(h), s = Math.sin(h)
  return (lx: number, ly: number, lz: number): [number, number, number] =>
    [ox + lx * c + lz * s, oy + ly, oz - lx * s + lz * c]
}

/** The resting camera on the platform, facing the poster wall (R4: the end pose of the stairs move). */
export interface PlatformView { position: [number, number, number]; target: [number, number, number]; fov: number }
export function platformView(def: PlatformDef, aspect: number): PlatformView {
  const w = worldFromLocal(def), vx = viewX(def), d = stairFootLocal(def).dir
  if (isNarrow(aspect)) {
    return { position: w(vx, 1.5, L.edgeZ + 1.1), target: w(vx, 1.78, L.farZ), fov: 66 }
  }
  // Eye height, ~23° down the platform from square-on: the columns and the edge recede to a vanishing point.
  // Eye 1.7 m, pitched ~2° down (JUDGE r1: the dark track gap shows between the yellow edge and the tile).
  return { position: w(vx - d * 3.0, 1.7, 2.4), target: w(vx + d * 1.5, 1.3, L.farZ), fov: 38 }
}

/** A 3/4 view along the platform (the classic platform photo): from the back of the platform near the stairs,
 *  looking diagonally across the edge and down the station. For captures and R4's arrival framing. */
export function platformEstablishingView(def: PlatformDef, aspect: number): PlatformView {
  const w = worldFromLocal(def), vx = viewX(def), foot = stairFootLocal(def)
  const d = foot.dir // look away from the stairs, down the platform
  const narrow = isNarrow(aspect)
  // 3 m from the edge (close enough that the far rail and the ballast show over it), ~23° to the track, ~3° down.
  return { position: w(vx - d * 6, 1.65, L.edgeZ + 3.0), target: w(vx + d * 14, 0.4, L.edgeZ - 5.5), fov: narrow ? 66 : 52 }
}

export type PlatformRegion = "wall" | "board" | "door" | "exit"

/** The 4 world corners of a DOM region (CityApi.getPlatformRect). */
export function regionCorners(def: PlatformDef, region: PlatformRegion, aspect: number): [number, number, number][] {
  const w = worldFromLocal(def), vx = viewX(def), lay = wallLayout(aspect, stairFootLocal(def).dir)
  // Corner order: top-left, top-right, bottom-right, bottom-left as seen from the platform (local +X = right).
  const quad = (x0: number, x1: number, y0: number, y1: number, z: number) =>
    [w(vx + x0, y1, z), w(vx + x1, y1, z), w(vx + x1, y0, z), w(vx + x0, y0, z)]
  switch (region) {
    case "wall": return quad(lay.poster.x0, lay.poster.x1, lay.poster.y0, lay.poster.y1, L.farZ + 0.03)
    case "board": return quad(lay.board.x0, lay.board.x1, lay.board.y0, lay.board.y1, lay.board.z + 0.075)
    case "exit": return quad(lay.exit.x0, lay.exit.x1, lay.exit.y0, lay.exit.y1, lay.exit.z + 0.025)
    // R4's train: a door pair (1.27 m, IRT 50") centred on the view, car floor at platform level, on the car
    // side facing the platform (track centre + half a 2.67 m IRT car). R4 owns the train; this is where its
    // middle door should stop.
    case "door": return quad(-0.64, 0.64, 0.02, 1.95, L.trackZ + 1.335)
  }
}

/** A ScreenRect plus R3's extras: the region's 4 screen corners (tl, tr, br, bl; the rect is their bounds) and
 *  its size at the resting camera (CSS px), so the DOM can be mapped onto the quad with a matrix3d at a stable
 *  layout size. Extra fields on the frozen ScreenRect; readers of the contract ignore them. */
export type PlatformScreenRect = ScreenRect & { quad: [number, number][]; logical?: { width: number; height: number } }

/** Projects world corners to a viewport rect. `project` maps a world point to NDC (x, y in −1..1, z) or null. */
export function cornersToRect(
  corners: readonly [number, number, number][],
  project: (p: [number, number, number]) => [number, number, number] | null,
  size: { width: number; height: number; left: number; top: number },
): PlatformScreenRect | null {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  const quad: [number, number][] = []
  for (const c of corners) {
    const p = project(c)
    if (!p || p[2] < -1 || p[2] > 1) return null
    const sx = size.left + (p[0] * 0.5 + 0.5) * size.width
    const sy = size.top + (-p[1] * 0.5 + 0.5) * size.height
    quad.push([sx, sy])
    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy)
  }
  if (maxX < size.left || minX > size.left + size.width || maxY < size.top || minY > size.top + size.height) return null
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY, quad }
}
