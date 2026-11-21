import type { BuildingRecord, SubwayData, BoroughData } from "./types"

const CITY_MAGIC = "CTY2"

// Parses the CTY2 binary: one oriented box per building.
// Returns the flat Float32Array (count × 7: cx,cz,w,d,angle,h,delay) plus a count,
// so the renderer can write instance matrices without per-building object churn.
export interface CityData {
  count: number
  data: Float32Array   // length = count × 7, field order cx,cz,w,d,angle,h,delay
}

export async function loadCity2(url: string): Promise<CityData | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const buf = await res.arrayBuffer()
    const view = new DataView(buf)

    const magic = String.fromCharCode(
      view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)
    )
    if (magic !== CITY_MAGIC) return null

    const count = view.getUint32(4, true)
    const fields = view.getUint8(8) // 7
    // header is 12 bytes (4 magic + 4 count + 1 per_record + 3 pad)
    const data = new Float32Array(buf, 12, count * fields)
    return { count, data }
  } catch {
    return null
  }
}

// Convenience: expand the flat buffer into typed records (used where ergonomics matter).
export function toBuildingRecords(city: CityData): BuildingRecord[] {
  const out: BuildingRecord[] = []
  const { data, count } = city
  for (let i = 0; i < count; i++) {
    const o = i * 7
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
