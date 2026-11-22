// @dhruv/globe geometry shared by the build script (scripts/data/globe.mjs, plain Node) and the
// browser (via geo.d.mts types). Plain ESM with no imports, so both can load it unchanged: the
// land bits in globe.bin index THIS lattice, so the script and the runtime must agree to the bit.
//
// Axes follow sphere.ts (three.js, y-up):
//   north pole = +y,  (lat 0, lon 0) = +z,  (lat 0, lon 90E) = +x
//
// Fibonacci lattice ("fibonacci-v1"): point i of n (0 ≤ i < n) sits at
//   y = 1 − (2i + 1) / n,  r = √(1 − y²),  θ = i · GOLDEN_ANGLE,  x = r · sin θ,  z = r · cos θ
// Equal-area and near-uniform; every point is fully determined by (i, n), so globe.bin only
// stores which lattice indices are land (one bit each).

const D2R = Math.PI / 180
const R2D = 180 / Math.PI

/** π(3 − √5): the golden angle in radians. */
export const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** Lattice id written into globe.bin; bump it if the formula above ever changes. */
export const LATTICE_ID = "fibonacci-v1"

/** Writes lattice point i of n (unit vector) into out[o..o+2]. */
export function fibonacciUnit(i, n, out, o = 0) {
  const y = 1 - (2 * i + 1) / n
  const r = Math.sqrt(Math.max(0, 1 - y * y))
  const t = i * GOLDEN_ANGLE
  out[o] = r * Math.sin(t)
  out[o + 1] = y
  out[o + 2] = r * Math.cos(t)
}

/** (lat, lon) in degrees → unit vector, written into out[o..o+2]. */
export function writeLatLon(lat, lon, out, o = 0) {
  const p = lat * D2R
  const l = lon * D2R
  const c = Math.cos(p)
  out[o] = c * Math.sin(l)
  out[o + 1] = Math.sin(p)
  out[o + 2] = c * Math.cos(l)
}

/** Unit vector → [lat, lon] in degrees (lon in −180..180). */
export function unitToLatLon(x, y, z) {
  return [Math.asin(Math.max(-1, Math.min(1, y))) * R2D, Math.atan2(x, z) * R2D]
}

/**
 * Decodes a land bitmask over the n-point lattice into xyz positions (radius 1).
 * Bit i lives in byte i >> 3, bit i & 7 (LSB first). `count` is the number of set bits.
 */
export function decodeLattice(bits, n, count) {
  const out = new Float32Array(count * 3)
  let o = 0
  for (let i = 0; i < n && o < out.length; i++) {
    if ((bits[i >> 3] >> (i & 7)) & 1) {
      fibonacciUnit(i, n, out, o)
      o += 3
    }
  }
  return out
}

// Journey arcs. Each leg is the great circle between two stops, lifted off the surface by
//   h(t) = peak · sin(πt),   peak = ARC.liftPerRadian · θ   (θ = the leg's angle, radians)
// so a leg's height is proportional to its length (0.08: the longest leg, Bangalore → San Jose,
// 126.5°, peaks at 0.18 R, inside a 0.42-of-the-frame globe). Sampled every ARC.degPerSegment°.
export const ARC = {
  liftPerRadian: 0.08,
  degPerSegment: 1.5,
  minSegments: 12,
  maxSegments: 128,
}

/** Angle between two unit vectors, radians. */
export function angleBetween(a, b) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  return Math.acos(Math.max(-1, Math.min(1, d)))
}

/**
 * One leg from (latA, lonA) to (latB, lonB): xyz samples (radius 1 + lift), its angle θ and
 * its peak lift. The first and last samples sit exactly on the surface at the two stops.
 */
export function buildLeg(latA, lonA, latB, lonB, arc = ARC) {
  const a = [0, 0, 0]
  const b = [0, 0, 0]
  writeLatLon(latA, lonA, a)
  writeLatLon(latB, lonB, b)
  const theta = angleBetween(a, b)
  const peak = arc.liftPerRadian * theta
  const segs = Math.max(arc.minSegments, Math.min(arc.maxSegments, Math.ceil((theta * R2D) / arc.degPerSegment)))
  const points = new Float32Array((segs + 1) * 3)
  const s = Math.sin(theta)
  for (let k = 0; k <= segs; k++) {
    const t = k / segs
    let wa = 1 - t
    let wb = t
    if (s > 1e-9) {
      wa = Math.sin((1 - t) * theta) / s
      wb = Math.sin(t * theta) / s
    }
    let x = wa * a[0] + wb * b[0]
    let y = wa * a[1] + wb * b[1]
    let z = wa * a[2] + wb * b[2]
    const len = Math.hypot(x, y, z) || 1
    const r = (1 + peak * Math.sin(Math.PI * t)) / len
    x *= r; y *= r; z *= r
    points[k * 3] = x
    points[k * 3 + 1] = y
    points[k * 3 + 2] = z
  }
  return { points, theta, lift: peak }
}
