// Low-poly mesh builder for the iconic landmark models (Lane B, B5). Plain arrays, no three.js:
// the builders in models.ts describe each tower as a stack of convex pieces (prisms, lofts,
// an antiprism, pyramids) in a "canonical" plan frame, and placeModel() in sites.ts moves the
// finished arrays onto the building's footprint.
//
// Canonical plan frame (metres, 1 scene unit = 1 m): origin at the footprint centre, +x east
// along the cross streets, +z south (downtown) along the avenues, y up. Heights are REAL metres;
// the shader multiplies y by verticalScale, exactly like the instanced boxes.
//
// Every triangle is flat-shaded (its own vertices and face normal) and wound counter-clockwise
// seen from outside, so FrontSide culling works. Winding is fixed per triangle from an outward
// hint, so the builders never have to think about vertex order.

export type P2 = readonly [number, number] // plan point (x, z)
export type V3 = [number, number, number]

/** Shading parts (aStyle.y in the shader). */
export const PART = {
  body: 0,  // three-tone faces + window lights
  crown: 1, // slightly lighter tone, sparse lit pixels (Chrysler's terraced crown)
  fins: 2,  // vertical fin texture (270 Park)
  grid: 3,  // regular window-grid texture (432 Park)
  mast: 4,  // masts, spires, antennas: no windows
} as const
export type Part = (typeof PART)[keyof typeof PART]

/**
 * Crown light slots (C3) ride in the same per-vertex style value as the part:
 * aStyle.y = part + PART_STRIDE × slot, where slot 0 = unlit and slot k = the model's
 * ModelSpec.lights[k − 1]. The worker-shipped arrays keep their shape (loaders.ts unchanged).
 */
export const PART_STRIDE = 8

/** Window face for windowLight(): a point on the face's centre line (plan x, z) and its half width (0 = unbounded). */
type Face = readonly [number, number, number]
const NO_FACE: Face = [0, 0, 0]

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

export function centroid(poly: readonly P2[]): P2 {
  let x = 0, z = 0
  for (const p of poly) { x += p[0]; z += p[1] }
  return [x / poly.length, z / poly.length]
}

/** Axis-aligned rectangle (x extent w, z extent d) centred on (cx, cz). */
export function rect(w: number, d: number, cx = 0, cz = 0): P2[] {
  return [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx + w / 2, cz + d / 2], [cx - w / 2, cz + d / 2]]
}

/** Regular n-gon (circumradius r) centred on (cx, cz); the first vertex at angle a0. */
export function ngon(n: number, r: number, cx = 0, cz = 0, a0 = 0): P2[] {
  return Array.from({ length: n }, (_, i) => {
    const a = a0 + (i * 2 * Math.PI) / n
    return [cx + r * Math.cos(a), cz + r * Math.sin(a)] as P2
  })
}

/** Scale a polygon about its centroid. */
export function inset(poly: readonly P2[], sx: number, sz = sx): P2[] {
  const [cx, cz] = centroid(poly)
  return poly.map(([x, z]) => [cx + (x - cx) * sx, cz + (z - cz) * sz] as P2)
}

export class ModelMesh {
  readonly pos: number[] = []   // 3 per vertex
  readonly nrm: number[] = []   // 3 per vertex (flat face normal, unscaled metres)
  readonly face: number[] = []  // 3 per vertex: window face (x, z, halfW)
  readonly part: number[] = []  // 1 per vertex
  readonly light: number[] = [] // 1 per vertex: crown light slot (0 = unlit)
  /** Slot stamped on every triangle added right now (see lit()). */
  private slot = 0
  /** Ground-level plan outlines (canonical frame); buildings whose centre falls inside are hidden. */
  readonly footprint: P2[][] = []

  get triangles() { return this.pos.length / 9 }

  /** Builds `fn`'s pieces with crown light `slot` (1-based into ModelSpec.lights). */
  lit(slot: number, fn: () => void) {
    const prev = this.slot
    this.slot = slot
    try { fn() } finally { this.slot = prev }
  }

