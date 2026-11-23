// Platform geometry (lane R3): everything in the LOCAL frame (layout.ts), merged into one BufferGeometry per
// material, so a platform is ~9 draw calls however much is in it. Built once when a platform becomes active
// (and again only if the viewport flips between portrait and landscape: the wall furniture moves).
// UVs: channel 0 in metres (the PBR maps repeat per metre, materials.ts REPEAT_M); channel 1 = atlas UVs (the
// column stripes, the sign bullets, the mosaic). Vertex colours carry the tint, grime and baked shading.
import { BufferGeometry, Color, Float32BufferAttribute } from "three"
import { HANG_Z, L, columnXs, stairFootLocal, viewX, wallLayout, type PlatformRecord } from "./layout"
import { MOSAIC_UV, TACTILE_UV, signCellUV } from "./atlas"
import { TUBE_ROWS } from "./materials"
import { ZONES } from "../constants"

type V3 = [number, number, number]
type UVRect = { u0: number; v0: number; u1: number; v1: number }
const lin = (hex: string, k = 1): V3 => { const c = new Color(hex); return [c.r * k, c.g * k, c.b * k] }
const grey = (v: number): V3 => [v, v, v]
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
const norm = (a: V3): V3 => scale(a, 1 / (len(a) || 1))

// Deterministic jitter.
function hash(n: number): number {
  let h = (n * 374761393) | 0
  h = (h ^ (h >>> 13)) * 1274126177
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

export class Geo {
  p: number[] = []; n: number[] = []; uv: number[] = []; uv1: number[] = []; c: number[] = []; i: number[] = []
  /** Quad o, o+u, o+u+v, o+v facing `nrm`. UV0 in metres (along u, along v) from uvOrigin; UV1 = rect. */
  quad(o: V3, u: V3, v: V3, nrm: V3, col: V3 | [V3, V3, V3, V3], opts: { uvOrigin?: [number, number]; rect?: UVRect } = {}) {
    const base = this.p.length / 3
    const pts = [o, add(o, u), add(add(o, u), v), add(o, v)]
    const lu = len(u), lv = len(v), [su, sv] = opts.uvOrigin ?? [0, 0]
    const uv0 = [[su, sv], [su + lu, sv], [su + lu, sv + lv], [su, sv + lv]]
    const r = opts.rect ?? { u0: 0, v0: 0, u1: 1, v1: 1 }
    const uv1 = [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]]
    const cols = (Array.isArray(col[0]) ? col : [col, col, col, col]) as V3[]
    for (let k = 0; k < 4; k++) {
      this.p.push(...pts[k]); this.n.push(...nrm); this.uv.push(...uv0[k]); this.uv1.push(...uv1[k]); this.c.push(...cols[k])
    }
    if (dot(cross(u, v), nrm) >= 0) this.i.push(base, base + 1, base + 2, base, base + 2, base + 3)
    else this.i.push(base, base + 2, base + 1, base, base + 3, base + 2)
  }
  /** Axis-aligned box; `skip` omits faces by name (px nx py ny pz nz); `faceCol` overrides a face's colour. */
  box(min: V3, max: V3, col: V3, opts: { skip?: string; faceCol?: Partial<Record<string, V3>>; rect?: UVRect } = {}) {
    const [x0, y0, z0] = min, [x1, y1, z1] = max
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0
    const face = (name: string, o: V3, u: V3, v: V3, nrm: V3, uvo: [number, number]) => {
      if (opts.skip?.includes(name)) return
      this.quad(o, u, v, nrm, opts.faceCol?.[name] ?? col, { uvOrigin: uvo, rect: opts.rect })
    }
    face("pz", [x0, y0, z1], [dx, 0, 0], [0, dy, 0], [0, 0, 1], [x0, y0])
    face("nz", [x1, y0, z0], [-dx, 0, 0], [0, dy, 0], [0, 0, -1], [-x1, y0])
    face("px", [x1, y0, z1], [0, 0, -dz], [0, dy, 0], [1, 0, 0], [-z1, y0])
    face("nx", [x0, y0, z0], [0, 0, dz], [0, dy, 0], [-1, 0, 0], [z0, y0])
    face("py", [x0, y1, z1], [dx, 0, 0], [0, 0, -dz], [0, 1, 0], [x0, -z1])
    face("ny", [x0, y0, z0], [dx, 0, 0], [0, 0, dz], [0, -1, 0], [x0, z0])
  }
  /** An oriented beam from a to b (square section w × h, `up` = the h direction hint). */
  beam(a: V3, b: V3, w: number, h: number, col: V3, up: V3 = [0, 1, 0]) {
    const d = add(b, scale(a, -1)), f = norm(d)
    const side = norm(cross(f, up)), top = norm(cross(side, f))
    const s = scale(side, w / 2), t = scale(top, h / 2)
    const c = (k1: number, k2: number) => add(add(a, scale(s, k1)), scale(t, k2))
    this.quad(c(-1, 1), d, scale(s, 2), top, col)
    this.quad(c(-1, -1), d, scale(s, 2), scale(top, -1), col)
    this.quad(c(1, -1), d, scale(t, 2), side, col)
    this.quad(c(-1, -1), d, scale(t, 2), scale(side, -1), col)
  }
  /** Four arbitrary (planar) corners p0 p1 p2 p3 facing `nrm`; UV0 = (along `uAxis`, y) in metres. */
  quad4(pts: [V3, V3, V3, V3], nrm: V3, col: V3, uAxis: V3 = [1, 0, 0], rect?: UVRect) {
    const base = this.p.length / 3
    const r = rect ?? { u0: 0, v0: 0, u1: 1, v1: 1 }, cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2
    for (const q of pts) { this.p.push(...q); this.n.push(...nrm); this.uv.push(dot(q, uAxis), q[1]); this.uv1.push(cu, cv); this.c.push(...col) }
    if (dot(cross(add(pts[1], scale(pts[0], -1)), add(pts[2], scale(pts[0], -1))), nrm) >= 0) this.i.push(base, base + 1, base + 2, base, base + 2, base + 3)
    else this.i.push(base, base + 2, base + 1, base, base + 3, base + 2)
  }
  /** One triangle facing `nrm` (UV1 = the rect's centre). */
  tri(a: V3, b: V3, c: V3, nrm: V3, col: V3, rect?: UVRect) {
    const base = this.p.length / 3
    const r = rect ?? { u0: 0, v0: 0, u1: 1, v1: 1 }, cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2
    for (const q of [a, b, c]) { this.p.push(...q); this.n.push(...nrm); this.uv.push(q[0], q[1]); this.uv1.push(cu, cv); this.c.push(...col) }
    if (dot(cross(add(b, scale(a, -1)), add(c, scale(a, -1))), nrm) >= 0) this.i.push(base, base + 1, base + 2)
    else this.i.push(base, base + 2, base + 1)
  }
  get empty() { return this.i.length === 0 }
  build(): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute("position", new Float32BufferAttribute(this.p, 3))
    g.setAttribute("normal", new Float32BufferAttribute(this.n, 3))
    g.setAttribute("uv", new Float32BufferAttribute(this.uv, 2))
    g.setAttribute("uv1", new Float32BufferAttribute(this.uv1, 2))
    g.setAttribute("color", new Float32BufferAttribute(this.c, 3))
    g.setIndex(this.i)
    g.computeBoundingSphere()
    return g
  }
}

