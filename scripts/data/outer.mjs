// Outer-borough level of detail (v1 part 5, CITY-BUILD.md D2-lite). Shared by fetch.mjs
// (server-side superset filter), build-city.mjs (the exact rule) and check-orientation.mjs.
//
// Borough codes are the first digit of a footprint's base_bbl (NYC Dept. of Finance BBL),
// which is the same numbering as the borough-boundary dataset's `borocode` (gthc-hcne):
//   1 Manhattan · 2 Bronx · 3 Brooklyn · 4 Queens · 5 Staten Island
// city.bin stores it as CTY2 field 8 (index 7).
export const BOROUGH = { manhattan: 1, bronx: 2, brooklyn: 3, queens: 4, statenIsland: 5 }
export const BOROUGH_NAME = { 1: "Manhattan", 2: "Bronx", 3: "Brooklyn", 4: "Queens", 5: "Staten Island" }

// Scenery boroughs. Staten Island is skipped: its 40 footprints ≥ 30 m (live count,
// 2026-11-21) sit 8–20 km south-west of the core, and including them would stretch the
// data-sized planes over New Jersey and the harbour for buildings no default view shows.
export const OUTER_BOROUGHS = [BOROUGH.bronx, BOROUGH.brooklyn, BOROUGH.queens]

// Outside the full-detail boxes, outer-borough buildings are kept only from this roof height.
export const OUTER_MIN_HEIGHT_M = 30

// Full-detail boxes: every footprint of that borough whose ring centroid is inside is kept.
// Downtown Brooklyn: the brief's 40.680–40.705 N, −74.000…−73.970, widened west to −74.005
//   so the Brooklyn Bridge Park piers are whole (borough-limited, so no Manhattan leaks in).
// Long Island City: the brief's ~40.735–40.755 N, −73.960…−73.925, widened to −73.965 W and
//   40.757 N: the Hunters Point South towers sit at −73.9615…−73.9604 (checked live against
//   5zhs-2jue on 2026-11-21), just west of −73.960.
export const FULL_DETAIL_BOXES = [
  { name: "Downtown Brooklyn", borough: BOROUGH.brooklyn, south: 40.68, north: 40.705, west: -74.005, east: -73.97 },
  { name: "Long Island City", borough: BOROUGH.queens, south: 40.735, north: 40.757, west: -73.965, east: -73.925 },
]

export function inFullDetailBox(borough, lon, lat) {
  for (const b of FULL_DETAIL_BOXES) {
    if (b.borough === borough && lat >= b.south && lat <= b.north && lon >= b.west && lon <= b.east) return b
  }
  return null
}

// Borough code from a base_bbl string ("3012340056" → 3); 0 when it's missing or malformed.
export function boroughOf(baseBbl) {
  const c = typeof baseBbl === "string" ? baseBbl.charCodeAt(0) - 48 : NaN
  return c >= 1 && c <= 5 ? c : 0
}
