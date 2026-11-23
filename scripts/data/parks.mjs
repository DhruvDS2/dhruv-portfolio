#!/usr/bin/env node
/**
 * parks.mjs — night parks + water (REALISM RUN, lane R1) → apps/web/public/data/parks.bin (PRK1, below).
 *
 *   node scripts/data/parks.mjs           # build from data-raw/ (fetches the raw files if any is missing)
 *   node scripts/data/parks.mjs --fetch   # re-download the four raw files first (NYC Open Data only)
 *   node scripts/data/parks.mjs --check   # fail if the committed parks.bin differs from a fresh build
 *
 * Needs apps/web/public/data/bounds.json (build-boroughs.mjs) and data-raw/boroughs.geojson (fetch.mjs
 * "boroughs", gthc-hcne: the five boroughs' land, clipped to the shoreline), so it runs after build-boroughs.
 *
 * ── Datasets (fields verified LIVE 2026-11-22 against /api/views/<id>.json; --fetch re-checks them) ────────
 *   NYC Parks Properties             enfh-gkve  (Department of Parks and Recreation, rows updated 2026-10-16)
 *     multipolygon · multipolygon, signname · text, gispropnum · text, typecategory · text, acres · number,
 *     borough · text ("M"), retired · checkbox.  Kept: borough M, not retired, typecategory in GREEN_TYPES
 *     (live Manhattan counts: Garden 105, Neighborhood Park 66, Playground 44, Jointly Operated Playground 34,
 *     Community Park 25, Recreational Field/Courts 11, Mall 11, Flagship Park 2, Nature Area 2, …; the paved
 *     Triangle/Plaza, Buildings/Institutions, Parkway, Strip, … are left out) → data-raw/parks.geojson
 *   NYC Planimetric Database: Hydrography   pjs3-c3z5  (OTI, 2022 capture, rows updated 2024-04-24)
 *     the_geom · multipolygon, name · text, feat_code · number, shape_area · number (sq ft). Kept: feat_code
 *     2600 (the code of the RESERVOIR, THE LAKE, HARLEM MEER and the smaller ponds in Central Park, checked
 *     live; the code's name isn't in the metadata, so it is used only as "the lakes' code"), shape_area ≥
 *     LAKE_MIN_SQFT, inside the scope's bbox → data-raw/lakes.geojson
 *   Forestry Tree Points             hn5i-inap  (Department of Parks and Recreation, rows updated 2026-11-04)
 *     location · point, dbh · number ("Diameter of tree at breast height (4.5 feet off the ground)", inches),
 *     tpstructure · text (live values in the scope bbox: Full 96,906, Retired 20,662, Stump 3,473, …).
 *     Kept: tpstructure 'Full' in the scope bbox → data-raw/park-trees.json; the build keeps those inside a park.
 *   NYC Planimetric Database: Sidewalk   52n9-sdep  (OTI, 2022 capture, rows updated 2024-04-24)
 *     the_geom · multipolygon, feat_code · number, shape_area · number. Inside the parks these polygons are the
 *     paved park paths (e.g. 893 features in Central Park's bbox). Fetched per park bbox for the parks of at
 *     least PATH_PARK_ACRES → data-raw/park-paths.geojson
 *
 * ── What it builds ──────────────────────────────────────────────────────────────────────────────────────────
 *   1. A signed-distance grid over the map (the scope's bbox + GRID_PAD each side, CELL_M cells), two channels:
 *        water  + inside water: outside every borough's land, or inside a lake; − on land. Clamped ±WATER_MAX_M.
 *        park   + inside a green park (clipped to the scope, lakes cut out); − outside. Clamped ±PARK_MAX_M.
 *      The client draws the night water and the park ground from it in ONE quad (scene/Water.tsx).
 *   2. Park trees: every 'Full' tree point inside a park (and not in a lake), with a crown diameter from its dbh
 *      (CROWN_M: a rendering estimate, crown ≈ 1.5 m + 0.2 m per inch of dbh, capped; not a measurement).
 *   3. Path lamps: points every LAMP_SPACING_M along the edges of the park path polygons, at least
 *      LAMP_INSET_M inside the park (the perimeter sidewalks are left out), no two closer than LAMP_GAP_M. The
 *      real lamp posts aren't in NYC Open Data; this places light where the real paths are.
 *
 * ── Output: parks.bin (PRK1), little-endian ─────────────────────────────────────────────────────────────────
 *   0  "PRK1"
 *   4  u32 gridW, u32 gridH
 *   12 f32 minX, f32 minZ, f32 cellM, f32 waterMaxM, f32 parkMaxM     scene metres (shared projection)
 *   32 u32 nTrees, u32 nLamps
 *   40 u8  grid[gridW × gridH × 2]       row-major from (minX, minZ), per cell (water, park): 128 + d / max × 127,
 *                                        DELTA-coded along each row per channel (byte − the previous cell's, mod 256;
 *                                        the first cell of a row as is): the ramps gzip ~3× smaller
 *      (pad to 2 bytes)
 *      i16 treeX[nTrees], treeZ[nTrees]; u8 treeCrownDm[nTrees] (crown diameter, decimetres)
 *      (pad to 2 bytes)
 *      i16 lampX[nLamps], lampZ[nLamps]
 *   Trees and lamps sorted by z then x: rebuilds are byte-identical.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import { existsSync } from "fs"
import { gzipSync } from "zlib"
import path from "path"
import { pathToFileURL } from "url"
import polygonClipping from "polygon-clipping"
import { project, LON0, LAT0, K, cosLat } from "./projection.mjs"
import { verifyFields, getJson, pointInRing } from "./zones.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
const RAW = path.join(ROOT, "data-raw")
const BOUNDS = path.join(ROOT, "apps/web/public/data/bounds.json")
const BOROUGHS_RAW = path.join(RAW, "boroughs.geojson")
export const PARKS_OUT = path.join(ROOT, "apps/web/public/data/parks.bin")
const RAW_FILES = {
  parks: path.join(RAW, "parks.geojson"),
  lakes: path.join(RAW, "lakes.geojson"),
  trees: path.join(RAW, "park-trees.json"),
  paths: path.join(RAW, "park-paths.geojson"),
}

const PARKS_ID = "enfh-gkve", HYDRO_ID = "pjs3-c3z5", TREES_ID = "hn5i-inap", SIDEWALK_ID = "52n9-sdep"
const PARKS_FIELDS = { multipolygon: "multipolygon", signname: "text", gispropnum: "text", typecategory: "text", acres: "number", borough: "text", retired: "checkbox" }
const HYDRO_FIELDS = { the_geom: "multipolygon", name: "text", feat_code: "number", shape_area: "number" }
const TREES_FIELDS = { location: "point", dbh: "number", tpstructure: "text" }
const SIDEWALK_FIELDS = { the_geom: "multipolygon", feat_code: "number", shape_area: "number" }
const GREEN_TYPES = ["Flagship Park", "Community Park", "Neighborhood Park", "Playground", "Jointly Operated Playground",
  "Recreational Field/Courts", "Nature Area", "Garden", "Mall", "Waterfront Facility", "Historic House Park"]

// Tuning (R1). Metres unless noted.
const CELL_M = 15
const GRID_PAD = 0.14            // × the scope bbox's size, each side (covers City.tsx's plane: land + 7.5%)
const WATER_MAX_M = 480          // the water's shore glow fades over this distance
const PARK_MAX_M = 120
const LAKE_MIN_SQFT = 20000
const SIMPLIFY_M = 2
const PATH_PARK_ACRES = 3
const LAMP_SPACING_M = 28
const LAMP_INSET_M = 10
const LAMP_GAP_M = 12
const CROWN_M = (dbhIn) => Math.min(16, 1.5 + 0.2 * Math.max(1, dbhIn))

const toLonLat = (x, z) => [x / (cosLat * K) + LON0, LAT0 - z / K]

async function scopeBox() {
  const { bbox } = JSON.parse(await readFile(BOUNDS, "utf8"))
  const [west, north] = toLonLat(bbox.minX, bbox.minZ), [east, south] = toLonLat(bbox.maxX, bbox.maxZ)
  return { bbox, west, east, north, south }
}
async function getGeoJson(id, params) {
  const q = new URLSearchParams(params)
  return getJson(`https://data.cityofnewyork.us/resource/${id}.geojson?${q}`)
}

export async function fetchParks() {
  await mkdir(RAW, { recursive: true })
  const box = await scopeBox()
  const inBox = (col) => `within_box(${col}, ${box.north}, ${box.west}, ${box.south}, ${box.east})`
  await verifyFields(PARKS_ID, PARKS_FIELDS)
  const parks = await getGeoJson(PARKS_ID, {
    $select: Object.keys(PARKS_FIELDS).join(", "),
    $where: `borough = 'M' AND typecategory IN (${GREEN_TYPES.map(t => `'${t}'`).join(", ")})`,
    $order: "gispropnum, :id", $limit: "50000",
  })
  await writeFile(RAW_FILES.parks, JSON.stringify(parks))
  console.log(`  saved ${parks.features.length} parks → data-raw/parks.geojson`)

  await verifyFields(HYDRO_ID, HYDRO_FIELDS)
  const lakes = await getGeoJson(HYDRO_ID, {
    $select: Object.keys(HYDRO_FIELDS).join(", "),
    $where: `feat_code = 2600 AND shape_area >= ${LAKE_MIN_SQFT} AND ${inBox("the_geom")}`,
    $order: "shape_area DESC, :id", $limit: "5000",
  })
  await writeFile(RAW_FILES.lakes, JSON.stringify(lakes))
  console.log(`  saved ${lakes.features.length} lakes/ponds → data-raw/lakes.geojson`)

  await verifyFields(TREES_ID, TREES_FIELDS)
  const trees = []
  for (let offset = 0; ; offset += 50000) {
    const q = new URLSearchParams({ $select: "location, dbh", $where: `tpstructure = 'Full' AND ${inBox("location")}`, $order: ":id", $limit: "50000", $offset: String(offset) })
    const page = await getJson(`https://data.cityofnewyork.us/resource/${TREES_ID}.json?${q}`)
    for (const r of page) if (r.location?.coordinates) trees.push([r.location.coordinates[0], r.location.coordinates[1], Number(r.dbh) || 0])
    if (page.length < 50000) break
  }
  await writeFile(RAW_FILES.trees, JSON.stringify({ fields: ["lon", "lat", "dbh"], trees }))
  console.log(`  saved ${trees.length} 'Full' tree points (scope bbox) → data-raw/park-trees.json`)

  await verifyFields(SIDEWALK_ID, SIDEWALK_FIELDS)
  const paths = { type: "FeatureCollection", features: [] }
  const big = parks.features.filter(f => Number(f.properties.acres) >= PATH_PARK_ACRES && f.geometry)
  const seen = new Set()
  for (const f of big) {
    let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity
    for (const poly of f.geometry.coordinates) for (const [lon, lat] of poly[0]) { w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat) }
    if (e < box.west || w > box.east || n < box.south || s > box.north) continue
    const page = await getGeoJson(SIDEWALK_ID, { $select: "the_geom, feat_code, shape_area", $where: `within_box(the_geom, ${n}, ${w}, ${s}, ${e})`, $order: ":id", $limit: "50000" })
    let added = 0
    for (const p of page.features) {
      const key = JSON.stringify(p.geometry.coordinates[0]?.[0]?.slice(0, 3))
      if (seen.has(key)) continue
      seen.add(key); paths.features.push(p); added++
    }
    console.log(`    paths in ${f.properties.signname} (${f.properties.acres} acres): ${added}`)
  }
  await writeFile(RAW_FILES.paths, JSON.stringify(paths))
  console.log(`  saved ${paths.features.length} path polygons → data-raw/park-paths.geojson`)
}

// ── geometry ─────────────────────────────────────────────────────────────────────────────────────────────────
function simplify(ring, tol) { // Douglas–Peucker on a closed ring: split at the point farthest from the first
  if (ring.length < 5) return ring
  const keep = new Uint8Array(ring.length); keep[0] = keep[ring.length - 1] = 1
  let m = 1, far0 = -1
  for (let i = 1; i < ring.length - 1; i++) { const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]); if (d > far0) { far0 = d; m = i } }
  keep[m] = 1
  const stack = [[0, m], [m, ring.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, az] = ring[a], [bx, bz] = ring[b]
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1e-9
    let best = -1, far = tol
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((ring[i][0] - ax) * dz - (ring[i][1] - az) * dx) / l
      if (d > far) { far = d; best = i }
    }
    if (best >= 0) { keep[best] = 1; stack.push([a, best], [best, b]) }
  }
  return ring.filter((_, i) => keep[i])
}
const projRing = (ring) => ring.map(([lon, lat]) => project(lon, lat))
/** GeoJSON (Multi)Polygon → polygon-clipping MultiPolygon in scene metres. */
function toMulti(geom) {
  if (!geom) return []
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : []
  return polys.map(p => p.map(r => simplify(projRing(r), SIMPLIFY_M)).filter(r => r.length >= 4))
    .filter(p => p.length > 0)
}
const ringsOf = (multi) => multi.flatMap(p => p)

