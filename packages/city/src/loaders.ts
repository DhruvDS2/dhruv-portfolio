import type { BuildingRecord, SubwayData, BoroughData } from "./types"
// Pure parsing lives in workers/parse.ts so the loader worker can import it without this file
// (which spawns that worker). Re-exported here for the existing readers.
import { BOROUGH_CODE, CTY2_FIELD, parseCity, readWithProgress, type FetchProgress } from "./workers/parse"
import { primeSubwayCaches, type RibbonBuffers, type RoutePaths } from "./scene/subwayBundle"
import { primeTrainLines, type Line } from "./scene/trainLines"
import { entranceStations } from "./scene/Entrances"
import type { CityTiles } from "./scene/tiles"
export { BOROUGH_CODE, CTY2_FIELD, parseCity, readWithProgress, type FetchProgress }


// Parses city.bin: one oriented box per building.
// Returns the flat Float32Array (count × stride; the first 7 fields are cx,cz,w,d,angle,h,delay,
// the 8th, when present, the borough code) plus a count, so the renderer can bind it as instance
// attributes with no per-building work. Always index records with `stride`, never 7.
export interface CityData {
  count: number
  stride: number       // floats per record, from the header (8 since v1 part 5; older files 7)
  data: Float32Array   // length = count × stride, field order cx,cz,w,d,angle,h,delay[,borough,…]
  // Borough code per record (CTY2 field 8; CITY-BUILD §2.4): 1 Manhattan, 2 Bronx,
  // 3 Brooklyn, 4 Queens, 5 Staten Island. null for 7-field files (all Manhattan then).
  borough: Uint8Array | null
  /** CTY3's precomputed whole-city numbers; null for CTY2 files (readers then compute them). */
  meta: CityMeta | null
  /** CTY3's optional ROOF chunk (lane R2, CITY-BUILD §2.4): count × [r, g, b, facade] uint8 in record order:
   *  the roof colour (sRGB) sampled from the orthoimagery and the day wall class (ROOF_FACADE). null/absent
   *  when the file has no ROOF chunk (the day material then uses neutral roofs). */
  roof?: Uint8Array | null
  /** Filled by the loader worker (workers/city.worker.ts): the per-building work the scene used
   *  to do on the main thread at mount. Absent when the data was parsed on the main thread. */
  derived?: CityDerived
}

/** CTY3 META trailer (build-city.mjs computes it from the packed records with the client's formulas). */
export interface CityMeta {
  version: number
  manhattanCount: number
  p90M: number                // Manhattan's 90th-percentile roof, metres (Buildings.tsx tops)
  gridAngleManhattan: number  // radians: area-weighted axial mean of the angles mod 90°, Manhattan only
  gridAngleAll: number        // the same over every record (landmarks/sites.ts)
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; maxHM: number }
}

/** Facade classes in the ROOF chunk's 4th byte (scripts/data/roofs.mjs FACADE). */
export const ROOF_FACADE = { brick: 0, stone: 1, panel: 2, glass: 3 } as const

/** Per-record and per-landmark results computed off the main thread (transferable arrays). */
export interface CityDerived {
  /** landmarks/sites.ts `build()` minus the model specs (re-attached by id on the main thread). */
  landmarks: LandmarkSceneData
  /** Roof height (m) under each LANDMARKS entry, as labels/anchors.ts `roofAt` computes it. */
  roofs: Record<string, { lat: number; lon: number; roofM: number }>
  /** The records grouped into building tiles (scene/tiles.ts, lane C2); Buildings.tsx builds them itself if absent. */
  tiles?: CityTiles
}

/** Plain-data form of landmarks/sites.ts LandmarkScene (no functions, so it can cross a worker). */
export interface LandmarkSceneData {
  models: {
    id: string; index: number; record: number; match: "footprint" | "nearest"
    centre: readonly [number, number]; theta: number; delay: number; footprint: { w: number; d: number }
    hidden: number[]; triangles: number
  }[]
  hidden: Uint8Array
  position: Float32Array
  normal: Float32Array
  face: Float32Array
  site: Float32Array
  style: Float32Array
}

/** Main-thread path (no Worker support, or the worker failed): fetch + parse here. */
async function loadCityHere(url: string, onProgress?: FetchProgress): Promise<CityData | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return parseCity(await readWithProgress(res, onProgress))
  } catch {
    return null
  }
}

