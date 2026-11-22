// globe.bin reader. The writer and the full format are in scripts/data/globe.mjs (header) and
// packages/globe/README.md. Little-endian; sections are 4-byte aligned; unknown tags are skipped.
import { decodeLattice, type Leg } from "./geo.mjs"

export const GLOBE_BIN_MAGIC = "DPGB"
export const GLOBE_BIN_VERSION = 1

/** Land as a bitmask over an n-point Fibonacci lattice (geo.mjs). */
export interface LandLattice {
  n: number
  count: number
  bits: Uint8Array
}

export interface GlobeBinStop { slug: string; lat: number; lon: number }

export interface GlobeBin {
  version: number
  land: LandLattice
  landMobile: LandLattice | null
  stops: GlobeBinStop[]
  legs: Leg[]
}

const tagAt = (dv: DataView, o: number) =>
  String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3))

function readLand(buf: ArrayBuffer, dv: DataView, p: number): LandLattice {
  const n = dv.getUint32(p, true)
  const count = dv.getUint32(p + 4, true)
  return { n, count, bits: new Uint8Array(buf, p + 8, Math.ceil(n / 8)) }
}

function readStops(buf: ArrayBuffer, dv: DataView, p: number): GlobeBinStop[] {
  const count = dv.getUint32(p, true)
  const lat = new Float32Array(buf, p + 4, count)
  const lon = new Float32Array(buf, p + 4 + count * 4, count)
  const so = p + 4 + count * 8
  const len = dv.getUint32(so, true)
  const slugs = new TextDecoder().decode(new Uint8Array(buf, so + 4, len)).split("\n")
  return slugs.map((slug, i) => ({ slug, lat: lat[i] ?? 0, lon: lon[i] ?? 0 }))
}

function readArcs(buf: ArrayBuffer, dv: DataView, p: number): Leg[] {
  const L = dv.getUint32(p, true)
  const counts = new Uint32Array(buf, p + 4, L)
  const theta = new Float32Array(buf, p + 4 + L * 4, L)
  const lift = new Float32Array(buf, p + 4 + L * 8, L)
  let o = p + 4 + L * 12
  const legs: Leg[] = []
  for (let i = 0; i < L; i++) {
    const c = counts[i] ?? 0
    legs.push({ points: new Float32Array(buf, o, c * 3), theta: theta[i] ?? 0, lift: lift[i] ?? 0 })
    o += c * 12
  }
  return legs
}

/** Parses globe.bin. Throws on a wrong magic, version or a missing LAND section. */
export function parseGlobeBin(buf: ArrayBuffer): GlobeBin {
  const dv = new DataView(buf)
  if (buf.byteLength < 16 || tagAt(dv, 0) !== GLOBE_BIN_MAGIC) throw new Error("globe.bin: bad magic")
  const version = dv.getUint16(4, true)
  if (version !== GLOBE_BIN_VERSION) throw new Error(`globe.bin: unsupported version ${version}`)
  let land: LandLattice | null = null
  let landMobile: LandLattice | null = null
  let stops: GlobeBinStop[] = []
  let legs: Leg[] = []
  let o = 16
  while (o + 8 <= buf.byteLength) {
    const tag = tagAt(dv, o)
    const len = dv.getUint32(o + 4, true)
    const p = o + 8
    if (p + len > buf.byteLength) throw new Error(`globe.bin: section ${tag} overruns the file`)
    if (tag === "LAND") land = readLand(buf, dv, p)
    else if (tag === "LMOB") landMobile = readLand(buf, dv, p)
    else if (tag === "STOP") stops = readStops(buf, dv, p)
    else if (tag === "ARCS") legs = readArcs(buf, dv, p)
    o = p + ((len + 3) & ~3)
  }
  if (!land) throw new Error("globe.bin: no LAND section")
  return { version, land, landMobile, stops, legs }
}

/** Fetches and parses globe.bin. Returns null on any failure (the page stays usable). */
export async function loadGlobeBin(url: string): Promise<GlobeBin | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return parseGlobeBin(await res.arrayBuffer())
  } catch {
    return null
  }
}

/** xyz positions (radius 1) of a lattice's land points. */
export function latticePositions(l: LandLattice): Float32Array {
  return decodeLattice(l.bits, l.n, l.count)
}
