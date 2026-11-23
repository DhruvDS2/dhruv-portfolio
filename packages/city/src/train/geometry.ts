// Low-poly car geometry (REALISM RUN lane R4): one BufferGeometry per car family for the body (stainless
// shell with the door openings cut out, lit window band, side + front signs, cab glass, head/marker lights,
// and the lit interior seen through the open doors), and one door leaf. Per-vertex `aKind` (see KIND) picks
// the look in the material (material.ts); `aEnd` marks the two end faces so the shader can show the cab
// details only where the instance has a cab (instanced aCab). Car-local: x along the car (+x = its cab end),
// y above the rail top, z across (±widthM / 2).
import * as THREE from "three"
import { CAR_Y, DOOR, type CarSpec } from "./consist"

export const KIND = {
  steel: 0, glass: 1, wall: 2, ceiling: 3, floor: 4, seat: 5, dark: 6, cabGlass: 7, sign: 8,
  headlight: 9, marker: 10, innerGlass: 11, leaf: 12, leafGlass: 13, roof: 14,
  gasket: 15, flagRed: 16, flagWhite: 17, flagBlue: 18, pole: 19,
} as const
export const KINDS = 20

/** Window frame (the rubber gasket ring), m. */
const FRAME = 0.06
/**
 * The side destination sign (the R160's amber LED panel): the top of the window just past the door that stops
 * at the viewpoint, as in the platform reference. Car-local x of its centre, half-width, band (above the rail).
 */
export function sideSign(spec: CarSpec) {
  const hd = DOOR.widthM / 2
  return { x: spec.doors[spec.stopDoor]! + hd + 0.35 + FRAME + 0.5, half: 0.5, y0: 2.47, y1: 2.73 }
}
/** The cab's front sign panel: half-width across the car (m). */
export const FRONT_SIGN_HALF = 0.68

interface Builder { pos: number[]; nor: number[]; kind: number[]; end: number[] }
const builder = (): Builder => ({ pos: [], nor: [], kind: [], end: [] })

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3()
type P = [number, number, number]

/** A quad (two triangles) facing `n`; corners in cyclic order (either winding: fixed up to face n). */
function quad(B: Builder, p: readonly [P, P, P, P], n: P, kind: number, end = 0) {
  _a.set(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2])
  _b.set(p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2])
  _c.crossVectors(_a, _b)
  const q = _c.x * n[0] + _c.y * n[1] + _c.z * n[2] >= 0 ? p : ([p[0], p[3], p[2], p[1]] as const)
  for (const i of [0, 1, 2, 0, 2, 3]) {
    B.pos.push(q[i]![0], q[i]![1], q[i]![2])
    B.nor.push(n[0], n[1], n[2])
    B.kind.push(kind)
    B.end.push(end)
  }
}

/** A rectangle grid on a plane: axis "x" | "z" fixed at `at`, cells from breakpoints, classified by centre. */
function grid(B: Builder, plane: "z" | "x", at: number, n: P, us: number[], vs: number[], classify: (cu: number, cv: number) => number | null, end = 0) {
  const U = [...new Set(us.map(v => Math.round(v * 1000) / 1000))].sort((a, b) => a - b)
  const V = [...new Set(vs.map(v => Math.round(v * 1000) / 1000))].sort((a, b) => a - b)
  for (let i = 0; i < U.length - 1; i++) for (let j = 0; j < V.length - 1; j++) {
    const u0 = U[i]!, u1 = U[i + 1]!, v0 = V[j]!, v1 = V[j + 1]!
    const k = classify((u0 + u1) / 2, (v0 + v1) / 2)
    if (k === null) continue
    const pt = (u: number, v: number): P => (plane === "z" ? [u, v, at] : [at, v, u])
    quad(B, [pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1)], n, k, end)
  }
}

function finish(B: Builder): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(B.pos, 3))
  g.setAttribute("normal", new THREE.Float32BufferAttribute(B.nor, 3))
  g.setAttribute("aKind", new THREE.Float32BufferAttribute(B.kind, 1))
  g.setAttribute("aEnd", new THREE.Float32BufferAttribute(B.end, 1))
  g.computeBoundingSphere()
  g.computeBoundingBox()
  return g
}

