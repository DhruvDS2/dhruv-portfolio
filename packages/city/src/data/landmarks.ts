// Landmark list (Lane B). Projected at render time with the shared projection, never
// hand-computed. Markers and labels are B4; iconic models are B5 (scene/landmarks/).
//
// SOURCES (verified 2026-11-21 against the English Wikipedia article of each building: the
// article's primary coordinates from the MediaWiki API, and the infobox height):
//   lat/lon  Wikipedia's coordinates, EXCEPT where they fall outside the building's footprint
//            in city.bin and the brief's (CITY-BUILD.md §2.5) point falls inside it:
//              woolworth  Wikipedia 40.712222, −74.008056 (whole seconds) lands ~36 m from the
//                         footprint's centre, outside it; the brief's point is inside → kept.
//              tsq        not a building; the brief's point (also the projection origin and
//                         the About anchor) lies inside Times Square → kept. Wikipedia: 40.7575, −73.9858.
//            Corrected from the brief: owtc (was 40 m off, outside the footprint), jpmc (75 m,
//            outside), 30hy (108 m, outside), 30rock (45 m, outside); esb, chrysler,
//            vanderbilt, 432park, flatiron moved 2–20 m to Wikipedia's values (both inside).
//   heightM  architectural / pinnacle height: owtc 1,776 ft; esb tip 1,454 ft; chrysler spire
//            1,046 ft; vanderbilt 1,401 ft; 432park 1,396 ft; jpmc 1,388 ft; 30hy 1,270 ft;
//            30rock roof 850 ft; flatiron 307 ft (after the 1905 expansion; the brief's 87 m
//            was the original 285 ft); woolworth roof 792 ft.
//   270 Park: Wikipedia article "270 Park Avenue (2025–present)".
//
// city.bin stores ROOF heights from NYC Open Data Building Footprints (height_roof), so the
// matched footprints read lower for spired towers, and 270 Park's footprint still carries the
// demolished Union Carbide building's 213 m. The B5 models use the Wikipedia heights.
import type { LandmarkDef } from "../types"

export const LANDMARKS: LandmarkDef[] = [
  { id: "owtc",       name: "One World Trade Center",           lat: 40.71306, lon: -74.01333, heightM: 541, tier: 1, model: "owtc" },
  { id: "esb",        name: "Empire State Building",            lat: 40.7483,  lon: -73.9856,  heightM: 443, tier: 1, model: "esb" },
  { id: "chrysler",   name: "Chrysler Building",                lat: 40.75167, lon: -73.97528, heightM: 319, tier: 1, model: "chrysler" },
  { id: "vanderbilt", name: "One Vanderbilt",                   lat: 40.7530,  lon: -73.9785,  heightM: 427, tier: 1, model: "vanderbilt" },
  { id: "432park",    name: "432 Park Avenue",                  lat: 40.76167, lon: -73.97194, heightM: 426, tier: 1, model: "432park" },
  // Modelled too (scene/landmarks/models.ts "jpmc"); LandmarkDef.model has no "jpmc" yet (types.ts is Lane I's).
  { id: "jpmc",       name: "270 Park Avenue (JPMorgan Chase)", lat: 40.7560,  lon: -73.9760,  heightM: 423, tier: 1, model: "jpmc" },
  { id: "30hy",       name: "30 Hudson Yards",                  lat: 40.7541,  lon: -74.0008,  heightM: 387, tier: 2 },
  { id: "30rock",     name: "30 Rockefeller Plaza",             lat: 40.75889, lon: -73.97917, heightM: 259, tier: 2 },
  { id: "flatiron",   name: "Flatiron Building",                lat: 40.74111, lon: -73.98972, heightM: 94,  tier: 2, model: "flatiron" },
  { id: "woolworth",  name: "Woolworth Building",               lat: 40.7124,  lon: -74.0083,  heightM: 241, tier: 2 },
  // Marker only (§2.5 gives no height): heightM 0 means "no building", not a measurement.
  { id: "tsq",        name: "Times Square",                     lat: 40.7580,  lon: -73.9855,  heightM: 0,   tier: 1 },
]
