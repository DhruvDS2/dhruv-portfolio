// Shared map projection — the single source of truth for every data script.
// Mirror it exactly in packages/city/src/projection.ts (the .tsx side).
//
// lon/lat → scene XZ, Y is up (height).
//   x = (lon − LON0) · cosLat · K     east = +x
//   z = −(lat − LAT0) · K             north = −z, south = +z
//
// The negation on z makes the ground plane right-handed when viewed from above
// in a Y-up scene, so the map is NOT mirrored (Queens renders east, not west).
export const LON0 = -73.9855
export const LAT0 = 40.758
export const K = 111320
export const cosLat = Math.cos((LAT0 * Math.PI) / 180)

// Returns [x, z] in scene units.
export function project(lon, lat) {
  return [(lon - LON0) * cosLat * K, -(lat - LAT0) * K]
}
