// Landmarks (Lane B). The data lives in ../data/landmarks.ts (CITY-BUILD.md §2.5).
// Markers and labels are B4 and iconic models are B5 (both Phase 2); nothing renders yet.
import type { LandmarkDef } from "../types"

export { project, LON0, LAT0, K, cosLat } from "../projection"
export { LANDMARKS } from "../data/landmarks"

/** @deprecated use LandmarkDef from types.ts (heightM replaces the old hM). */
export type Landmark = LandmarkDef