  /** One triangle, wound so its normal points along `out`. Degenerate triangles are dropped. */
  tri(a: V3, b: V3, c: V3, out: V3, part: Part, face: Face = NO_FACE) {
    let n = cross(sub(b, a), sub(c, a))
    if (dot(n, out) < 0) { const t = b; b = c; c = t; n = [-n[0], -n[1], -n[2]] }
    const l = Math.hypot(n[0], n[1], n[2])
    if (l < 1e-9) return
    n = [n[0] / l, n[1] / l, n[2] / l]
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2])
      this.nrm.push(n[0], n[1], n[2])
      this.face.push(face[0], face[1], face[2])
      this.part.push(part)
      this.light.push(this.slot)
    }
  }

  /** Flat cap over a convex polygon at height y, facing up (or down with dir = -1). */
  cap(poly: readonly P2[], y: number, part: Part, dir: 1 | -1 = 1) {
    const p0: V3 = [poly[0][0], y, poly[0][1]]
    for (let i = 1; i + 1 < poly.length; i++) {
      this.tri(p0, [poly[i][0], y, poly[i][1]], [poly[i + 1][0], y, poly[i + 1][1]], [0, dir, 0], part)
    }
  }

  /**
   * Walls from polygon A at y0 to polygon B at y1 (same vertex count, convex, matching
   * vertices), then B's cap. B may be smaller (taper), larger (flare) or a single repeated
   * point (pyramid). Each wall's window face is its bottom edge.
   */
  loft(A: readonly P2[], y0: number, B: readonly P2[], y1: number, part: Part, opts: { cap?: boolean; unbounded?: boolean } = {}) {
    const n = A.length
    const ca = centroid(A), cb = centroid(B)
    const ax = (ca[0] + cb[0]) / 2, az = (ca[1] + cb[1]) / 2
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const a0: V3 = [A[i][0], y0, A[i][1]], a1: V3 = [A[j][0], y0, A[j][1]]
      const b0: V3 = [B[i][0], y1, B[i][1]], b1: V3 = [B[j][0], y1, B[j][1]]
      const mx = (A[i][0] + A[j][0] + B[i][0] + B[j][0]) / 4, mz = (A[i][1] + A[j][1] + B[i][1] + B[j][1]) / 4
      const out: V3 = [mx - ax, 0, mz - az]
      const halfW = opts.unbounded ? 0 : Math.hypot(A[j][0] - A[i][0], A[j][1] - A[i][1]) / 2
      const face: Face = [(A[i][0] + A[j][0]) / 2, (A[i][1] + A[j][1]) / 2, halfW]
      this.tri(a0, a1, b1, out, part, face)
      this.tri(a0, b1, b0, out, part, face)
    }
    if (opts.cap !== false) this.cap(B, y1, part)
  }

  /** Vertical walls + top cap. */
  prism(P: readonly P2[], y0: number, y1: number, part: Part, opts: { cap?: boolean } = {}) {
    this.loft(P, y0, P, y1, part, opts)
  }

  /** Vertical walls from y0 up to a per-vertex top height (a planar sloped roof), plus that roof. */
  slant(P: readonly P2[], y0: number, tops: readonly number[], part: Part) {
    const n = P.length
    const [ax, az] = centroid(P)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const out: V3 = [(P[i][0] + P[j][0]) / 2 - ax, 0, (P[i][1] + P[j][1]) / 2 - az]
      const face: Face = [(P[i][0] + P[j][0]) / 2, (P[i][1] + P[j][1]) / 2, Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]) / 2]
      const a0: V3 = [P[i][0], y0, P[i][1]], a1: V3 = [P[j][0], y0, P[j][1]]
      const b0: V3 = [P[i][0], tops[i], P[i][1]], b1: V3 = [P[j][0], tops[j], P[j][1]]
      this.tri(a0, a1, b1, out, part, face)
      this.tri(a0, b1, b0, out, part, face)
    }
    const p0: V3 = [P[0][0], tops[0], P[0][1]]
    for (let i = 1; i + 1 < n; i++) {
      this.tri(p0, [P[i][0], tops[i], P[i][1]], [P[i + 1][0], tops[i + 1], P[i + 1][1]], [0, 1, 0], part)
    }
  }

  /** Pyramid from polygon P at y0 to an apex above its centroid. */
  pyramid(P: readonly P2[], y0: number, apexY: number, part: Part) {
    const c = centroid(P)
    this.loft(P, y0, P.map(() => c), apexY, part, { cap: false, unbounded: true })
  }

  /**
   * Square antiprism: bottom corners B[k], top corners T[k] where T[k] sits angularly between
   * B[k] and B[k+1]. Eight triangles: four standing on the bottom edges, four hanging from the
   * top edges (One World Trade Center's chamfered taper). Then T's cap.
   * Window faces are unbounded; their half width is stored NEGATIVE (−edge / 2), so the
   * windows ignore it (max(halfW, 0) = 0) and the crown edge light (C3) can read |halfW|.
   * `slots`: crown light slots for the standing and the hanging triangles (the cap keeps the
   * current slot).
   */
  antiprism(B: readonly P2[], y0: number, T: readonly P2[], y1: number, part: Part, slots?: readonly [number, number]) {
    const n = B.length
    const c = centroid(B)
    const outer = this.slot
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n, km = (k + n - 1) % n
      const b0: V3 = [B[k][0], y0, B[k][1]], b1: V3 = [B[k1][0], y0, B[k1][1]]
      const t: V3 = [T[k][0], y1, T[k][1]], tm: V3 = [T[km][0], y1, T[km][1]]
      // standing triangle on edge B[k]–B[k+1]
      let mx = (B[k][0] + B[k1][0] + T[k][0]) / 3 - c[0], mz = (B[k][1] + B[k1][1] + T[k][1]) / 3 - c[1]
      const hwB = Math.hypot(B[k1][0] - B[k][0], B[k1][1] - B[k][1]) / 2
      if (slots) this.slot = slots[0]
      this.tri(b0, b1, t, [mx, 0, mz], part, [(B[k][0] + B[k1][0]) / 2, (B[k][1] + B[k1][1]) / 2, -hwB])
      // hanging triangle on edge T[k-1]–T[k], apex B[k]
      mx = (T[km][0] + T[k][0] + B[k][0]) / 3 - c[0]; mz = (T[km][1] + T[k][1] + B[k][1]) / 3 - c[1]
      const hwT = Math.hypot(T[k][0] - T[km][0], T[k][1] - T[km][1]) / 2
      if (slots) this.slot = slots[1]
      this.tri(tm, t, b0, [mx, 0, mz], part, [(T[km][0] + T[k][0]) / 2, (T[km][1] + T[k][1]) / 2, -hwT])
    }
    this.slot = outer
    this.cap(T, y1, part)
  }
}