export interface SignText { text: string; position: V3; fontSize: number; anchorX: "left" | "center" | "right"; color: string; maxWidth?: number }
export interface PlatformBuild {
  tile: Geo; concrete: Geo; ballast: Geo; steel: Geo; column: Geo; tube: Geo; sign: Geo; mosaic: Geo
  texts: SignText[]
  viewX: number
}

const TUNNEL = 40          // the trackway continues this far beyond each end, fading to black
const COL_GREEN = "#38503F"           // weathered olive-grey green (W 4 St; JUDGE r1), ×1.7 in lin() below to land near #323E2F rendered
const FLOOR = lin("#C9D0D8")          // cools the beige concrete map to the reference's grey
const CEIL = lin("#9A7A52")             // × the beige concrete map ≈ #4A3B28 warm brown-grey albedo (JUDGE r1)
const BEAM = lin("#8A6C48")
const SOOT = lin("#5A4C3E", 1.0)       // soot-black concrete below the tile and at the edge (#1C1813–#241E17 rendered)
const YELLOW = "#E3B21C"

export function buildPlatform(def: PlatformRecord, narrow: boolean): PlatformBuild {
  const lay = wallLayout(narrow ? 0.5 : 1.6, stairFootLocal(def).dir)
  const tile = new Geo(), concrete = new Geo(), ballast = new Geo(), steel = new Geo()
  const column = new Geo(), tube = new Geo(), sign = new Geo(), mosaic = new Geo()
  const texts: SignText[] = []
  const H = L.halfLen, vx = viewX(def)
  const WHITE = signCellUV(0)

  // ── The stairs (from platforms.json: foot on the platform, top at the street) ──────────────────────
  const foot = stairFootLocal(def), dir = foot.dir
  const [tx, , tz] = def.stairs.top, [bx, , bz] = def.stairs.bottom
  const runM = Math.hypot(tx - bx, tz - bz)
  const nRisers = Math.round(L.depth / L.riserM), rise = L.depth / nRisers
  const tread = (runM - L.landingM) / (nRisers - 2), landingAt = Math.floor(nRisers / 2)
  const sOf = (k: number) => k * tread + (k > landingAt ? L.landingM - tread : 0) // horizontal start of riser k from the foot
  const xAt = (s: number) => foot.x - dir * s                                       // up the stairs = −dir
  const sz0 = L.stairZ - L.stairW / 2
  // the stairwell runs from the inner wall (the parapet's stair face) to the back wall: treads span it wall to wall
  const SW0 = sz0 - 0.15 + 0.3, SWW = L.backZ - SW0
  const stairY = (s: number) => { // the nosing line height at horizontal distance s from the foot
    for (let k = nRisers - 1; k >= 0; k--) if (s >= sOf(k)) return Math.min(L.depth, (k + 1) * rise)
    return 0
  }
  // Where the stair passes through the platform ceiling (2.3 m headroom above the nosings).
  let sCeil = 0
  while (sCeil < runM && stairY(sCeil) + 2.3 < L.ceilY) sCeil += 0.1
  const openA = xAt(Math.max(0, sCeil - 0.6)), openB = xAt(runM + 0.5)
  const opMin = Math.min(openA, openB), opMax = Math.max(openA, openB)
  const opZ0 = sz0 - 0.2

  // ── Tile: far wall, back wall, end walls, stairwell walls ────────────────────────────────────────────
  const bay = L.columnStep
  for (let x = -H; x < H - 1e-6; x += bay) {
    const w = Math.min(bay, H - x), j = 0.93 + hash(Math.round(x * 10)) * 0.09
    // far wall: dark soot concrete from the track bed to 0.3 m above platform level (as in real stations), tile above
    concrete.quad([x, L.ballastY, L.farZ], [w, 0, 0], [0, L.tileFromY - L.ballastY, 0], [0, 0, 1],
      [scale(SOOT, 0.7 * j), scale(SOOT, 0.7 * j), scale(SOOT, j), scale(SOOT, j)], { uvOrigin: [x, L.ballastY] })
    const rows: [number, number, number, number][] = [[L.tileFromY, 0.75, 0.62, 0.86], [0.75, L.ceilY, 0.86, 0.9]]
    for (const [y0, y1, c0, c1] of rows) {
      tile.quad([x, y0, L.farZ], [w, 0, 0], [0, y1 - y0, 0], [0, 0, 1],
        [grey(c0 * j), grey(c0 * j), grey(c1 * j), grey(c1 * j)], { uvOrigin: [x, y0] })
    }
    // back wall (platform side)
    for (const [y0, y1, c0, c1] of [[0, 0.3, 0.6, 0.86], [0.3, L.ceilY, 0.86, 0.9]] as const) {
      tile.quad([x + w, y0, L.backZ], [-w, 0, 0], [0, y1 - y0, 0], [0, 0, -1],
        [grey(c0 * j), grey(c0 * j), grey(c1 * j), grey(c1 * j)], { uvOrigin: [-(x + w), y0] })
    }
  }
  for (const s of [-1, 1]) { // end walls over the platform, lintels over the track tunnel
    const x = s * H, n: V3 = [-s, 0, 0]
    tile.quad([x, 0, L.edgeZ], [0, 0, L.backZ - L.edgeZ], [0, L.ceilY, 0], n, grey(0.84), { uvOrigin: [L.edgeZ, 0] })
    tile.quad([x, L.ceilY - 0.55, L.farZ], [0, 0, L.edgeZ - L.farZ], [0, 0.55, 0], n, grey(0.8), { uvOrigin: [L.farZ, L.ceilY - 0.55] })
  }
  // Stairwell: the parapet along the stair on the platform side (to 1.0 m above the nosings, full height once
  // the stair is in the ceiling), then both stairwell walls up to the street.
  {
    const pz = sz0 - 0.15, steps = 24
    for (let k = 0; k < steps; k++) {
      const sA = (runM * k) / steps, sB = (runM * (k + 1)) / steps
      const xA = xAt(sA), xB = xAt(sB)
      const topA = Math.min(L.ceilY, stairY(sA) + 1.0), topB = Math.min(L.ceilY, stairY(sB) + 1.0)
      const top = (topA + topB) / 2
      // platform face (−Z) and stair face (+Z) of the parapet, then the upper stairwell walls (above the ceiling)
      tile.quad([xA, 0, pz], [xB - xA, 0, 0], [0, top, 0], [0, 0, -1], grey(0.86), { uvOrigin: [-xA, 0] })
      tile.quad([xA, 0, pz + 0.3], [xB - xA, 0, 0], [0, top, 0], [0, 0, 1], grey(0.82), { uvOrigin: [xA, 0] })
      // Upper stairwell walls (both sides) from the platform ceiling up to a smooth soffit 2.6 m over the stair line,
      // clipped at the street; trapezoids, so the walls meet the sloped soffit with no saw-tooth gaps.
      const lineA = (L.depth * sA) / runM, lineB = (L.depth * sB) / runM
      const hiA = Math.min(L.depth, lineA + 2.6), hiB = Math.min(L.depth, lineB + 2.6)
      if (hiB > L.ceilY || hiA > L.ceilY) {
        const a = Math.max(L.ceilY, hiA), b = Math.max(L.ceilY, hiB)
        const zi = pz + 0.3
        tile.quad4([[xA, L.ceilY, zi], [xB, L.ceilY, zi], [xB, b, zi], [xA, a, zi]], [0, 0, 1], grey(0.8), [dir, 0, 0])
        tile.quad4([[xA, L.ceilY, L.backZ], [xB, L.ceilY, L.backZ], [xB, b, L.backZ], [xA, a, L.backZ]], [0, 0, -1], grey(0.8), [-dir, 0, 0])
        if (lineB + 2.6 < L.depth + 0.3 && b > L.ceilY) concrete.quad4([[xA, a, zi], [xB, b, zi], [xB, b, L.backZ], [xA, a, L.backZ]], [0, -1, 0], grey(0.5))
      }
    }
    // At the street: a sidewalk patch around the opening, and the entrance railing (both long sides + the closed
    // end over the descending stair; open where you step in at the top).
    let sOpen = runM
    while (sOpen > 0 && stairY(sOpen) + 2.6 > L.depth) sOpen -= 0.1
    const oA = xAt(sOpen), oB = xAt(runM + 0.6), oMin = Math.min(oA, oB), oMax = Math.max(oA, oB)
    const zA = pz, zB = L.backZ, Y = L.depth - 0.002
    const walk = (xa: number, xb: number, za: number, zb: number) => {
      if (xb - xa > 0.01 && zb - za > 0.01) concrete.quad([xa, Y, za], [xb - xa, 0, 0], [0, 0, zb - za], [0, 1, 0], lin("#B9B4AA", 0.95), { uvOrigin: [xa, za] })
    }
    walk(oMin - 4, oMax + 4, zA - 3.5, zA + 0.3); walk(oMin - 4, oMax + 4, zB, zB + 2.5)
    walk(oMin - 4, oMin, zA + 0.3, zB); walk(oMax, oMax + 4, zA + 0.3, zB)
    const rail = lin(COL_GREEN, 1.7), RW = { u0: 0.1, u1: 0.4, v0: 0.1, v1: 0.9 }
    // open ironwork: top + bottom rails, square posts every 0.9 m, thin balusters every 0.14 m
    const railRun = (xa: number, xb: number, za: number, zb: number) => {
      for (const [y0, y1] of [[L.depth + 0.98, L.depth + 1.05], [L.depth + 0.1, L.depth + 0.14]]) column.box([xa, y0, za], [xb, y1, zb], rail, { rect: RW })
    }
    for (const z of [zA - 0.05, zB - 0.02]) {
      railRun(oMin, oMax, z - 0.025, z + 0.025)
      for (let x = oMin; x <= oMax + 1e-6; x += 0.9) column.box([x - 0.03, L.depth, z - 0.03], [x + 0.03, L.depth + 1.12, z + 0.03], rail, { skip: "ny", rect: RW })
      for (let x = oMin + 0.07; x < oMax; x += 0.14) column.box([x - 0.008, L.depth + 0.14, z - 0.008], [x + 0.008, L.depth + 0.98, z + 0.008], rail, { skip: "nypy", rect: RW })
    }
    const endX = oA // the closed end, over the descending stair
    railRun(endX - 0.025, endX + 0.025, zA - 0.05, zB)
    for (let z = zA + 0.07; z < zB; z += 0.14) column.box([endX - 0.008, L.depth + 0.14, z - 0.008], [endX + 0.008, L.depth + 0.98, z + 0.008], rail, { skip: "nypy", rect: RW })
    // the parapet's top cap
    concrete.quad([xAt(0), 1.0, pz], [xAt(sCeil) - xAt(0), Math.min(L.ceilY, stairY(sCeil) + 1) - 1, 0], [0, 0, 0.3], [0, 1, 0], grey(0.55))
  }

  // ── Concrete: floor, tactile edge, edge face, ceiling, stairs, ties, cover board, tunnel ─────────────
  {
    const z0 = L.edgeZ + L.tactileM
    for (let x = -H; x < H - 1e-6; x += bay) {
      const w = Math.min(bay, H - x), j = 0.92 + hash(Math.round(x * 7) + 3) * 0.12
      const zs = [z0, z0 + 0.9, L.backZ - 0.6, L.backZ], cs = [0.5, 0.66, 0.66, 0.5]
      const f = (k: number) => scale(FLOOR, cs[k] * j)
      for (let k = 0; k < 3; k++) {
        concrete.quad([x, 0, zs[k + 1]], [w, 0, 0], [0, 0, zs[k] - zs[k + 1]], [0, 1, 0],
          [f(k + 1), f(k + 1), f(k), f(k)], { uvOrigin: [x, -zs[k + 1]] })
      }
    }
    // tactile strip: safety-yellow truncated-dome tiles (sign atlas cell, below), raised 4 mm; then the dark edge
    // lip (rubbing board) and the sooty vertical face of the platform edge
    const tw = L.tactileM - 0.06
    for (let x = -H; x < H - 1e-6; x += tw) {
      const w = Math.min(tw, H - x)
      sign.quad([x, 0.004, z0], [w, 0, 0], [0, 0, -tw], [0, 1, 0], grey(1), { rect: { ...TACTILE_UV, u1: TACTILE_UV.u0 + (TACTILE_UV.u1 - TACTILE_UV.u0) * (w / tw) } })
    }
    sign.box([-H, -0.03, L.edgeZ], [H, 0.006, L.edgeZ + 0.06], lin("#15120E"), { skip: "nynxpx", rect: WHITE })
    concrete.quad([-H, L.ballastY, L.edgeZ], [2 * H, 0, 0], [0, -L.ballastY - 0.03, 0], [0, 0, -1],
      [scale(SOOT, 0.5), scale(SOOT, 0.5), scale(SOOT, 0.8), scale(SOOT, 0.8)], { uvOrigin: [-H, L.ballastY] })
    // ceiling: over the track + platform, minus the stair opening
    const ceil = (xa: number, xb: number, za: number, zb: number) => {
      if (xb - xa < 0.01 || zb - za < 0.01) return
      concrete.quad([xa, L.ceilY, za], [xb - xa, 0, 0], [0, 0, zb - za], [0, -1, 0], CEIL, { uvOrigin: [xa, za] })
    }
    ceil(-H, H, L.farZ, opZ0)
    ceil(-H, opMin, opZ0, L.backZ)
    ceil(opMax, H, opZ0, L.backZ)
    // stairs: riser + tread per step, a yellow nosing strip on each tread, the landing half way
    for (let k = 0; k < nRisers; k++) {
      const s = sOf(k), y0 = k * rise, y1 = (k + 1) * rise
      const sNext = k + 1 < nRisers ? sOf(k + 1) : s + 0.6
      const xA = xAt(s), xB = xAt(sNext)
      // riser (faces the foot, i.e. +dir)
      concrete.quad([xA, y0, SW0], [0, 0, SWW], [0, rise, 0], [dir, 0, 0], grey(0.44), { uvOrigin: [SW0, y0] })
      // tread
      concrete.quad([xA, y1, SW0], [xB - xA, 0, 0], [0, 0, SWW], [0, 1, 0], grey(k === landingAt ? 0.6 : 0.56), { uvOrigin: [xA, SW0] })
      concrete.quad([xA - dir * 0.001, y1 + 0.002, SW0], [-dir * 0.05, 0, 0], [0, 0, SWW], [0, 1, 0], lin(YELLOW, 0.95))
    }
    // ties (sleepers) under the running rails, into the tunnels
    for (let x = -H - TUNNEL, k = 0; x <= H + TUNNEL; x += 0.61, k++) {
      const j = 0.85 + hash(k + 11) * 0.3, fade = tunnelFade(x)
      concrete.box([x - 0.115, L.ballastY - 0.06, L.trackZ - 1.3], [x + 0.115, L.ballastY + 0.09, L.trackZ + 1.3],
        scale(lin("#3B2C22"), j * fade), { skip: "ny" })
    }
    // third-rail cover board
    concrete.box([-H - TUNNEL, L.railTopY + 0.2, L.thirdRailZ - 0.2], [H + TUNNEL, L.railTopY + 0.235, L.thirdRailZ + 0.2], lin("#6B5236", 0.8), { skip: "ny" })
    // tunnels beyond each end: far wall, near wall and roof, dark concrete fading to black
    for (const s of [-1, 1]) {
      const xa = s * H, xb = s * (H + TUNNEL)
      const c0 = grey(0.22), c1 = grey(0.0)
      const cols: [V3, V3, V3, V3] = [c0, c1, c1, c0]
      concrete.quad([xa, L.ballastY, L.farZ], [xb - xa, 0, 0], [0, L.ceilY - L.ballastY, 0], [0, 0, 1], cols)
      concrete.quad([xa, L.ballastY, L.edgeZ], [xb - xa, 0, 0], [0, L.ceilY - L.ballastY, 0], [0, 0, -1], cols)
      concrete.quad([xa, L.ceilY, L.farZ], [xb - xa, 0, 0], [0, 0, L.edgeZ - L.farZ], [0, -1, 0], cols)
      concrete.quad([xb, L.ballastY, L.farZ], [0, 0, L.edgeZ - L.farZ], [0, L.ceilY - L.ballastY, 0], [-s, 0, 0], grey(0))
    }
  }

  // ── Ballast ────────────────────────────────────────────────────────────────────────────────────────
  for (let x = -H - TUNNEL; x < H + TUNNEL - 1e-6; x += 10) {
    const fA = tunnelFade(x), fB = tunnelFade(x + 10)
    const zs = [L.farZ, L.farZ + 0.6, L.edgeZ - 0.7, L.edgeZ], cs = [0.45, 0.78, 0.7, 0.32]
    for (let k = 0; k < 3; k++) {
      ballast.quad([x, L.ballastY, zs[k + 1]], [10, 0, 0], [0, 0, zs[k] - zs[k + 1]], [0, 1, 0],
        [grey(cs[k + 1] * fA), grey(cs[k + 1] * fB), grey(cs[k] * fB), grey(cs[k] * fA)], { uvOrigin: [x, -zs[k + 1]] })
    }
  }

  // ── Steel: rails, third rail, chairs, handrails, fixtures, poster frame, rods ─────────────────────────
  {
    const X0 = -H - TUNNEL, X1 = H + TUNNEL
    for (const side of [-1, 1]) {
      const zc = L.trackZ + side * (L.gauge / 2 + 0.036)
      steel.box([X0, L.railTopY - 0.05, zc - 0.036], [X1, L.railTopY, zc + 0.036], grey(0.45),
        { skip: "nxpx", faceCol: { py: grey(0.95) } })
      steel.box([X0, L.railTopY - 0.15, zc - 0.009], [X1, L.railTopY - 0.05, zc + 0.009], lin("#5A4030", 0.5), { skip: "nxpxpyny" })
      steel.box([X0, L.railTopY - 0.17, zc - 0.07], [X1, L.railTopY - 0.15, zc + 0.07], lin("#5A4030", 0.5), { skip: "nxpxny" })
    }
    steel.box([X0, L.railTopY - 0.08, L.thirdRailZ - 0.04], [X1, L.railTopY + 0.07, L.thirdRailZ + 0.04], grey(0.4), { skip: "nxpxny" })
    for (let x = X0 + 1; x < X1; x += 3) {
      steel.box([x - 0.08, L.ballastY + 0.09, L.thirdRailZ - 0.07], [x + 0.08, L.railTopY - 0.08, L.thirdRailZ + 0.07], lin("#B8AE96", 0.7), { skip: "ny" })
      steel.box([x - 0.02, L.railTopY + 0.07, L.thirdRailZ + 0.16], [x + 0.02, L.railTopY + 0.2, L.thirdRailZ + 0.2], grey(0.3), { skip: "ny" })
    }
    // stair handrails, both sides, 0.9 m over the nosing line
    for (const z of [SW0 + 0.08, L.backZ - 0.08]) {
      steel.beam([xAt(-0.3), 0.95, z], [xAt(runM + 0.3), L.depth + 0.95, z], 0.05, 0.05, grey(0.7))
    }
    // fluorescent rows: continuous runs of 4 ft (1.22 m) tubes hung just under the beams (TUBE_ROWS: above the
    // yellow edge, over the back half, over the track); white housing channel + the lit diffuser (tube material).
    // The station shader lights the platform from these same rows (materials.ts).
    const fixL = 1.22, gap = 0.06
    for (const [ty, tz] of TUBE_ROWS) {
      steel.box([-H + 0.5, ty + 0.002, tz - 0.09], [H - 0.5, ty + 0.12, tz + 0.09], grey(0.78), { skip: "py" })
      for (let x = -H + 0.55; x + fixL <= H - 0.5; x += fixL + gap) {
        tube.quad([x, ty, tz - 0.055], [fixL, 0, 0], [0, 0, 0.11], [0, -1, 0], grey(1))
      }
      // hangers up to the beams
      for (let x = -H + 1; x < H - 1; x += L.columnStep / 2) steel.box([x - 0.01, ty + 0.12, tz - 0.01], [x + 0.01, L.ceilY - 0.4, tz + 0.01], grey(0.4), { skip: "pyny" })
    }
    // the poster frame (aluminium) around the poster wall
    const P = lay.poster, fz = L.farZ
    const fr = (x0: number, x1: number, y0: number, y1: number) => steel.box([vx + x0, y0, fz], [vx + x1, y1, fz + 0.045], grey(0.62), { skip: "nz" })
    fr(P.x0 - 0.07, P.x1 + 0.07, P.y0 - 0.07, P.y0)
    fr(P.x0 - 0.07, P.x1 + 0.07, P.y1, P.y1 + 0.07)
    fr(P.x0 - 0.07, P.x0, P.y0, P.y1)
    fr(P.x1, P.x1 + 0.07, P.y0, P.y1)
    // rods for everything that hangs
    for (const r of [lay.sign, lay.board, lay.exit]) if (r.hang) for (const x of [r.x0 + 0.15, r.x1 - 0.15]) {
      steel.box([vx + x - 0.012, r.y1, r.z - 0.012], [vx + x + 0.012, L.ceilY, r.z + 0.012], grey(0.35), { skip: "pyny" })
    }
  }

  // ── Columns (green steel H-columns, yellow base over a black kick band, as at W 4 St); the ceiling's exposed
  // beams (transverse, every bay) and the girder over the column line, painted dark ──────────────────────────
  {
    const green = lin(COL_GREEN, 1.7), cz = L.columnZ, top = L.ceilY - 0.42
    const xs = columnXs(def)
    const W1 = { u0: 0.1, u1: 0.4, v0: 0.1, v1: 0.9 }
    const yellow = lin(YELLOW, 1.05), kick = grey(0.015)
    xs.forEach((x, n) => {
      for (const [za, zb] of [[cz - 0.16, cz - 0.13], [cz + 0.13, cz + 0.16]]) {
        column.box([x - 0.15, 0.82, za], [x + 0.15, top, zb], green, { rect: W1 })
        column.box([x - 0.15, 0.14, za], [x + 0.15, 0.82, zb], yellow, { skip: "pyny", rect: W1 })
        column.box([x - 0.15, 0, za], [x + 0.15, 0.14, zb], kick, { skip: "pyny", rect: W1 })
      }
      column.box([x - 0.012, 0.82, cz - 0.13], [x + 0.012, top, cz + 0.13], green, { skip: "pzny", rect: W1 })
      column.box([x - 0.012, 0.14, cz - 0.13], [x + 0.012, 0.82, cz + 0.13], yellow, { skip: "pznypy", rect: W1 })
      column.box([x - 0.012, 0, cz - 0.13], [x + 0.012, 0.14, cz + 0.13], kick, { skip: "pznypy", rect: W1 })
      // the cap plate where the column meets the girder
      column.box([x - 0.2, top - 0.04, cz - 0.2], [x + 0.2, top, cz + 0.2], scale(green, 0.8), { skip: "py", rect: W1 })
      // column ID plate (the bay number from the station's end, as stencilled on NYC columns), on the platform-side flange
      sign.quad([x - 0.12, 2.06, cz + 0.162], [0.24, 0, 0], [0, 0.22, 0], [0, 0, 1], grey(0.012), { rect: WHITE })
      texts.push({ text: String(n + 1), position: [x, 2.17, cz + 0.164], fontSize: 0.13, anchorX: "center", color: "#F2F2F2" })
    })
    // exposed beams across the station (each bay, over the columns and halfway between), 0.42 m deep
    for (let x = xs[0] - bay; x < H; x += bay / 2) {
      if (x < -H + 0.3) continue
      concrete.box([x - 0.1, L.ceilY - 0.42, L.farZ], [x + 0.1, L.ceilY, L.backZ], BEAM, { skip: "py" })
    }
    concrete.box([-H, top, cz - 0.2], [H, L.ceilY, cz + 0.2], BEAM, { skip: "pynxpx" })
    concrete.box([-H, L.ceilY - 0.3, L.farZ + 0.4], [H, L.ceilY, L.farZ + 0.7], BEAM, { skip: "pynxpx" })
  }

  // ── Signs: hanging station sign, far-wall station signs, LED board housing, Exit sign, poster backing ──
  {
    const black = grey(0.008), rule = grey(0.85)
    const bullets = def.bullets ?? def.routes.map(r => ({ label: r, color: "#808183" }))
    const stationSign = (x0: number, x1: number, y0: number, y1: number, z: number) => {
      const h = y1 - y0, t = 0.04
      sign.box([x0, y0, z - t], [x1, y1, z], black, { rect: WHITE })
      sign.quad([x0 + 0.05, y1 - 0.075, z + 0.001], [x1 - x0 - 0.1, 0, 0], [0, 0.012, 0], [0, 0, 1], rule, { rect: WHITE })
      const d = Math.min(0.32, h * 0.62), by = y0 + (h - 0.075 - d) / 2 + 0.005
      let bxR = x1 - 0.08
      for (let k = bullets.length - 1; k >= 0; k--) {
        sign.quad([bxR - d, by, z + 0.002], [d, 0, 0], [0, d, 0], [0, 0, 1], grey(1), { rect: signCellUV(k + 1) })
        bxR -= d + 0.05
      }
      // Inter Tight Bold averages ~0.54 em per character on these names; fit the free width, one line.
      const free = bxR - x0 - 0.16
      texts.push({ text: def.name, position: [x0 + 0.09, by + d / 2, z + 0.003], fontSize: Math.min(0.24, d * 0.92, free / (0.54 * def.name.length)), anchorX: "left", color: "#FFFFFF" })
    }
    const S = lay.sign
    stationSign(vx + S.x0, vx + S.x1, S.y0, S.y1, S.z + 0.02)
    // and every 13.8 m (3 bays) down the platform, over the edge, between columns
    for (let k = -5; k <= 5; k++) {
      const x = vx + k * bay * 3
      if (k === 0 || Math.abs(x) > H - 3) continue
      stationSign(x - 1.5, x + 1.5, 2.72, 3.12, HANG_Z + 0.02)
      for (const rx of [x - 1.35, x + 1.35]) steel.box([rx - 0.012, 3.12, HANG_Z - 0.012], [rx + 0.012, L.ceilY, HANG_Z + 0.012], grey(0.35), { skip: "pyny" })
    }
    // black signs along the far wall, every 15 m, clear of the poster wall
    for (let x = vx - 15 * 6; x <= vx + 15 * 6; x += 15) {
      if (Math.abs(x - vx) < 6 || Math.abs(x) > H - 3) continue
      stationSign(x - 1.4, x + 1.4, 1.95, 2.42, L.farZ + 0.045)
    }
    // LED board: a black housing (the DOM board is drawn over its face)
    const B = lay.board
    sign.box([vx + B.x0 - 0.06, B.y0 - 0.06, B.z - 0.04], [vx + B.x1 + 0.06, B.y1 + 0.06, B.z + 0.07], grey(0.02), { rect: WHITE })
    sign.quad([vx + B.x0, B.y0, B.z + 0.071], [B.x1 - B.x0, 0, 0], [0, B.y1 - B.y0, 0], [0, 0, 1], lin("#140A02"), { rect: WHITE })
    // the LED rows in 3D too (the DOM board covers them exactly while a platform is on screen; R4's moves and
    // the money shot still see a live board): the other sections, soonest first, scheduled minutes (GTFS)
    const rows = (def.next ?? []).slice(0, 5), bh = B.y1 - B.y0, rowH = (bh - 0.08) / Math.max(4, rows.length)
    rows.forEach((r, i) => {
      const z = ZONES.find(zn => zn.id === r.to)
      if (!z) return
      const y = B.y1 - 0.04 - rowH * (i + 0.5), fs = Math.min(rowH * 0.62, (B.x1 - B.x0) / 15)
      texts.push({ text: `${z.letter}  ${z.label.toUpperCase()}`, position: [vx + B.x0 + 0.06, y, B.z + 0.073], fontSize: fs, anchorX: "left", color: "#FFB43C" })
      texts.push({ text: `${r.minutes} MIN`, position: [vx + B.x1 - 0.06, y, B.z + 0.073], fontSize: fs, anchorX: "right", color: "#FFB43C" })
    })
    // Exit sign (as at W 4 St): black panel, white up arrow, a red panel with "Exit", the street it leads to
    // (the real MTA entrance's street, platforms.json entrance.street). The DOM link sits over all of it.
    const E = lay.exit, ez = E.z + 0.02, eh0 = E.y1 - E.y0, ew = E.x1 - E.x0
    sign.box([vx + E.x0, E.y0, ez - 0.035], [vx + E.x1, E.y1, ez], black, { rect: WHITE })
    // [arrow][red "Exit"] needs ~2.2 × its height: shrink to fit; the street goes right of it, or below on a tall sign.
    const street = signStreet(def.entrance.street)
    const eh = Math.min(eh0, (ew - 0.1) / 2.2)
    const streetRight = !!street && ew - (0.1 + 2.15 * eh) > 0.45
    const streetBelow = !!street && !streetRight && eh0 > 1.7 * eh
    const ey0 = streetBelow ? E.y1 - eh - 0.03 : E.y0 + (eh0 - eh) / 2
    const ax = vx + E.x0 + 0.06 + eh * 0.28, ay = ey0 + eh * 0.14, ah = eh * 0.72
    sign.quad([ax - eh * 0.045, ay, ez + 0.002], [eh * 0.09, 0, 0], [0, ah * 0.62, 0], [0, 0, 1], grey(0.92), { rect: WHITE })
    arrowHead(sign, ax, ay + ah * 0.58, eh * 0.2, ah * 0.42, ez + 0.002, WHITE)
    const rx0 = ax + eh * 0.32, rw = eh * 1.55
    sign.quad([rx0, ey0 + 0.02, ez + 0.0015], [rw, 0, 0], [0, eh - 0.04, 0], [0, 0, 1], lin("#C8202A"), { rect: WHITE })
    texts.push({ text: "Exit", position: [rx0 + rw / 2, ey0 + eh / 2, ez + 0.003], fontSize: eh * 0.62, anchorX: "center", color: "#FFFFFF" })
    if (streetRight && street) texts.push({ text: street, position: [rx0 + rw + 0.08, ey0 + eh / 2, ez + 0.003], fontSize: eh * 0.36, anchorX: "left", color: "#FFFFFF" })
    if (streetBelow && street) {
      const fs = Math.min((ey0 - E.y0) * 0.55, (ew - 0.12) / (0.54 * street.length))
      texts.push({ text: street, position: [vx + (E.x0 + E.x1) / 2, (E.y0 + ey0) / 2, ez + 0.003], fontSize: fs, anchorX: "center", color: "#FFFFFF" })
    }
    // poster backing (under the DOM posters)
    const P = lay.poster
    sign.quad([vx + P.x0, P.y0, L.farZ + 0.02], [P.x1 - P.x0, 0, 0], [0, P.y1 - P.y0, 0], [0, 0, 1], grey(0.03), { rect: WHITE })
  }

  // ── Mosaic: the band along both walls, a name tablet every 15 m on the far wall (one over the posters) ─
  {
    const period = 0.34 * (MOSAIC_PERIOD_PX / 128)
    const y0 = 2.72, y1 = 3.06
    for (let x = -H; x < H - 1e-6; x += period) {
      const w = Math.min(period, H - x), r = { ...MOSAIC_UV.band, u1: MOSAIC_UV.band.u0 + (w / period) * PERIOD_U }
      mosaic.quad([x, y0, L.farZ + 0.012], [w, 0, 0], [0, y1 - y0, 0], [0, 0, 1], grey(0.92), { rect: r })
      mosaic.quad([x + w, y0, L.backZ - 0.012], [-w, 0, 0], [0, y1 - y0, 0], [0, 0, -1], grey(0.9), { rect: r })
    }
    const T = lay.tablet ?? { cx: 0, halfW: 1.25, y0: 2.56, y1: 3.24 }
    for (let k = -6; k <= 6; k++) {
      const x = vx + T.cx + k * 15
      if (Math.abs(x) > H - 2 || (!lay.tablet && k === 0)) continue
      mosaic.quad([x - T.halfW, T.y0, L.farZ + 0.018], [2 * T.halfW, 0, 0], [0, T.y1 - T.y0, 0], [0, 0, 1], grey(0.94), { rect: MOSAIC_UV.tablet })
      sign.box([x - T.halfW - 0.03, T.y0 - 0.03, L.farZ], [x + T.halfW + 0.03, T.y1 + 0.03, L.farZ + 0.016], lin("#8A7A62", 0.7), { skip: "nz", rect: WHITE })
    }
  }

  return { tile, concrete, ballast, steel, column, tube, sign, mosaic, texts, viewX: vx }
}

// One band period (32 cells × 8 px = 256 px of the 2048 px atlas).
const MOSAIC_PERIOD_PX = 256
const PERIOD_U = MOSAIC_PERIOD_PX / 2048

/** NYC Street Centerline label → MTA sign style: "LEXINGTON AVE" → "Lexington Av", "7 AVE" → "7 Av". */
export function signStreet(label: string | null | undefined): string | null {
  if (!label) return null
  const abbr: Record<string, string> = { AVE: "Av", ST: "St", PL: "Pl", BLVD: "Blvd", SQ: "Sq", DR: "Dr" }
  return label.split(/\s+/).map(w => abbr[w] ?? (w.length === 1 || /\d/.test(w) ? w : w[0] + w.slice(1).toLowerCase())).join(" ")
}

function tunnelFade(x: number): number {
  const out = Math.abs(x) - L.halfLen
  return out <= 0 ? 1 : Math.max(0, 1 - out / 22) ** 1.6
}

function arrowHead(g: Geo, x: number, y: number, halfW: number, h: number, z: number, rect: UVRect) {
  g.tri([x - halfW, y, z], [x + halfW, y, z], [x, y + h, z], [0, 0, 1], grey(0.9), rect)
}
