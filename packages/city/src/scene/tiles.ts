// Building tiles (city final run, decision 5; lane C2): city.bin's records grouped into square tiles on
// Manhattan's street grid, so a zoomed-in view draws (and three frustum-culls) one InstancedMesh per
// tile instead of the whole city. Pure data, no three.js (the loader worker runs it; Buildings.tsx
// runs it on the main thread only if the worker didn't).
//
//   data    the records re-ordered tile by tile (stride 8: cx, cz, w, d, angle, h, delay, borough;
//           a legacy 7-field file is padded with borough 1). Inside a tile the city.bin order is kept.
//   order   order[i] = the city.bin index of tile record i (aHidden / any per-record array follows it)
//   tiles   TILE_FIELDS floats per tile: start, count (records), cx, cz (ground centre, scene units),
//           radius (ground: every footprint corner is within it), maxHM (tallest roof, metres)
// city.bin itself (CityData.data) is untouched: landmarks, labels and zones keep their indices.
import type { CityData } from "../loaders"

/** Tile edge, metres along and across the street grid. ~33 tiles cover Battery → 110th St. */
export const TILE_M = 1200
export const TILE_FIELDS = 6

export interface CityTiles {
  data: Float32Array
  order: Uint32Array
  tiles: Float32Array
  count: number
}

export function buildTiles(city: CityData): CityTiles {
  const { count } = city
  const stride = count > 0 ? city.data.length / count : 8
  const src = city.data
  // The grid's own axes (CTY3 META; 0 for older files): tiles line up with the avenues and streets.
  const a = city.meta?.gridAngleManhattan ?? 0
  const c = Math.cos(a), s = Math.sin(a)
  const u = new Float32Array(count), v = new Float32Array(count)
  let minU = Infinity, minV = Infinity, maxU = -Infinity
  for (let i = 0; i < count; i++) {
    const x = src[i * stride], z = src[i * stride + 1]
    u[i] = x * c - z * s; v[i] = x * s + z * c
    if (u[i] < minU) minU = u[i]
    if (u[i] > maxU) maxU = u[i]
    if (v[i] < minV) minV = v[i]
  }
  const nu = Math.max(1, Math.floor((maxU - minU) / TILE_M) + 1)
  const cell = new Uint32Array(count)
  let maxCell = 0
  for (let i = 0; i < count; i++) {
    cell[i] = Math.floor((v[i] - minV) / TILE_M) * nu + Math.floor((u[i] - minU) / TILE_M)
    if (cell[i] > maxCell) maxCell = cell[i]
  }
  // Counting sort by cell (stable: city.bin order inside a tile).
  const n = new Uint32Array(maxCell + 2)
  for (let i = 0; i < count; i++) n[cell[i] + 1]++
  for (let k = 1; k < n.length; k++) n[k] += n[k - 1]
  const order = new Uint32Array(count)
  const at = n.slice(0, maxCell + 1)
  for (let i = 0; i < count; i++) order[at[cell[i]]++] = i

  const data = new Float32Array(count * 8)
  for (let j = 0; j < count; j++) {
    const i = order[j]
    for (let f = 0; f < 7; f++) data[j * 8 + f] = src[i * stride + f]
    data[j * 8 + 7] = stride >= 8 ? src[i * stride + 7] : 1
  }

  const out: number[] = []
  for (let k = 0; k <= maxCell; k++) {
    const start = n[k], end = n[k + 1]
    if (end <= start) continue
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, hM = 0
    for (let j = start; j < end; j++) {
      const o = j * 8, r = 0.5 * Math.hypot(data[o + 2], data[o + 3])
      x0 = Math.min(x0, data[o] - r); x1 = Math.max(x1, data[o] + r)
      z0 = Math.min(z0, data[o + 1] - r); z1 = Math.max(z1, data[o + 1] + r)
      hM = Math.max(hM, data[o + 5])
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
    let r2 = 0
    for (let j = start; j < end; j++) {
      const o = j * 8, r = 0.5 * Math.hypot(data[o + 2], data[o + 3])
      r2 = Math.max(r2, Math.hypot(data[o] - cx, data[o + 1] - cz) + r)
    }
    out.push(start, end - start, cx, cz, r2, hM)
  }
  return { data, order, tiles: Float32Array.from(out), count }
}
