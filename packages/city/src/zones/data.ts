// Zone polygons (public/data/zones.json, Lane D) → what the zone layer draws and picks. No React.
//
// zones.json = ZoneRings[]: one entry per ZONES id, each ring an OUTER ring, written open, in the
// shared projection (docs/handoffs/zd-to-i.md). Rings follow the true coast (4 m), the piers included.
//
//   tint    every ring triangulated (earcut via ShapeUtils), one zone index per vertex
//   edges   the zone boundaries that are STREETS or the park (59th, 34th, Canal, Chambers, CPW, 5th Ave…):
//           ring segments lying on the coast are left out, because Boroughs already draws the coast
//           (dashed, 50 m simplified) and a second dashed coast 0–50 m off it reads as noise. A
//           segment is "coast" when both ends and its midpoint are within COAST_M of the Manhattan
//           rings in boroughs.json. Shared edges (59th between About and Life, 34th…) are drawn once.
import { ShapeUtils, Vector2 } from "three"
import type { BoroughData, SectionId, ZoneRings } from "../types"
import { ZONES } from "../constants"

/** Segments this close (m) to boroughs.json's 50 m-simplified coast count as coast. */
const COAST_M = 60
const MANHATTAN = "1"

const ZONE_INDEX = new Map<SectionId, number>(ZONES.map((z, i) => [z.id, i]))
/** A zone's index in ZONES (the order every per-zone array uses), or −1. */
export const zoneIndex = (id: SectionId) => ZONE_INDEX.get(id) ?? -1

export interface ZonePolygons {
  /** Per ZONES index: its rings (open), possibly none. */
  rings: [number, number][][][]
  /** Per ZONES index: bbox [minX, minZ, maxX, maxZ] (Infinity when empty). */
  bbox: Float64Array
}

const cache = new Map<string, Promise<ZonePolygons | null>>()

/** zones.json, fetched once per URL (shared by the tint, the labels and the window-boost assignment). */
export function loadZones(url: string): Promise<ZonePolygons | null> {
  let p = cache.get(url)
  if (!p) {
    p = fetch(url)
      .then(r => (r.ok ? (r.json() as Promise<ZoneRings[]>) : null))
      .then(data => (Array.isArray(data) ? toPolygons(data) : null))
      .catch(() => null)
    cache.set(url, p)
  }
  return p
}

/** boroughs.json next to zones.json: Manhattan's rings only (the coast filter), or null. */
const coastCache = new Map<string, Promise<[number, number][][] | null>>()
export function loadCoast(zonesUrl: string): Promise<[number, number][][] | null> {
  const url = zonesUrl.replace(/[^/]*$/, "boroughs.json")
  let p = coastCache.get(url)
  if (!p) {
    p = fetch(url)
      .then(r => (r.ok ? (r.json() as Promise<BoroughData>) : null))
      .then(d => d?.boroughs.find(b => b.id === MANHATTAN)?.rings ?? null)
      .catch(() => null)
    coastCache.set(url, p)
  }
  return p
}

function openRing(ring: [number, number][]): [number, number][] {
  if (ring.length > 2) {
    const a = ring[0], b = ring[ring.length - 1]
    if (a[0] === b[0] && a[1] === b[1]) return ring.slice(0, -1)
  }
  return ring
}

export function toPolygons(data: readonly ZoneRings[]): ZonePolygons {
  const rings: [number, number][][][] = ZONES.map(() => [])
  const bbox = new Float64Array(ZONES.length * 4)
  for (let i = 0; i < ZONES.length; i++) bbox.set([Infinity, Infinity, -Infinity, -Infinity], i * 4)
  for (const z of data) {
    const i = zoneIndex(z.id)
    if (i < 0) continue
    for (const raw of z.rings) {
      const ring = openRing(raw)
      if (ring.length < 3) continue
      rings[i].push(ring)
      for (const [x, y] of ring) {
        const o = i * 4
        if (x < bbox[o]) bbox[o] = x
        if (y < bbox[o + 1]) bbox[o + 1] = y
        if (x > bbox[o + 2]) bbox[o + 2] = x
        if (y > bbox[o + 3]) bbox[o + 3] = y
      }
    }
  }
  return { rings, bbox }
}