/** Window spans along the car: between the doors and the ends, inset; doors with a mullion when long. */
function windowSpans(spec: CarSpec): [number, number][] {
  const hl = spec.lengthM / 2, hd = DOOR.widthM / 2
  const solids: [number, number][] = [[-hl, -hl + 0.7], ...spec.doors.map(d => [d - hd - 0.35, d + hd + 0.35] as [number, number]), [hl - 0.7, hl]]
  solids.sort((a, b) => a[0] - b[0])
  const spans: [number, number][] = []
  for (let i = 0; i < solids.length - 1; i++) {
    const a = solids[i]![1], b = solids[i + 1]![0]
    if (b - a < 0.4) continue
    if (b - a > 2.6) { const m = (a + b) / 2; spans.push([a, m - 0.06], [m + 0.06, b]) }
    else spans.push([a, b])
  }
  return spans
}

export function buildCarBody(spec: CarSpec): THREE.BufferGeometry {
  const B = builder()
  const hl = spec.lengthM / 2, hw = spec.widthM / 2, hd = DOOR.widthM / 2
  const Y = CAR_Y
  const wins = windowSpans(spec)
  const sign = sideSign(spec)
  const inDoor = (x: number) => spec.doors.some(d => Math.abs(x - d) < hd)
  const inWin = (x: number) => wins.some(([a, b]) => x > a && x < b)

  // ── Sides (outer skin, door holes cut out) ──
  // The flag decal near the car's −x end (as on the reference car): 13 stripes, the canton over the top 7.
  const flag = { x0: -hl + 0.28, x1: -hl + 0.58, y0: 2.45, y1: 2.61 }
  const stripe = (flag.y1 - flag.y0) / 13
  const flagYs = Array.from({ length: 14 }, (_, i) => flag.y0 + i * stripe)
  const cantonX = flag.x0 + (flag.x1 - flag.x0) * 0.4
  const inFrame = (cx: number, cy: number) => wins.some(([a, b]) => cx > a && cx < b && (cx < a + FRAME || cx > b - FRAME)) ||
    (inWin(cx) && (cy < Y.windowLow + FRAME || cy > Y.windowHigh - FRAME))
  const us = [-hl, hl, sign.x - sign.half, sign.x + sign.half, flag.x0, flag.x1, cantonX, ...spec.doors.flatMap(d => [d - hd, d + hd]),
    ...wins.flatMap(([a, b]) => [a, b, a + FRAME, b - FRAME])]
  const vs = [Y.skirt, Y.floor, Y.windowLow, Y.windowLow + FRAME, Y.windowHigh - FRAME, Y.windowHigh, sign.y0, sign.y1, Y.doorTop, Y.eave, ...flagYs]
  for (const sz of [1, -1]) {
    grid(B, "z", sz * hw, [0, 0, sz], us, vs, (cx, cy) => {
      if (cy < Y.floor) return KIND.dark
      if (inDoor(cx) && cy < Y.doorTop) return null
      // Flag: the canton towards the car's −x end, on both sides.
      if (cx > flag.x0 && cx < flag.x1 && cy > flag.y0 && cy < flag.y1) {
        const row = Math.floor((flag.y1 - cy) / stripe)
        if (row < 7 && cx < cantonX) return KIND.flagBlue
        return row % 2 === 0 ? KIND.flagRed : KIND.flagWhite
      }
      if (cy > sign.y0 && cy < sign.y1 && Math.abs(cx - sign.x) < sign.half) return KIND.sign
      // Windows are open to the lit interior behind them (no glass pane: one draw call, and the seats, poles
      // and far windows show through, as in the reference); only the rubber gasket ring is drawn.
      if (cy > Y.windowLow && cy < Y.windowHigh && inWin(cx)) return inFrame(cx, cy) ? KIND.gasket : null
      return KIND.steel
    })
    // Door jambs: the skin's thickness around each opening (dark), seen when the doors are open.
    const t = 0.08
    for (const d of spec.doors) {
      const zo = sz * hw, zi = sz * (hw - t)
      for (const e of [-1, 1]) {
        const x = d + e * hd
        quad(B, [[x, Y.floor, zo], [x, Y.floor, zi], [x, Y.doorTop, zi], [x, Y.doorTop, zo]], [-e, 0, 0], KIND.dark)
      }
      quad(B, [[d - hd, Y.doorTop, zo], [d + hd, Y.doorTop, zo], [d + hd, Y.doorTop, zi], [d - hd, Y.doorTop, zi]], [0, -1, 0], KIND.dark)
      quad(B, [[d - hd, Y.floor, zo], [d + hd, Y.floor, zo], [d + hd, Y.floor, zi], [d - hd, Y.floor, zi]], [0, 1, 0], KIND.floor)
    }
  }

  // ── Ends (cab details: the shader keeps them only where the instance has a cab) ──
  const ez = [-hw, -hw + 0.22, -1.2, -1.05, -0.95, -0.75, -FRONT_SIGN_HALF, FRONT_SIGN_HALF, 0.75, 0.95, 1.05, 1.2, hw - 0.22, hw]
  const ey = [Y.skirt, Y.floor, 1.35, 1.5, Y.windowLow, Y.windowHigh, Y.signLow, Y.signHigh, Y.eave]
  for (const sx of [1, -1]) {
    grid(B, "x", sx * hl, [sx, 0, 0], ez, ey, (cz, cy) => {
      const az = Math.abs(cz)
      if (cy < Y.floor) return KIND.dark
      if (cy > Y.windowLow && cy < Y.windowHigh && az < hw - 0.22) return KIND.cabGlass
      if (cy > Y.signLow && cy < Y.signHigh && az < FRONT_SIGN_HALF) return KIND.sign
      if (cy > 1.35 && cy < 1.5 && az > 0.75 && az < 0.95) return KIND.headlight
      if (cy > Y.signLow && cy < Y.signHigh && az > 1.05 && az < 1.2) return KIND.marker
      return KIND.steel
    }, sx)
    // The roof's end: a trapezoid from the eave to the roof.
    const x = sx * hl, ri = hw - 0.35
    quad(B, [[x, Y.eave, -hw], [x, Y.eave, hw], [x, Y.roof, ri], [x, Y.roof, -ri]], [sx, 0, 0], KIND.steel, sx)
  }

  // ── Roof: two slopes and the flat top ──
  const ri = hw - 0.35
  for (const sz of [1, -1]) {
    const n = new THREE.Vector3(0, 0.35, sz * 0.32).normalize()
    quad(B, [[-hl, Y.eave, sz * hw], [hl, Y.eave, sz * hw], [hl, Y.roof, sz * ri], [-hl, Y.roof, sz * ri]], [n.x, n.y, n.z], KIND.roof)
  }
  quad(B, [[-hl, Y.roof, -ri], [hl, Y.roof, -ri], [hl, Y.roof, ri], [-hl, Y.roof, ri]], [0, 1, 0], KIND.roof)

  // ── Interior (faces point inwards, so the outside culls them): floor, lit ceiling, walls, benches ──
  const iw = hw - 0.06, il = hl - 0.1
  quad(B, [[-il, Y.floor, -iw], [il, Y.floor, -iw], [il, Y.floor, iw], [-il, Y.floor, iw]], [0, 1, 0], KIND.floor)
  quad(B, [[-il, Y.ceiling, -iw], [il, Y.ceiling, -iw], [il, Y.ceiling, iw], [-il, Y.ceiling, iw]], [0, -1, 0], KIND.ceiling)
  const ivs = [Y.floor, Y.floor + 0.45, Y.windowLow, Y.windowHigh, Y.doorTop, Y.ceiling]
  const ius = [-il, il, ...spec.doors.flatMap(d => [d - hd, d + hd, d - hd + 0.06, d + hd - 0.06]), ...wins.flat()]
  for (const sz of [1, -1]) {
    grid(B, "z", sz * iw, [0, 0, -sz], ius, ivs, (cx, cy) => {
      if (inDoor(cx) && cy < Y.doorTop) {
        // The closed doors seen from inside: steel leaves with their windows.
        return cy > Y.windowLow - 0.1 && cy < Y.windowHigh - 0.1 && Math.abs(cx - (spec.doors.find(d => Math.abs(cx - d) < hd) ?? 0)) > 0.1 ? KIND.innerGlass : KIND.leaf
      }
      if (cy > Y.windowLow && cy < Y.windowHigh && inWin(cx)) return KIND.innerGlass
      return KIND.wall
    })
    // Longitudinal benches between the doors (the R142 / R160 layout).
    const segs: [number, number][] = []
    const stops = [-il, ...spec.doors.flatMap(d => [d - hd - 0.12, d + hd + 0.12]), il].sort((a, b) => a - b)
    for (let i = 0; i < stops.length - 1; i += 2) if (stops[i + 1]! - stops[i]! > 0.6) segs.push([stops[i]!, stops[i + 1]!])
    const zf = sz * (iw - 0.45), zb = sz * iw, yt = Y.floor + 0.45
    for (const [a, b] of segs) {
      quad(B, [[a, yt, zf], [b, yt, zf], [b, yt, zb], [a, yt, zb]], [0, 1, 0], KIND.seat)
      quad(B, [[a, Y.floor, zf], [b, Y.floor, zf], [b, yt, zf], [a, yt, zf]], [0, 0, -sz], KIND.seat)
    }
  }
  // Grab poles: one in front of every door, floor to ceiling (stainless, 4 cm).
  const pr = 0.02
  for (const d of spec.doors) for (const sz of [1, -1]) {
    const z = sz * (iw - 0.62)
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const x0 = d + nx * pr, z0 = z + nz * pr
      const a: P = [x0 - nz * pr, Y.floor, z0 + nx * pr], b: P = [x0 + nz * pr, Y.floor, z0 - nx * pr]
      quad(B, [a, b, [b[0], Y.ceiling, b[2]], [a[0], Y.ceiling, a[2]]], [nx, 0, nz], KIND.pole)
    }
  }
  for (const sx of [1, -1]) {
    grid(B, "x", sx * il, [-sx, 0, 0], [-iw, iw, -0.45, 0.45], [Y.floor, Y.doorTop, Y.ceiling], (cz, cy) =>
      (Math.abs(cz) < 0.45 && cy < Y.doorTop ? KIND.dark : KIND.wall))
  }
  return finish(B)
}

