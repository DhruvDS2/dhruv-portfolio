// Landmark sites (Lane B, B5): find each modelled landmark's real footprint in city.bin, place
// its hand-built model there, and list the instanced boxes the model replaces.
//
// Matching (same rule as scripts/data/stats.mjs without the raw GeoJSON): project the
// landmark's lat/lon (src/data/landmarks.ts, Wikipedia coordinates) with the shared projection;
// take the tallest record whose oriented box contains the point, else the nearest centre within
// 60 m. The model is then centred and turned on that record (models.ts `place`).
//
// Hidden boxes: the matched record, every record with the same stored height whose centre lies
// inside it (432 Park's lot is two overlapping boxes at the tower's height), and every record
// whose centre falls inside the model's ground plan. Buildings.tsx collapses them in its vertex
// shader (aHidden), so they cost nothing on screen.
//
// Computed once per CityData (WeakMap), shared by CityBuildings and LandmarkModels. Since part 6
// (PERF-RUN item 2) the loader worker runs build() off the main thread and ships the result as
// plain arrays (CityData.derived.landmarks); landmarkScene() only re-attaches the model specs.
import type { CityData, LandmarkSceneData } from "../../loaders"
import { LANDMARKS } from "../../data/landmarks"
import { project } from "../../projection"
import { ModelMesh, PART_STRIDE, centroid, type P2 } from "./mesh"
import { MODELS, type ModelSpec } from "./models"

const F_CX = 0, F_CZ = 1, F_W = 2, F_D = 3, F_ANGLE = 4, F_H = 5, F_DELAY = 6
const NEAREST_MAX_M = 60
const SAME_HEIGHT_M = 0.5
const QUARTER = Math.PI / 2

export interface PlacedModel {
  id: string
  index: number            // position in `models` (aStyle.x in the shader)
  spec: ModelSpec
  record: number           // matched city.bin record
  match: "footprint" | "nearest"
  centre: P2               // world (L2 group) xz of the canonical frame's origin
  theta: number            // rotation.y applied to the canonical frame
  delay: number            // the record's rise delay
  footprint: { w: number; d: number } // canonical width (x) / depth (z) of the record
  hidden: number[]         // records replaced by the model
  triangles: number
}

export interface LandmarkScene {
  models: PlacedModel[]
  hidden: Uint8Array       // per record: 255 = drawn by a model instead (normalized u8 attribute)
  /** Merged, placed geometry: non-indexed triangles. */
  position: Float32Array
  normal: Float32Array
  face: Float32Array       // window face: world x, z of a point on the face's centre line, half width
  site: Float32Array       // model origin x, z, roof metres, rise delay
  style: Float32Array      // model index, part + PART_STRIDE × crown light slot (mesh.ts)
}

/** Street-grid rotation of the footprints (area-weighted axial mean mod 90°), in (−45°, 45°]. */
function gridAngle(city: CityData) {
  if (city.meta) return city.meta.gridAngleAll // CTY3: precomputed by build-city.mjs, same formula
  const { count, stride, data } = city
  let c = 0, s = 0
  for (let i = 0; i < count; i++) {
    const o = i * stride
    const area = data[o + F_W] * data[o + F_D]
    c += area * Math.cos(4 * data[o + F_ANGLE])
    s += area * Math.sin(4 * data[o + F_ANGLE])
  }
  return Math.atan2(s, c) / 4
}

// Buildings.tsx sets rotation.y = angle: world→local rotates by −angle.
function inBox(data: Float32Array, o: number, x: number, z: number) {
  const dx = x - data[o + F_CX], dz = z - data[o + F_CZ], a = data[o + F_ANGLE]
  const ca = Math.cos(a), sa = Math.sin(a)
  const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca
  return Math.abs(lx) <= data[o + F_W] / 2 && Math.abs(lz) <= data[o + F_D] / 2
}

