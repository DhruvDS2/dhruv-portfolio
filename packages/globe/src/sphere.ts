// Sphere conventions for @dhruv/globe (three.js, y-up). Every lat/lon → 3D conversion in the
// package goes through here, so land dots, arcs and cities (G3) can't disagree.
//
//   north pole       = +y
//   (lat 0, lon 0)   = +z  (faces the camera when the globe isn't rotated)
//   (lat 0, lon 90E) = +x  (to the right of the camera: east is right, not mirrored)
import { FRAME } from "./constants"

const D2R = Math.PI / 180

/** Writes the unit vector for (lat, lon) in degrees into out[offset..offset+2]. */
export function writeLatLon(lat: number, lon: number, out: Float32Array | number[], offset = 0): void {
  const p = lat * D2R
  const l = lon * D2R
  const c = Math.cos(p)
  out[offset] = c * Math.sin(l)
  out[offset + 1] = Math.sin(p)
  out[offset + 2] = c * Math.cos(l)
}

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
