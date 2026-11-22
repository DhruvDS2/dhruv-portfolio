// Outer-borough level of detail (v1 part 5, CITY-BUILD.md D2-lite). Shared by fetch.mjs
// (server-side superset filter), build-city.mjs (the exact rule) and check-orientation.mjs.
//
// Borough codes are the first digit of a footprint's base_bbl (NYC Dept. of Finance BBL),
// which is the same numbering as the borough-boundary dataset's `borocode` (gthc-hcne):
//   1 Manhattan · 2 Bronx · 3 Brooklyn · 4 Queens · 5 Staten Island
// city.bin stores it as CTY2 field 8 (index 7).
export const BOROUGH = { manhattan: 1, bronx: 2, brooklyn: 3, queens: 4, statenIsland: 5 }
export const BOROUGH_NAME = { 1: "Manhattan", 2: "Bronx", 3: "Brooklyn", 4: "Queens", 5: "Staten Island" }

// Scenery boroughs. Staten Island joined in lane SI (decision 21, Nov 22: Dhruv rejected
// part 5's skip; "all 5 boroughs must exist as land"). It has no full-detail box, so only
// its sparse towers ≥ OUTER_MIN_HEIGHT_M are kept: 40 footprints with height_roof ≥ 98 ft,
// all ≥ 30.2 m (live count 2026-11-22, rows updated 2026-11-18), St George to Travis.
// The planes are no longer sized from the buildings (City.tsx sizes them from the land
// rings), so these far south-west towers don't stretch them.
export const OUTER_BOROUGHS = [BOROUGH.bronx, BOROUGH.brooklyn, BOROUGH.queens, BOROUGH.statenIsland]

// Outside the full-detail boxes, outer-borough buildings are kept only from this roof height
// (Staten Island everywhere: it has no box).
export const OUTER_MIN_HEIGHT_M = 30

// Inside the full-detail boxes the floor is lower, so the Downtown Brooklyn and LIC skylines
// are whole (every mid- and high-rise), without the low-rise carpet around them.
// Noise rule (v1 part 5): keeping EVERY footprint in the boxes (9,734 in Downtown Brooklyn,
// median 12.5 m, mostly brownstones; 3,555 in LIC, median 8.4 m) made a solid wall that hid
// the Brooklyn subway, its entrances and the Projects slab in the FiDi close-up. Set to 0 to
// keep every footprint in the boxes again (fetch.mjs then downloads them all).
export const FULL_DETAIL_MIN_HEIGHT_M = 20

// Full-detail boxes: footprints of that borough whose ring centroid is inside are kept from
// FULL_DETAIL_MIN_HEIGHT_M (instead of OUTER_MIN_HEIGHT_M).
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
