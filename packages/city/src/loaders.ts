import type { BuildingRecord, SubwayData, BoroughData } from "./types"

const CITY_MAGIC = "CTY2"

// Parses the CTY2 binary: one oriented box per building.
// Returns the flat Float32Array (count × stride; the first 7 fields are cx,cz,w,d,angle,h,delay)
// plus a count, so the renderer can write instance matrices without per-building object churn.
export interface CityData {
  count: number
  stride: number       // floats per record (7 today; CITY-BUILD §2.4 allows an 8th, boroughCode)
  data: Float32Array   // length = count × stride, field order cx,cz,w,d,angle,h,delay[,…]
}

// Progress callback: fraction 0..1 of the response body received, or null while the
// total size is unknown (no content-length, or a compressed transfer whose
// content-length doesn't match the decoded bytes).
export type FetchProgress = (fraction: number | null) => void

// Reads a response body as an ArrayBuffer, reporting progress when the size is knowable.
async function readWithProgress(res: Response, onProgress?: FetchProgress): Promise<ArrayBuffer> {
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

export async function loadCity2(url: string, onProgress?: FetchProgress): Promise<CityData | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const buf = await readWithProgress(res, onProgress)
    const view = new DataView(buf)

    const magic = String.fromCharCode(
      view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)
    )
    if (magic !== CITY_MAGIC) return null

    const count = view.getUint32(4, true)
    const stride = view.getUint8(8) // 7 today
    // header is 12 bytes (4 magic + 4 count + 1 per_record + 3 pad)
    const data = new Float32Array(buf, 12, count * stride)
    return { count, stride, data }
  } catch {
    return null
  }
}

// Convenience: expand the flat buffer into typed records (used where ergonomics matter).
export function toBuildingRecords(city: CityData): BuildingRecord[] {
  const out: BuildingRecord[] = []
  const { data, count, stride } = city
  for (let i = 0; i < count; i++) {
    const o = i * stride
    out.push({
      cx: data[o], cz: data[o + 1], w: data[o + 2], d: data[o + 3],
      angle: data[o + 4], h: data[o + 5], delay: data[o + 6],
    })
  }
  return out
}

export async function loadSubway(url: string): Promise<SubwayData | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return (await res.json()) as SubwayData
  } catch {
    return null
  }
}

export async function loadBoroughs(url: string): Promise<BoroughData | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return (await res.json()) as BoroughData
  } catch {
    return null
  }
}
