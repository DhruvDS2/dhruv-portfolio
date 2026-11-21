import type { CityBin, SubwayData, BoroughData, HeightBin } from "./types"

const MAGIC = "CTY1"

export async function loadCity(url: string): Promise<CityBin | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const buf = await res.arrayBuffer()
    const view = new DataView(buf)
    let off = 0

    // Check magic
    const magic = String.fromCharCode(
      view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)
    )
    if (magic !== MAGIC) return null
    off = 4

    const vertexCount = view.getUint32(off, true); off += 4
    const indexCount = view.getUint32(off, true); off += 4
    const binCount = view.getUint8(off); off += 1
    off += 3 // padding

    const bins: HeightBin[] = []
    for (let i = 0; i < binCount; i++) {
      const min = view.getFloat32(off, true); off += 4
      const max = view.getFloat32(off, true); off += 4
      bins.push({ min, max })
    }

    // positions: Float32 × vertexCount × 3
    const positions = new Float32Array(buf, off, vertexCount * 3)
    off += vertexCount * 3 * 4

    // delays: Float32 × vertexCount
    const delays = new Float32Array(buf, off, vertexCount)
    off += vertexCount * 4

    // binIndices: Uint8 × vertexCount, padded to 4-byte boundary
    const binIndices = new Uint8Array(buf, off, vertexCount)
    const binPad = vertexCount % 4 === 0 ? 0 : 4 - (vertexCount % 4)
    off += vertexCount + binPad

    // indices: Uint32 × indexCount
    const indices = new Uint32Array(buf, off, indexCount)

    return { positions, delays, binIndices, indices, bins }
  } catch {
    return null
  }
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
