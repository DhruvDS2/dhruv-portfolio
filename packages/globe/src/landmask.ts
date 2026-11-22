// landmask.json: the 1.25° land grid written by scripts/data/build-landmask.py
// (global-land-mask 1.0.0, 288 × 109 cells, 78°N → 58.25°S, the Metro3D mock's grid).
import { writeLatLon } from "./sphere"

export const LANDMASK_FORMAT = "landmask-hex-v1"

export interface LandmaskData {
  format: typeof LANDMASK_FORMAT
  source: string
  cellDeg: number      // 1.25
  cols: number         // 288 (lon −180 → 180)
  rows: number         // 109 (lat latTop → latTop − rows·cellDeg)
  latTop: number       // 78
  lonLeft: number      // −180
  landCells: number    // number of set bits
  encoding: string     // human-readable description of `hex`
  // rows[r] has cols/4 hex digits, most significant bit first: cell c is bit (3 − c % 4) of
  // digit c >> 2. Cell centre: lat = latTop − (r + 0.5)·cellDeg, lon = lonLeft + (c + 0.5)·cellDeg.
  hex: string[]
}

/** The land cells as points on a sphere: xyz triples, one per land cell. */
export interface LandPoints {
  count: number
  positions: Float32Array
}

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v)
}

/** Structural check of a parsed landmask.json (format tag, sizes, row lengths, hex digits). */
export function isLandmaskData(v: unknown): v is LandmaskData {
  if (typeof v !== "object" || v === null) return false
  const m = v as Record<string, unknown>
  if (m.format !== LANDMASK_FORMAT) return false
  if (!isNum(m.cellDeg) || !isNum(m.cols) || !isNum(m.rows) || !isNum(m.latTop) || !isNum(m.lonLeft) || !isNum(m.landCells)) return false
  if (m.cols % 4 !== 0 || !Array.isArray(m.hex) || m.hex.length !== m.rows) return false
  const width = m.cols / 4
  return m.hex.every((row) => typeof row === "string" && row.length === width && /^[0-9a-f]*$/.test(row))
}

/** Decodes the hex rows into points on a sphere of the given radius (sphere.ts conventions). */
export function decodeLandmask(mask: LandmaskData, radius = 1): LandPoints {
  const { cols, rows, cellDeg, latTop, lonLeft, hex } = mask
  const bits = new Uint8Array(cols * rows)
  let count = 0
  for (let r = 0; r < rows; r++) {
    const row = hex[r] ?? ""
    for (let c = 0; c < cols; c++) {
      const digit = parseInt(row.charAt(c >> 2), 16)
      if ((digit >> (3 - (c & 3))) & 1) {
        bits[r * cols + c] = 1
        count++
      }
    }
  }
  const positions = new Float32Array(count * 3)
  let o = 0
  for (let r = 0; r < rows; r++) {
    const lat = latTop - (r + 0.5) * cellDeg
    for (let c = 0; c < cols; c++) {
      if (!bits[r * cols + c]) continue
      writeLatLon(lat, lonLeft + (c + 0.5) * cellDeg, positions, o)
      positions[o] *= radius
      positions[o + 1] *= radius
      positions[o + 2] *= radius
      o += 3
    }
  }
  return { count, positions }
}

/** Fetches and validates landmask.json. Returns null on any failure (the page stays usable). */
export async function loadLandmask(url: string): Promise<LandmaskData | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const json: unknown = await res.json()
    return isLandmaskData(json) ? json : null
  } catch {
    return null
  }
}
