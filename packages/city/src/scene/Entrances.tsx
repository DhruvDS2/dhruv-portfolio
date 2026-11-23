import type { Station } from "../types"
import { CORE_BOUNDS_LATLON, UNITS_PER_METRE } from "../constants"
import { project } from "../projection"

// Station entrances (CITY-BUILD C4). City final run (decision 51, lane C4): with the subway hidden at
// rest, the amber entrance dashes are no longer drawn at rest; during a trip the origin and destination
// stations get amber dashed SHAFTS from the subway slab up to the lifted street layer, in this file's
// dashed style (travel/TripLayer.tsx TripLines: the same 3 px / 3 px screen-space dash, amber at
// COLORS.entranceOpacity, one draw call with the slab edges). What stays here is shared:
//
//   ENTRANCE_DASH       the dash pattern (preview.html: setLineDash([3, 3]), 1px amber at 75%)
//   entranceStations()  the default-view core (CORE_BOUNDS_LATLON, the box the camera frames) grown by
//                       MARGIN_M on every side: the stations the ambient trains' timetable was built
//                       around (loaders.ts checks the subway worker's count against it).
const MARGIN_M = 500

export const ENTRANCE_DASH = { dashPx: 3, gapPx: 3 } as const

function coreBoxWithMargin() {
  const [xW, zN] = project(CORE_BOUNDS_LATLON.west, CORE_BOUNDS_LATLON.north)
  const [xE, zS] = project(CORE_BOUNDS_LATLON.east, CORE_BOUNDS_LATLON.south)
  const m = MARGIN_M * UNITS_PER_METRE
  return { minX: Math.min(xW, xE) - m, maxX: Math.max(xW, xE) + m, minZ: Math.min(zN, zS) - m, maxZ: Math.max(zN, zS) + m }
}

/** The stations that get an entrance: the core box + MARGIN_M (Trains' timetable uses the same set). */
export function entranceStations(stations: readonly Station[]): Station[] {
  const box = coreBoxWithMargin()
  return stations.filter(s => s.x >= box.minX && s.x <= box.maxX && s.y >= box.minZ && s.y <= box.maxZ)
}
