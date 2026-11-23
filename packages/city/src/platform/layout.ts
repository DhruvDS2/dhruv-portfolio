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
  stripStep: 4.6,                               // fluorescent fixtures, between the columns
  stripZ: [-2.6, 0.4, 3.0] as readonly number[],
  depth: PLATFORM.depthM,
  riserM: 0.1778, treadM: 0.2794, landingM: 1.5, // NYC street stairs (7" / 11"), platforms.mjs
} as const

/** Phones (and any portrait viewport) get the close-up framing and the narrow wall layout. */
export const isNarrow = (aspect: number) => aspect < 1

/** The furniture near the content view, along x relative to the view centre. Metres, local frame. */
export function wallLayout(aspect: number) {
  const narrow = isNarrow(aspect)
  const posterHalf = narrow ? 1.3 : 3.5
  return {
    narrow,
    // Poster wall (DOM posters align here): on the far wall.
    poster: { x0: -posterHalf, x1: posterHalf, y0: 0.22, y1: 2.42 },
    // The mosaic name tablet centred over the posters (one every tabletStep along the wall).
    tablet: { halfW: 1.25, y0: 2.6, y1: 3.32 },
    // Hanging from the ceiling over the platform edge: the black station sign, the LED countdown board (DOM)
    // and the Exit sign (DOM link), facing the camera (+Z).
    hangZ: L.edgeZ + 0.45,
    sign: narrow ? { x0: -1.55, x1: 0.15, y0: 2.6, y1: 3.02 } : { x0: -4.6, x1: -1.6, y0: 2.62, y1: 3.08 },
    board: narrow ? { x0: 0.3, x1: 1.6, y0: 2.18, y1: 2.82 } : { x0: 1.3, x1: 3.9, y0: 2.3, y1: 3.05 },
    exit: narrow ? { x0: -1.55, x1: -0.55, y0: 2.18, y1: 2.5 } : { x0: -1.25, x1: 0.15, y0: 2.68, y1: 3.02 },
  }
}
export type WallLayout = ReturnType<typeof wallLayout>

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
  const w = worldFromLocal(def), vx = viewX(def)
  if (isNarrow(aspect)) {
    return { position: w(vx, 1.5, -1.0), target: w(vx, 1.62, L.farZ), fov: 64 }
  }
  return { position: w(vx, 1.6, 2.4), target: w(vx, 1.55, L.farZ), fov: 40 }
}

/** A 3/4 view along the platform (the classic platform photo): from the back of the platform near the stairs,
 *  looking diagonally across the edge and down the station. For captures and R4's arrival framing. */
export function platformEstablishingView(def: PlatformDef, aspect: number): PlatformView {
  const w = worldFromLocal(def), vx = viewX(def), foot = stairFootLocal(def)
  const d = foot.dir // look away from the stairs, down the platform
  const narrow = isNarrow(aspect)
  return { position: w(vx - d * 6, 1.62, L.backZ - 1.6), target: w(vx + d * 14, 1.25, L.trackZ + 0.5), fov: narrow ? 66 : 52 }
}

export type PlatformRegion = "wall" | "board" | "door" | "exit"

/** The 4 world corners of a DOM region (CityApi.getPlatformRect). */
export function regionCorners(def: PlatformDef, region: PlatformRegion, aspect: number): [number, number, number][] {
  const w = worldFromLocal(def), vx = viewX(def), lay = wallLayout(aspect)
  const quad = (x0: number, x1: number, y0: number, y1: number, z: number) =>
    [w(vx + x0, y0, z), w(vx + x1, y0, z), w(vx + x1, y1, z), w(vx + x0, y1, z)]
  switch (region) {
    case "wall": return quad(lay.poster.x0, lay.poster.x1, lay.poster.y0, lay.poster.y1, L.farZ + 0.03)
    case "board": return quad(lay.board.x0, lay.board.x1, lay.board.y0, lay.board.y1, lay.hangZ + 0.08)
    case "exit": return quad(lay.exit.x0, lay.exit.x1, lay.exit.y0, lay.exit.y1, lay.hangZ + 0.05)
    // R4's train: a door pair (1.27 m, IRT 50") centred on the view, car floor at platform level, on the car
    // side facing the platform (track centre + half a 2.67 m IRT car). R4 owns the train; this is where its
    // middle door should stop.
    case "door": return quad(-0.64, 0.64, 0.02, 1.95, L.trackZ + 1.335)
  }
}

/** Projects world corners to a viewport rect. `project` maps a world point to NDC (x, y in −1..1, z) or null. */
export function cornersToRect(
  corners: readonly [number, number, number][],
  project: (p: [number, number, number]) => [number, number, number] | null,
  size: { width: number; height: number; left: number; top: number },
): ScreenRect | null {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const c of corners) {
    const p = project(c)
    if (!p || p[2] < -1 || p[2] > 1) return null
    const sx = size.left + (p[0] * 0.5 + 0.5) * size.width
    const sy = size.top + (-p[1] * 0.5 + 0.5) * size.height
    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx); minY = Math.min(minY, sy); maxY = Math.max(maxY, sy)
  }
  if (maxX < size.left || minX > size.left + size.width || maxY < size.top || minY > size.top + size.height) return null
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}