// Worker protocol (workers/city.worker.ts).
export type CityWorkerRequest = { url: string }
export type CityWorkerMessage =
  | { type: "progress"; fraction: number | null }
  | { type: "done"; city: CityData | null }
  | { type: "failed" }

/**
 * Loads city.bin. PERF-RUN item 2 (part 6): the fetch, the parse and every per-building
 * computation the scene needs at mount (landmark footprint matching + the merged model geometry,
 * the label roofs) run in a module worker; the arrays come back transferred (no copy), so the
 * main thread does no per-building work at all. Falls back to the main thread if a worker can't
 * be created or fails.
 */
export async function loadCity2(url: string, onProgress?: FetchProgress): Promise<CityData | null> {
  if (typeof Worker === "undefined") return loadCityHere(url, onProgress)
  let worker: Worker
  try {
    worker = new Worker(new URL("./workers/city.worker.ts", import.meta.url), { type: "module" })
  } catch {
    return loadCityHere(url, onProgress)
  }
  const absolute = new URL(url, location.href).href
  const viaWorker = await new Promise<CityData | null | undefined>(resolve => {
    worker.onmessage = (e: MessageEvent<CityWorkerMessage>) => {
      if (e.data.type === "progress") onProgress?.(e.data.fraction)
      else resolve(e.data.type === "done" ? e.data.city : undefined)
    }
    worker.onerror = () => resolve(undefined)
    worker.postMessage({ url: absolute } satisfies CityWorkerRequest)
  })
  worker.terminate()
  return viaWorker === undefined ? loadCityHere(url, onProgress) : viaWorker
}

// Convenience: expand the flat buffer into typed records (used where ergonomics matter).
export function toBuildingRecords(city: CityData): BuildingRecord[] {
  const out: BuildingRecord[] = []
  const { data, count, stride, borough } = city
  for (let i = 0; i < count; i++) {
    const o = i * stride
    out.push({
      cx: data[o], cz: data[o + 1], w: data[o + 2], d: data[o + 3],
      angle: data[o + 4], h: data[o + 5], delay: data[o + 6],
      borough: borough ? borough[i] : BOROUGH_CODE.manhattan,
    })
  }
  return out
}

// Subway worker protocol (workers/subway.worker.ts).
export type SubwayWorkerRequest = { url: string }
export type SubwayWorkerMessage =
  | { type: "failed" }
  | { type: "done"; subway: null }
  | { type: "done"; subway: SubwayData; ribbons: RibbonBuffers; paths: RoutePaths; lines: Line[]; entranceCount: number }

/**
 * Loads subway.json. PERF-RUN item 2 (part 6): the fetch, the parse, the ribbon bundling and the
 * train lines run in a module worker and come back transferred; they are installed into the same
 * caches SubwayLines / Trains / the ride read (primeSubwayCaches, primeTrainLines), so the main
 * thread builds nothing. The train lines are only adopted if the worker's entrance-station set has
 * the same size as Entrances.tsx's own; otherwise Trains rebuilds them here. Falls back to the
 * main thread if a worker can't be created or fails.
 */
export async function loadSubway(url: string): Promise<SubwayData | null> {
  if (typeof Worker === "undefined") return loadSubwayHere(url)
  let worker: Worker
  try {
    worker = new Worker(new URL("./workers/subway.worker.ts", import.meta.url), { type: "module" })
  } catch {
    return loadSubwayHere(url)
  }
  const msg = await new Promise<SubwayWorkerMessage | undefined>(resolve => {
    worker.onmessage = (e: MessageEvent<SubwayWorkerMessage>) => resolve(e.data)
    worker.onerror = () => resolve(undefined)
    worker.postMessage({ url: new URL(url, location.href).href } satisfies SubwayWorkerRequest)
  })
  worker.terminate()
  if (!msg || msg.type === "failed") return loadSubwayHere(url)
  if (!msg.subway) return null
  primeSubwayCaches(msg.subway.routes, msg.ribbons, msg.paths)
  if (msg.entranceCount === entranceStations(msg.subway.stations).length) primeTrainLines(msg.subway, msg.lines)
  return msg.subway
}

async function loadSubwayHere(url: string): Promise<SubwayData | null> {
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
