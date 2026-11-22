// Sphere conventions for @dhruv/globe (three.js, y-up). Every lat/lon → 3D conversion in the
// package goes through geo.mjs (shared with the data script), so land, arcs and stops agree.
//
//   north pole       = +y
//   (lat 0, lon 0)   = +z  (faces the camera when the globe isn't rotated)
//   (lat 0, lon 90E) = +x  (to the right of the camera: east is right, not mirrored)
import { FRAME } from "./constants"
import { writeLatLon } from "./geo.mjs"

export { writeLatLon }

const D2R = Math.PI / 180

/** The unit vector for (lat, lon) in degrees. */
export function latLonToUnit(lat: number, lon: number): [number, number, number] {
  const v: [number, number, number] = [0, 0, 0]
  writeLatLon(lat, lon, v)
  return v
}

/**
 * Euler angles (radians, three.js default order "XYZ") that turn the globe so (lat, lon)
 * faces a camera on +z. Order XYZ applies the y turn first (−lon brings the meridian to the
 * front), then the x tilt (+lat brings the parallel to the centre).
 */
export function viewRotation(lat: number, lon: number): [number, number, number] {
  return [lat * D2R, -lon * D2R, 0]
}

/**
 * Orthographic camera zoom that puts a radius-1 sphere at radiusFrac of the container's
 * shorter side, times `zoom`. r3f's default orthographic frustum is in CSS px, so the result
 * is also the sphere's radius in CSS px.
 */
export function orthoZoomFor(widthCss: number, heightCss: number, zoom = 1, radiusFrac: number = FRAME.radiusFrac): number {
  return Math.max(1, radiusFrac * Math.min(widthCss, heightCss) * zoom)
}
