// subway.json loader worker (PERF-RUN item 2, part 6). Spawned by loaders.ts `loadSubway`.
//
// Off the main thread: the fetch + JSON parse, the ribbon bundling and geometry
// (scene/subwayBundle.ts: corner rounding, dedupe, corridor directions, lane slots, smoothing,
// ~300 ms at 4× CPU in the commit that mounted the scene) and the train lines
// (scene/trainLines.ts: station matching along every path, ~140 ms at 4×). The typed arrays go
// back transferred; the route paths and the lines' references to them survive the structured
// clone as shared objects. No three.js, no DOM in here.
import type { SubwayData } from "../types"
import type { SubwayWorkerMessage, SubwayWorkerRequest } from "../loaders"
import { buildRibbons, buildRoutePaths } from "../scene/subwayBundle"
import { buildLines, entranceStationsLike } from "../scene/trainLines"

// The app's TS config has the DOM lib, not "webworker": type the worker scope's postMessage locally.
const scope = self as unknown as { postMessage(message: SubwayWorkerMessage, transfer: Transferable[]): void }

self.onmessage = async (e: MessageEvent<SubwayWorkerRequest>) => {
  let subway: SubwayData | null = null
  try {
    const res = await fetch(e.data.url)
    if (res.ok) subway = (await res.json()) as SubwayData
  } catch {
    subway = null
  }
  if (!subway) { scope.postMessage({ type: "done", subway: null }, []); return }
  try {
    post(subway)
  } catch {
    scope.postMessage({ type: "failed" }, [])
  }
}

function post(subway: SubwayData) {
  const ribbons = buildRibbons(subway.routes)
  const paths = buildRoutePaths(subway.routes)
  const lines = buildLines(subway)
  // A Set: some route paths share one buffer (their lane arrays are views of the bundle's), and
  // postMessage rejects a transfer list that names a buffer twice.
  const transfer = new Set<ArrayBufferLike>([ribbons.position, ribbons.prev, ribbons.next, ribbons.lane, ribbons.edge, ribbons.route, ribbons.index].map(a => a.buffer))
  for (const p of paths.paths) for (const a of [p.x, p.z, p.lane, p.s]) transfer.add(a.buffer)
  for (const l of lines) transfer.add(l.passS.buffer)
  const msg: SubwayWorkerMessage = { type: "done", subway, ribbons, paths, lines, entranceCount: entranceStationsLike(subway.stations).length }
  try {
    scope.postMessage(msg, [...transfer] as Transferable[])
  } catch {
    scope.postMessage({ type: "failed" }, []) // the main thread then loads it itself
  }
}
