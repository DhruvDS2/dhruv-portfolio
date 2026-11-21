// Landmark data — projected in code at render time with the shared constants,
// never hand-computed. Markers and labels are rendered in step 5.
// Coordinates and heights (metres) are from public sources (Wikipedia / NYC open data).

export const LON0 = -73.9855
export const LAT0 = 40.758
export const K = 111320
export const cosLat = Math.cos((LAT0 * Math.PI) / 180)

export function project(lon: number, lat: number): [number, number] {
  return [(lon - LON0) * cosLat * K, (lat - LAT0) * K]
}

export interface Landmark {
  id: string
  name: string
  lat: number
  lon: number
  hM: number // real-world height in metres
}

export const LANDMARKS: Landmark[] = [
  { id: "wtc1",   name: "One World Trade Center", lat: 40.7127, lon: -74.0134, hM: 541 },
  { id: "esb",    name: "Empire State Building",  lat: 40.7484, lon: -73.9967, hM: 443 },
  { id: "chrys",  name: "Chrysler Building",      lat: 40.7516, lon: -73.9755, hM: 319 },
  { id: "1vand",  name: "One Vanderbilt",         lat: 40.7527, lon: -73.9786, hM: 427 },
  { id: "cpt",    name: "Central Park Tower",     lat: 40.7660, lon: -73.9808, hM: 472 },
  { id: "hud30",  name: "30 Hudson Yards",        lat: 40.7536, lon: -74.0019, hM: 387 },
  { id: "rock30", name: "30 Rockefeller Plaza",   lat: 40.7587, lon: -73.9787, hM: 260 },
  { id: "flat",   name: "Flatiron Building",      lat: 40.7411, lon: -73.9897, hM:  87 },
  { id: "wool",   name: "Woolworth Building",     lat: 40.7128, lon: -74.0085, hM: 241 },
  { id: "oculus", name: "The Oculus",             lat: 40.7114, lon: -74.0133, hM:  50 },
]