function pointInPoly(x: number, z: number, ring: readonly P2[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

// rotation.y = t maps plan (x, z) to (x cos t + z sin t, −x sin t + z cos t).
const rot = (p: P2, t: number): P2 => [p[0] * Math.cos(t) + p[1] * Math.sin(t), -p[0] * Math.sin(t) + p[1] * Math.cos(t)]
// Heading of a plan vector, measured so that rot() adds t to it.
const heading = (v: P2) => Math.atan2(v[0], v[1])

function matchRecord(city: CityData, lon: number, lat: number) {
  const { count, stride, data } = city
  const [x, z] = project(lon, lat)
  let best = -1, bestH = -Infinity
  for (let i = 0; i < count; i++) {
    const o = i * stride
    if (inBox(data, o, x, z) && data[o + F_H] > bestH) { best = i; bestH = data[o + F_H] }
  }
  if (best >= 0) return { record: best, match: "footprint" as const }
  let bd = Infinity
  for (let i = 0; i < count; i++) {
    const o = i * stride
    const d = Math.hypot(data[o + F_CX] - x, data[o + F_CZ] - z)
    if (d < bd) { bd = d; best = i }
  }
  return bd <= NEAREST_MAX_M ? { record: best, match: "nearest" as const } : null
}

function build(city: CityData): LandmarkScene {
  const { count, stride, data } = city
  const grid = gridAngle(city)
  const hidden = new Uint8Array(count)
  const models: PlacedModel[] = []
  const pos: number[] = [], nrm: number[] = [], face: number[] = [], site: number[] = [], style: number[] = []

  for (const lm of LANDMARKS) {
    const spec = MODELS[lm.id]
    if (!spec) continue
    const m0 = matchRecord(city, lm.lon, lm.lat)
    if (!m0) continue
    const o = m0.record * stride
    const a = data[o + F_ANGLE]
    // Canonical frame: turn the record by whole quarter turns onto the street grid (+x east).
    const k = Math.round((a - grid) / QUARTER)
    const swap = Math.abs(k) % 2 === 1
    const fp = { w: swap ? data[o + F_D] : data[o + F_W], d: swap ? data[o + F_W] : data[o + F_D] }
    let theta = a - k * QUARTER
    const centre: P2 = [data[o + F_CX], data[o + F_CZ]]

    const mesh = new ModelMesh()
    spec.build(mesh, fp)
    let shift: P2 = [0, 0] // canonical point that lands on `centre`

    if (spec.place !== "box") {
      // Lay the plan edge along the record's long axis (same direction it would have on the
      // grid), and centre the plan's bounding box in that edge's frame on the record.
      const [p, q] = spec.place.longEdge
      const edge: P2 = [q[0] - p[0], q[1] - p[1]]
      const long = data[o + F_W] >= data[o + F_D] ? a : a + QUARTER
      let axis: P2 = [Math.cos(long), -Math.sin(long)]
      const onGrid = rot(edge, grid)
      if (axis[0] * onGrid[0] + axis[1] * onGrid[1] < 0) axis = [-axis[0], -axis[1]]
      theta = heading(axis) - heading(edge)
      const e = Math.hypot(edge[0], edge[1])
      const ex = edge[0] / e, ez = edge[1] / e
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
      for (const ring of mesh.footprint) for (const [x, z] of ring) {
        const u = x * ex + z * ez, v = -x * ez + z * ex
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v)
      }
      const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2
      shift = [uc * ex - vc * ez, uc * ez + vc * ex]
    }
    const toWorld = (x: number, z: number): P2 => {
      const r = rot([x - shift[0], z - shift[1]], theta)
      return [r[0] + centre[0], r[1] + centre[1]]
    }

    // Hidden records: the match, its same-height twins inside it, anything inside the plan.
    const plan = mesh.footprint.map(ring => ring.map(([x, z]) => toWorld(x, z)))
    const h0 = data[o + F_H]
    const gone: number[] = []
    for (let i = 0; i < count; i++) {
      const oi = i * stride
      const x = data[oi + F_CX], z = data[oi + F_CZ]
      const twin = Math.abs(data[oi + F_H] - h0) < SAME_HEIGHT_M && inBox(data, o, x, z)
      if (i === m0.record || twin || plan.some(ring => pointInPoly(x, z, ring))) {
        if (!hidden[i]) gone.push(i)
        hidden[i] = 255
      }
    }

    const index = models.length
    const [ox, oz] = toWorld(...centroid(mesh.footprint[0]))
    const delay = data[o + F_DELAY]
    for (let v = 0; v < mesh.pos.length / 3; v++) {
      const [px, pz] = toWorld(mesh.pos[v * 3], mesh.pos[v * 3 + 2])
      pos.push(px, mesh.pos[v * 3 + 1], pz)
      const [nx, nz] = rot([mesh.nrm[v * 3], mesh.nrm[v * 3 + 2]], theta)
      nrm.push(nx, mesh.nrm[v * 3 + 1], nz)
      const [fx, fz] = toWorld(mesh.face[v * 3], mesh.face[v * 3 + 1])
      face.push(fx, fz, mesh.face[v * 3 + 2])
      site.push(ox, oz, spec.roofM, delay)
      style.push(index, mesh.part[v] + PART_STRIDE * mesh.light[v]) // part + crown light slot (mesh.ts)
    }
    models.push({ id: lm.id, index, spec, record: m0.record, match: m0.match, centre: toWorld(0, 0), theta, delay, footprint: fp, hidden: gone, triangles: mesh.triangles })
  }

  return {
    models, hidden,
    position: new Float32Array(pos), normal: new Float32Array(nrm), face: new Float32Array(face),
    site: new Float32Array(site), style: new Float32Array(style),
  }
}

const cache = new WeakMap<CityData, LandmarkScene>()

/** The placed landmark models and the instance mask for one city.bin (cached). */
export function landmarkScene(city: CityData): LandmarkScene {
  let s = cache.get(city)
  if (!s) {
    const d = city.derived?.landmarks
    s = d ? { ...d, models: d.models.map(m => ({ ...m, spec: MODELS[m.id] })) } : build(city)
    cache.set(city, s)
  }
  return s
}

/** build() as plain, transferable data (the loader worker posts this). */
export function landmarkSceneData(city: CityData): LandmarkSceneData {
  const s = build(city)
  return { ...s, models: s.models.map(({ spec: _spec, ...m }) => m) }
}
