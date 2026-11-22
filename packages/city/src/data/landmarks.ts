// Landmark list (Lane B). Projected at render time with the shared projection, never
// hand-computed. Markers and labels are B4 (Phase 2); models are B5.
//
// SOURCE: CITY-BUILD.md §2.5 table, copied as given. The coordinates and heights were
// NOT web-verified in this pass (the Phase 1 run had no network access beyond the data
// downloads). Verify against Wikipedia before B4/B5 and record the source here.
//
// heightM is the brief's architectural height (spire/antenna included where relevant).
// city.bin stores ROOF heights from NYC Open Data Building Footprints (height_roof), so
// the matched footprints are lower for spired towers (e.g. One WTC, Empire State).
// Lane D's stats.mjs reports the per-landmark matches.
import type { LandmarkDef } from "../types"

export const LANDMARKS: LandmarkDef[] = [
  { id: "owtc",       name: "One World Trade Center",           lat: 40.7127, lon: -74.0134, heightM: 541, tier: 1, model: "owtc" },
  { id: "esb",        name: "Empire State Building",            lat: 40.7484, lon: -73.9857, heightM: 443, tier: 1, model: "esb" },
  { id: "chrysler",   name: "Chrysler Building",                lat: 40.7516, lon: -73.9755, heightM: 319, tier: 1, model: "chrysler" },
  { id: "vanderbilt", name: "One Vanderbilt",                   lat: 40.7531, lon: -73.9787, heightM: 427, tier: 1, model: "vanderbilt" },
  { id: "432park",    name: "432 Park Avenue",                  lat: 40.7616, lon: -73.9719, heightM: 426, tier: 1, model: "432park" },
  { id: "jpmc",       name: "270 Park Avenue (JPMorgan Chase)", lat: 40.7557, lon: -73.9752, heightM: 423, tier: 1 },
  { id: "30hy",       name: "30 Hudson Yards",                  lat: 40.7536, lon: -74.0019, heightM: 387, tier: 2 },
  { id: "30rock",     name: "30 Rockefeller Plaza",             lat: 40.7587, lon: -73.9787, heightM: 259, tier: 2 },
  { id: "flatiron",   name: "Flatiron Building",                lat: 40.7411, lon: -73.9897, heightM: 87,  tier: 2, model: "flatiron" },
  { id: "woolworth",  name: "Woolworth Building",               lat: 40.7124, lon: -74.0083, heightM: 241, tier: 2 },
  // Marker only (§2.5 gives no height): heightM 0 means "no building", not a measurement.
  { id: "tsq",        name: "Times Square",                     lat: 40.7580, lon: -73.9855, heightM: 0,   tier: 1 },
]