/** One door leaf (leaf-local: centred on x, bottom at y 0, outer face +z). */
export function buildDoorLeaf(): THREE.BufferGeometry {
  const B = builder()
  const hw = DOOR.widthM / 4, h = CAR_Y.doorTop - CAR_Y.floor, t = 0.02
  // Symmetric, so either leaf of a pair uses it as is: dark rubber on both upright edges (the leading one
  // meets the partner leaf; the trailing one sits in the pocket), and the window with its gasket.
  const w0 = CAR_Y.windowLow - CAR_Y.floor - 0.1, w1 = CAR_Y.windowHigh - CAR_Y.floor - 0.1
  const xs = [-hw, -hw + 0.035, -hw + 0.08, -hw + 0.12, hw - 0.12, hw - 0.08, hw - 0.035, hw]
  const ys = [0, w0, w0 + 0.04, w1 - 0.04, w1, h]
  for (const sz of [1, -1]) {
    grid(B, "z", sz * t, [0, 0, sz], xs, ys, (cx, cy) => {
      if (Math.abs(cx) > hw - 0.035) return KIND.dark
      if (cx > -hw + 0.08 && cx < hw - 0.08 && cy > w0 && cy < w1) {
        return cx < -hw + 0.12 || cx > hw - 0.12 || cy < w0 + 0.04 || cy > w1 - 0.04 ? KIND.gasket : null
      }
      return KIND.leaf
    })
  }
  return finish(B)
}
