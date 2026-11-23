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
  let roof: Uint8Array | null = null
  // CTY3 trailer chunks after the records: tag (4 ASCII) + uint32 byteLength + body. META first, then the
  // optional ROOF (lane R2: count × [r, g, b, facade] uint8; build-city.mjs). Unknown tags are skipped.
  let at = end
  while (magic === "CTY3" && buf.byteLength >= at + 8) {
    const tag = String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3))
    const len = view.getUint32(at + 4, true)
    if (buf.byteLength < at + 8 + len) break
    if (tag === "META") {
      try { meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, at + 8, len))) as CityMeta } catch { meta = null }
    } else if (tag === "ROOF" && len === count * 4) {
      roof = new Uint8Array(buf, at + 8, len) // a view: transferred with city.data's buffer
    }
    at += 8 + len
  }
  return { count, stride, data, borough, meta, roof }
}

