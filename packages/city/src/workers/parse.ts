// Pure city.bin parsing (CITY-BUILD §2.4), shared by loaders.ts (main thread) and the loader
// worker (city.worker.ts). No three.js, no DOM.
import type { CityData, CityMeta } from "../loaders"

// "CTY2", or "CTY3" = CTY2 + a META trailer (scripts/data/build-city.mjs).
const CITY_MAGICS = new Set(["CTY2", "CTY3"])

/** CTY2 field indices (CITY-BUILD §2.4). Field 8 (BOROUGH) exists when stride ≥ 8. */
export const CTY2_FIELD = { cx: 0, cz: 1, w: 2, d: 3, angle: 4, h: 5, delay: 6, borough: 7 } as const
/** Borough codes in CTY2 field 8 (the first digit of the footprint's base_bbl). */
export const BOROUGH_CODE = { manhattan: 1, bronx: 2, brooklyn: 3, queens: 4, statenIsland: 5 } as const

// Progress callback: fraction 0..1 of the response body received, or null while the
// total size is unknown (no content-length, or a compressed transfer whose
// content-length doesn't match the decoded bytes).
export type FetchProgress = (fraction: number | null) => void

// Reads a response body as an ArrayBuffer, reporting progress when the size is knowable.
export async function readWithProgress(res: Response, onProgress?: FetchProgress): Promise<ArrayBuffer> {
  const encoding = res.headers.get("content-encoding")
  const lengthHeader = Number(res.headers.get("content-length"))
  // With gzip/br the header counts compressed bytes while the stream yields decoded ones,
  // so the ratio can overshoot; clamp below 1 and finish on completion.
  const total = lengthHeader > 0 ? lengthHeader : 0
  const encoded = !!encoding && encoding !== "identity"
  if (!res.body || !onProgress) return res.arrayBuffer()

  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    received += value.byteLength
    onProgress(total ? Math.min(received / total, encoded ? 0.99 : 1) : null)
  }
  const out = new Uint8Array(received)
  let offset = 0
  for (const c of chunks) { out.set(c, offset); offset += c.byteLength }
  return out.buffer
}

/** Parses a whole city.bin (CTY2 or CTY3). No per-record work except the borough bytes. */
export function parseCity(buf: ArrayBuffer): CityData | null {
  if (buf.byteLength < 12) return null
  const view = new DataView(buf)
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))
  if (!CITY_MAGICS.has(magic)) return null
  const count = view.getUint32(4, true)
  const stride = view.getUint8(8) // 8 since v1 part 5 (7 before); any stride ≥ 7 reads
  if (stride < 7) return null
  // header is 12 bytes (4 magic + 4 count + 1 per_record + 3 pad)
  const end = 12 + count * stride * 4
  if (buf.byteLength < end) return null
  const data = new Float32Array(buf, 12, count * stride)
  let borough: Uint8Array | null = null
  if (stride > CTY2_FIELD.borough) {
    borough = new Uint8Array(count)
    for (let i = 0; i < count; i++) borough[i] = data[i * stride + CTY2_FIELD.borough]
  }
  let meta: CityMeta | null = null
  if (magic === "CTY3" && buf.byteLength >= end + 8) {
    const tag = String.fromCharCode(view.getUint8(end), view.getUint8(end + 1), view.getUint8(end + 2), view.getUint8(end + 3))
    const len = view.getUint32(end + 4, true)
    if (tag === "META" && buf.byteLength >= end + 8 + len) {
      try { meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, end + 8, len))) as CityMeta } catch { meta = null }
    }
  }
  return { count, stride, data, borough, meta }
}