/** Signed distance (+ inside) of `inside(x, z)` with boundary `rings`, on the grid, clamped ±maxM. */
function signedGrid(grid, rings, inside, maxM) {
  const { w, h, x0, z0, cell } = grid
  // Edges, bucketed (bucket = maxM).
  const B = maxM, buckets = new Map()
  const key = (i, j) => i * 100003 + j
  let edges = 0
  for (const r of rings) for (let k = 0; k < r.length - 1; k++) {
    const [ax, az] = r[k], [bx, bz] = r[k + 1]
    if (Math.max(ax, bx) < x0 - B || Math.min(ax, bx) > x0 + w * cell + B || Math.max(az, bz) < z0 - B || Math.min(az, bz) > z0 + h * cell + B) continue
    const i0 = Math.floor(Math.min(ax, bx) / B), i1 = Math.floor(Math.max(ax, bx) / B)
    const j0 = Math.floor(Math.min(az, bz) / B), j1 = Math.floor(Math.max(az, bz) / B)
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const kk = key(i, j)
      if (!buckets.has(kk)) buckets.set(kk, [])
      buckets.get(kk).push(ax, az, bx, bz)
    }
    edges++
  }
  const out = new Float32Array(w * h)
  for (let j = 0; j < h; j++) {
    const z = z0 + (j + 0.5) * cell
    for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * cell
      let best = maxM * maxM
      const bi = Math.floor(x / B), bj = Math.floor(z / B)
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const list = buckets.get(key(bi + di, bj + dj))
        if (!list) continue
        for (let e = 0; e < list.length; e += 4) {
          const ax = list[e], az = list[e + 1], dx = list[e + 2] - ax, dz = list[e + 3] - az
          const l2 = dx * dx + dz * dz
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
          const ex = ax + dx * t - x, ez = az + dz * t - z
          const d2 = ex * ex + ez * ez
          if (d2 < best) best = d2
        }
      }
      const d = Math.min(maxM, Math.sqrt(best))
      out[j * w + i] = inside(x, z) ? d : -d
    }
  }
  return { sd: out, edges }
}

