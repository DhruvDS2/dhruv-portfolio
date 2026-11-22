// Types for geo.mjs (plain ESM so scripts/data/globe.mjs can import it without a TS loader).

type Vec = Float32Array | number[]

export declare const GOLDEN_ANGLE: number
export declare const LATTICE_ID: "fibonacci-v1"

export declare function fibonacciUnit(i: number, n: number, out: Vec, o?: number): void
export declare function writeLatLon(lat: number, lon: number, out: Vec, o?: number): void
export declare function unitToLatLon(x: number, y: number, z: number): [number, number]
export declare function decodeLattice(bits: Uint8Array, n: number, count: number): Float32Array

export interface ArcSpec {
  liftPerRadian: number
  degPerSegment: number
  minSegments: number
  maxSegments: number
}
export declare const ARC: Readonly<ArcSpec>

export interface Leg {
  /** xyz samples, globe-local, radius 1 = surface */
  points: Float32Array
  /** the leg's angle, radians */
  theta: number
  /** peak lift above the surface (radius units) */
  lift: number
}

export declare function angleBetween(a: ArrayLike<number>, b: ArrayLike<number>): number
export declare function buildLeg(latA: number, lonA: number, latB: number, lonB: number, arc?: ArcSpec): Leg