function inRing(ring: [number, number][], x: number, z: number): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

/** The ZONES index whose polygon holds the scene point (x, z), or −1 (Central Park, the buffer, scenery). */
export function zoneAt(p: ZonePolygons, x: number, z: number): number {
  for (let i = 0; i < p.rings.length; i++) {
    const o = i * 4
    if (x < p.bbox[o] || z < p.bbox[o + 1] || x > p.bbox[o + 2] || z > p.bbox[o + 3]) continue
    for (const ring of p.rings[i]) if (inRing(ring, x, z)) return i
  }
  return -1
}

/**
 * Window boost (P6): one zone per building by its FOOTPRINT CENTRE (zd-to-i: the 5 buildings an edge
 * cuts are small or low). `data` is CityData.data with `stride` floats per record, cx/cz first.
 * Returns ZONES index per building, 255 = no zone.
 */
export function assignBuildingZones(p: ZonePolygons, data: Float32Array, count: number, stride: number): Uint8Array {
  const out = new Uint8Array(count).fill(255)
  for (let i = 0; i < count; i++) {
    const k = zoneAt(p, data[i * stride], data[i * stride + 1])
    if (k >= 0) out[i] = k
  }
  return out
}

// ── Geometry ───────────────────────────────────────────────────────────────────────────────────

export interface TintTriangles { position: Float32Array; zone: Float32Array }

/** Every zone ring triangulated: xyz (y = 0) per vertex + its ZONES index. */
export function tintTriangles(p: ZonePolygons): TintTriangles {
  const pos: number[] = [], zone: number[] = []
  p.rings.forEach((rings, i) => {
    for (const ring of rings) {
      const contour = ring.map(([x, y]) => new Vector2(x, y))
      for (const tri of ShapeUtils.triangulateShape(contour, [])) {
        for (const k of tri) { pos.push(ring[k][0], 0, ring[k][1]); zone.push(i) }
      }
    }
  })
  return { position: new Float32Array(pos), zone: new Float32Array(zone) }
}

function distToPolyline2(rings: [number, number][][], x: number, z: number, max2: number): number {
  let best = max2
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j], [bx, bz] = ring[i]
      const dx = bx - ax, dz = bz - az
      const len2 = dx * dx + dz * dz
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2)) : 0
      const ex = ax + t * dx - x, ez = az + t * dz - z
      const d2 = ex * ex + ez * ez
      if (d2 < best) best = d2
    }
  }
  return best
}

export interface EdgeSegments { position: Float32Array; dist: Float32Array }

/** Street / park boundaries as line segments (y = 0), with metres along each ring for the dashes. */
export function edgeSegments(p: ZonePolygons, coast: [number, number][][] | null): EdgeSegments {
  const pos: number[] = [], dist: number[] = []
  const seen = new Set<string>()
  const key = (ax: number, az: number, bx: number, bz: number) => {
    const a = `${Math.round(ax)},${Math.round(az)}`, b = `${Math.round(bx)},${Math.round(bz)}`
    return a < b ? `${a}|${b}` : `${b}|${a}`
  }
  const c2 = COAST_M * COAST_M
  const onCoast = (x: number, z: number) => coast !== null && distToPolyline2(coast, x, z, c2 + 1) <= c2
  for (const rings of p.rings) {
    for (const ring of rings) {
      let d = 0
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length]
        const len = Math.hypot(bx - ax, bz - az)
        const k = key(ax, az, bx, bz)
        const coastal = onCoast(ax, az) && onCoast(bx, bz) && onCoast((ax + bx) / 2, (az + bz) / 2)
        if (!coastal && !seen.has(k) && len > 0) {
          seen.add(k)
          pos.push(ax, 0, az, bx, 0, bz)
          dist.push(d, d + len)
        }
        d += len
      }
    }
  }
  return { position: new Float32Array(pos), dist: new Float32Array(dist) }
}