/** Even-odd point-in-multipolygon with a coarse bbox reject. */
function makeInside(multi) {
  const rings = ringsOf(multi).map(r => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z) }
    return { r, x0, x1, z0, z1 }
  })
  return (x, z) => {
    let inside = false
    for (const q of rings) if (x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && pointInRing(x, z, q.r)) inside = !inside
    return inside
  }
}

export async function buildParks({ log = console.log } = {}) {
  for (const [k, f] of Object.entries(RAW_FILES)) if (!existsSync(f)) throw new Error(`data-raw/${path.basename(f)} missing (${k}): run node scripts/data/parks.mjs --fetch`)
  if (!existsSync(BOUNDS)) throw new Error("apps/web/public/data/bounds.json missing: run build-boroughs.mjs first")
  if (!existsSync(BOROUGHS_RAW)) throw new Error("data-raw/boroughs.geojson missing: run node scripts/data/fetch.mjs --only boroughs")
  const { bbox, clip } = JSON.parse(await readFile(BOUNDS, "utf8"))

  // Grid over the scope's bbox + GRID_PAD.
  const px = (bbox.maxX - bbox.minX) * GRID_PAD, pz = (bbox.maxZ - bbox.minZ) * GRID_PAD
  const x0 = Math.floor(bbox.minX - px), z0 = Math.floor(bbox.minZ - pz)
  const w = Math.ceil((bbox.maxX + px - x0) / CELL_M), h = Math.ceil((bbox.maxZ + pz - z0) / CELL_M)
  const grid = { w, h, x0, z0, cell: CELL_M }

  // Land: every borough (gthc-hcne, clipped to the shoreline). Lakes: pjs3-c3z5.
  const boroughs = JSON.parse(await readFile(BOROUGHS_RAW, "utf8")).features
  const land = boroughs.flatMap(f => toMulti(f.geometry))
  const lakesRaw = JSON.parse(await readFile(RAW_FILES.lakes, "utf8")).features
  const lakes = lakesRaw.flatMap(f => toMulti(f.geometry))
  const inLand = makeInside(land), inLake = makeInside(lakes)
  const water = signedGrid(grid, [...ringsOf(land), ...ringsOf(lakes)], (x, z) => !inLand(x, z) || inLake(x, z), WATER_MAX_M)
  log(`  water: ${boroughs.length} boroughs' land (${water.edges} shore edges in range), ${lakes.length} lakes/ponds (${lakesRaw.map(f => f.properties.name).filter(n => n && n !== "unset").join(", ")})`)

  // Parks: green DPR properties ∩ the scope clip − lakes.
  const parksRaw = JSON.parse(await readFile(RAW_FILES.parks, "utf8")).features.filter(f => f.properties.retired !== true && f.properties.borough === "M")
  let parks = []
  const scope = [[[...clip.map(([x, z]) => [x, z]), clip[0]]]]
  const parkPolys = parksRaw.flatMap(f => toMulti(f.geometry))
  if (parkPolys.length) parks = polygonClipping.union(...parkPolys.map(p => [p]))
  parks = polygonClipping.intersection(parks, scope)
  if (lakes.length) parks = polygonClipping.difference(parks, ...lakes.map(p => [p]))
  const inPark = makeInside(parks)
  const park = signedGrid(grid, ringsOf(parks), inPark, PARK_MAX_M)
  const area = parks.reduce((s, p) => s + p.reduce((t, r, i) => { let a = 0; for (let k = 0; k < r.length - 1; k++) a += r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1]; return t + (i === 0 ? 1 : -1) * Math.abs(a / 2) }, 0), 0)
  const types = new Map()
  for (const f of parksRaw) types.set(f.properties.typecategory, (types.get(f.properties.typecategory) ?? 0) + 1)
  log(`  parks: ${parksRaw.length} green properties (${[...types].map(([t, n]) => `${t} ${n}`).join(", ")}) → ${parks.length} polygons in scope, ${(area / 1e6).toFixed(2)} km² of park ground`)

  // Trees inside a park.
  const treesRaw = JSON.parse(await readFile(RAW_FILES.trees, "utf8")).trees
  const trees = []
  for (const [lon, lat, dbh] of treesRaw) {
    const [x, z] = project(lon, lat)
    if (!inPark(x, z)) continue
    trees.push([Math.round(x), Math.round(z), Math.max(1, Math.min(255, Math.round(CROWN_M(dbh) * 10)))])
  }
  trees.sort((a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2])
  log(`  trees: ${trees.length} of ${treesRaw.length} 'Full' tree points stand in a park (crown ${CROWN_M(0).toFixed(1)}–16 m from dbh)`)

  // Path lamps along the park paths.
  const sdAt = (x, z) => {
    const i = Math.floor((x - x0) / CELL_M), j = Math.floor((z - z0) / CELL_M)
    return i < 0 || j < 0 || i >= w || j >= h ? -PARK_MAX_M : park.sd[j * w + i]
  }
  const pathsRaw = JSON.parse(await readFile(RAW_FILES.paths, "utf8")).features
  const lampGrid = new Map()
  const near = (x, z) => {
    const ci = Math.floor(x / LAMP_GAP_M), cj = Math.floor(z / LAMP_GAP_M)
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [px2, pz2] of lampGrid.get(`${ci + a},${cj + b}`) ?? [])
      if (Math.hypot(px2 - x, pz2 - z) < LAMP_GAP_M) return true
    return false
  }
  const lamps = []
  for (const f of pathsRaw) for (const poly of toMulti(f.geometry)) for (const ring of poly) {
    let carry = LAMP_SPACING_M / 2
    for (let k = 0; k < ring.length - 1; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[k + 1]
      const l = Math.hypot(bx - ax, bz - az)
      let d = carry
      for (; d < l; d += LAMP_SPACING_M) {
        const x = ax + ((bx - ax) * d) / l, z = az + ((bz - az) * d) / l
        if (sdAt(x, z) < LAMP_INSET_M || !inPark(x, z) || near(x, z)) continue
        const c = `${Math.floor(x / LAMP_GAP_M)},${Math.floor(z / LAMP_GAP_M)}`
        if (!lampGrid.has(c)) lampGrid.set(c, [])
        lampGrid.get(c).push([x, z])
        lamps.push([Math.round(x), Math.round(z)])
      }
      carry = d - l
    }
  }
  lamps.sort((a, b) => a[1] - b[1] || a[0] - b[0])
  log(`  path lamps: ${lamps.length} along ${pathsRaw.length} park path polygons (every ${LAMP_SPACING_M} m, ≥ ${LAMP_INSET_M} m inside a park)`)

  // ── pack ──
  const enc = (d, max) => Math.max(1, Math.min(255, Math.round(128 + (d / max) * 127)))
  const nT = trees.length, nL = lamps.length
  const gridBytes = w * h * 2
  const pad1 = (40 + gridBytes) % 2
  const treeBytes = nT * 5
  const pad2 = (40 + gridBytes + pad1 + treeBytes) % 2
  const buf = Buffer.alloc(40 + gridBytes + pad1 + treeBytes + pad2 + nL * 4)
  buf.write("PRK1", 0, "ascii")
  buf.writeUInt32LE(w, 4); buf.writeUInt32LE(h, 8)
  buf.writeFloatLE(x0, 12); buf.writeFloatLE(z0, 16); buf.writeFloatLE(CELL_M, 20); buf.writeFloatLE(WATER_MAX_M, 24); buf.writeFloatLE(PARK_MAX_M, 28)
  buf.writeUInt32LE(nT, 32); buf.writeUInt32LE(nL, 36)
  let o = 40
  for (let j = 0; j < h; j++) {
    let pw = 0, pp = 0
    for (let i = 0; i < w; i++) {
      const k = j * w + i, vw = enc(water.sd[k], WATER_MAX_M), vp = enc(park.sd[k], PARK_MAX_M)
      buf[o++] = (vw - pw) & 255; buf[o++] = (vp - pp) & 255
      pw = vw; pp = vp
    }
  }
  o += pad1
  for (const t of trees) { buf.writeInt16LE(t[0], o); o += 2 }
  for (const t of trees) { buf.writeInt16LE(t[1], o); o += 2 }
  for (const t of trees) buf[o++] = t[2]
  o += pad2
  for (const l of lamps) { buf.writeInt16LE(l[0], o); o += 2 }
  for (const l of lamps) { buf.writeInt16LE(l[1], o); o += 2 }
  if (o !== buf.length) throw new Error("PRK1 size mismatch")
  const gz = gzipSync(buf).length
  log(`  grid ${w} × ${h} cells of ${CELL_M} m from (${x0}, ${z0})`)
  if (gz > 600 * 1024) throw new Error(`parks.bin is ${(gz / 1024).toFixed(0)} KB gzip (> 600 KB)`)
  return { buf, gz, trees: nT, lamps: nL }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    if (process.argv.includes("--fetch") || Object.values(RAW_FILES).some(f => !existsSync(f))) { console.log("Fetching parks, lakes, trees and park paths (NYC Open Data)"); await fetchParks() }
    const { buf, gz, trees, lamps } = await buildParks()
    const rel = path.relative(ROOT, PARKS_OUT)
    if (process.argv.includes("--check")) {
      const old = existsSync(PARKS_OUT) ? await readFile(PARKS_OUT) : null
      if (!old || !old.equals(buf)) { console.error(`${rel} is stale: run node scripts/data/parks.mjs`); process.exit(1) }
      console.log(`✓ ${rel} matches a fresh build (${trees} trees, ${lamps} lamps)`)
    } else {
      await mkdir(path.dirname(PARKS_OUT), { recursive: true })
      await writeFile(PARKS_OUT, buf)
      console.log(`Wrote ${rel}: ${trees} trees, ${lamps} lamps, ${(buf.length / 1024).toFixed(1)} KB raw / ${(gz / 1024).toFixed(1)} KB gzip`)
    }
  } catch (e) { console.error(`parks.mjs failed: ${e.message}`); process.exit(1) }
}
