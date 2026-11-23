// city.bin loader worker (PERF-RUN item 2, part 6). Spawned by loaders.ts `loadCity2`.
//
// Off the main thread: the fetch (with progress), the parse (workers/parse.ts), and every
// per-building computation the scene used to run inside React's commit when the data arrived:
//   - landmarks/sites.ts build(): footprint matching (oriented-box and point-in-polygon tests
//     over every record), the hidden-box mask, the merged model geometry (~130 ms at 4× CPU)
//   - labels/anchors.ts roofAt() for each LANDMARKS entry (11 × every record)
//   - scene/tiles.ts buildTiles(): the records grouped into building tiles (lane C2)
// Everything goes back as transferred ArrayBuffers (no copy). No three.js, no DOM in here.
import type { CityData, CityDerived, CityWorkerMessage, CityWorkerRequest } from "../loaders"
import { parseCity, readWithProgress } from "./parse"
import { landmarkSceneData } from "../scene/landmarks/sites"
import { roofAt } from "../scene/labels/anchors"
import { LANDMARKS } from "../data/landmarks"
import { project } from "../projection"
import { buildTiles } from "../scene/tiles"

// The app's TS config has the DOM lib, not "webworker": type the worker scope's postMessage locally.
const scope = self as unknown as { postMessage(message: CityWorkerMessage, transfer: Transferable[]): void }
const post = (msg: CityWorkerMessage, transfer: Transferable[] = []) => scope.postMessage(msg, transfer)

self.onmessage = async (e: MessageEvent<CityWorkerRequest>) => {
  try {
    await load(e.data.url)
  } catch {
    post({ type: "failed" })
  }
}

async function load(url: string) {
  let city: CityData | null = null
  try {
    const res = await fetch(url)
    if (res.ok) {
      const buf = await readWithProgress(res, fraction => post({ type: "progress", fraction }))
      city = parseCity(buf)
    }
  } catch {
    city = null
  }
  if (!city) { post({ type: "done", city: null }); return }

  const landmarks = landmarkSceneData(city)
  const roofs: CityDerived["roofs"] = {}
  for (const lm of LANDMARKS) {
    const [x, z] = project(lm.lon, lm.lat)
    roofs[lm.id] = { lat: lm.lat, lon: lm.lon, roofM: roofAt(city, x, z) }
  }
  const tiles = buildTiles(city)
  city.derived = { landmarks, roofs, tiles }
  // A Set: postMessage rejects a transfer list that names a buffer twice.
  const transfer = new Set<ArrayBufferLike>([city.data.buffer, landmarks.hidden.buffer, landmarks.position.buffer,
    landmarks.normal.buffer, landmarks.face.buffer, landmarks.site.buffer, landmarks.style.buffer,
    tiles.data.buffer, tiles.order.buffer, tiles.tiles.buffer])
  if (city.borough) transfer.add(city.borough.buffer)
  if (city.roof) transfer.add(city.roof.buffer) // lane R2: a view of the file buffer (city.data's), so usually a no-op
  try {
    post({ type: "done", city }, [...transfer] as Transferable[])
  } catch {
    post({ type: "failed" }) // the main thread then loads it itself
  }
}
