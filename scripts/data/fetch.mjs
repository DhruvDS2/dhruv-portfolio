#!/usr/bin/env node
/**
 * fetch.mjs — downloads raw data into data-raw/
 *
 *   node scripts/data/fetch.mjs                          # everything (what `npm run data` runs)
 *   node scripts/data/fetch.mjs --only buildings,boroughs # just these sources
 *     sources: buildings (Manhattan), outer (Bronx/Brooklyn/Queens/Staten Island), boroughs, gtfs
 *
 * Datasets verified 2026-11-20 (URLs re-verified live):
 *   NYC Building Footprints  ID: 5zhs-2jue (Socrata)  Height field: height_roof (feet)
 *   NYC Borough Boundaries   ID: gthc-hcne (Socrata)  Name: BoroName  Code: BoroCode
 *   MTA GTFS subway static   https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip (~5.6 MB)
 *     routes.txt: route_id, route_color (hex no #)
 *     shapes.txt: shape_id, shape_pt_lat, shape_pt_lon, shape_pt_sequence
 *     trips.txt:  trip_id, route_id, shape_id
 *     stops.txt:  stop_id, stop_name, stop_lat, stop_lon, parent_station
 *
 * 5zhs-2jue fields re-verified LIVE 2026-11-21 from the dataset metadata
 * (https://data.cityofnewyork.us/api/views/5zhs-2jue.json, name "BUILDING", rows updated
 * 2026-11-18). fieldName → Socrata type:
 *   the_geom multipolygon · name text · bin number · doitt_id number · shape_area number
 *   base_bbl text · objectid number · construction_year number · feature_code number
 *   geom_source text · ground_elevation number · height_roof number · last_edited_date date
 *   last_status_type text · mappluto_bbl text · shape_length number
 * height_roof is a NUMBER column (so `height_roof >= 98` compares numerically server-side;
 * the JSON output still carries it as a string, see build-city.mjs). Its unit (feet) has no
 * description in the metadata; it's from the dataset docs recorded 2026-11-20 above.
 * base_bbl's first digit is the borough (1 MN, 2 BX, 3 BK, 4 QN, 5 SI), matching gthc-hcne's
 * borocode ("1".."5", checked against data-raw/boroughs.geojson).
 *
 * 5zhs-2jue re-verified LIVE again 2026-11-22 (lane SI) from the same metadata URL: name
 * "BUILDING", rows updated 2026-11-18T11:23:27Z (unchanged since the 11-21 check), and the
 * same 16 fieldName → type pairs as listed above (base_bbl text, height_roof number, the_geom
 * multipolygon, bin/feature_code number, name text). Staten Island counts on that day:
 * 142,458 footprints with base_bbl starting '5'; 40 of them have height_roof ≥ 98 ft (all
 * ≥ 30.2 m, so the exact ≥ 30 m rule keeps all 40).
 *
 * Downloads (every building query is paginated: $order=base_bbl,:id + $limit/$offset until a
 * short page; base_bbl first because the old single 50k request came back in base_bbl order,
 * so Manhattan's record order in city.bin barely moves, and :id makes ties stable across pages):
 *   buildings.geojson        Manhattan, all footprints: base_bbl like '1%'
 *                            (45,172 rows on 2026-11-21; 10,000 per page)
 *   buildings-outer.geojson  Bronx, Brooklyn, Queens, Staten Island scenery (v1 part 5 + lane SI,
 *                            rules in outer.mjs): borough 2/3/4/5 AND (height_roof ≥ 98 ft  OR
 *                            (inside that borough's full-detail box AND height_roof ≥ 65 ft)).
 *                            Staten Island has no box, so it's only the ≥ 98 ft branch. The
 *                            server filter is a SUPERSET (98 ft < 30 m, 65 ft < 20 m, within_box
 *                            tests the polygon, not its centroid); build-city.mjs applies the
 *                            exact rule. Only the columns build/stats use. (3,269 rows on
 *                            2026-11-21 without Staten Island; 1,000 per page.)
 */
import { mkdir, writeFile } from "fs/promises"
import { execSync } from "child_process"
import path from "path"
import { OUTER_BOROUGHS, FULL_DETAIL_BOXES, OUTER_MIN_HEIGHT_M, FULL_DETAIL_MIN_HEIGHT_M } from "./outer.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
const RAW = path.join(ROOT, "data-raw")
await mkdir(RAW, { recursive: true })

const SOURCES = ["buildings", "outer", "boroughs", "gtfs"]
const onlyArg = process.argv.indexOf("--only")
const only = onlyArg >= 0 ? (process.argv[onlyArg + 1] ?? "").split(",").filter(Boolean) : SOURCES
for (const s of only) if (!SOURCES.includes(s)) { console.error(`unknown source "${s}" (use ${SOURCES.join(", ")})`); process.exit(1) }

const FOOTPRINTS = "https://data.cityofnewyork.us/resource/5zhs-2jue.geojson"

async function getWithRetry(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
      return res
    } catch (e) {
      if (i >= tries) throw new Error(`${e.message} for ${url}`)
      console.log(`  retry ${i}/${tries - 1} after: ${e.message}`)
      await new Promise(r => setTimeout(r, 2000 * i))
    }
  }
}

async function download(url, dest) {
  console.log(`Downloading ${url} → ${dest}`)
  const res = await getWithRetry(url)
  const buf = await res.arrayBuffer()
  await writeFile(dest, Buffer.from(buf))
  console.log(`  saved ${(buf.byteLength / 1e6).toFixed(1)} MB`)
}

// Socrata GeoJSON, paginated in a stable order (base_bbl, then :id) until a page comes back short.
async function downloadPaged({ where, select, pageSize, dest }) {
  const features = []
  let crs
  console.log(`Downloading 5zhs-2jue where ${where}`)
  for (let offset = 0; ; offset += pageSize) {
    const q = new URLSearchParams({ $where: where, $order: "base_bbl, :id", $limit: String(pageSize), $offset: String(offset) })
    if (select) q.set("$select", select)
    const json = await (await getWithRetry(`${FOOTPRINTS}?${q}`)).json()
    if (!Array.isArray(json.features)) throw new Error(`no features array at offset ${offset}`)
    crs ??= json.crs
    features.push(...json.features)
    console.log(`  page @${offset}: ${json.features.length} features (total ${features.length})`)
    if (json.features.length < pageSize) break
  }
  const body = JSON.stringify({ type: "FeatureCollection", features, ...(crs ? { crs } : {}) })
  await writeFile(dest, body)
  console.log(`  saved ${features.length} features, ${(body.length / 1e6).toFixed(1)} MB → ${dest}`)
}

if (only.includes("buildings")) {
  await downloadPaged({ where: "base_bbl like '1%'", pageSize: 10000, dest: path.join(RAW, "buildings.geojson") })
}

if (only.includes("outer")) {
  // Feet thresholds rounded DOWN (a superset): build-city.mjs applies the exact metres rule.
  const ft = (m) => Math.floor(m / 0.3048)
  const borough = OUTER_BOROUGHS.map(b => `starts_with(base_bbl,'${b}')`).join(" OR ")
  // within_box(col, top-left lat, top-left lon, bottom-right lat, bottom-right lon)
  const inBox = (b) => `within_box(the_geom, ${b.north}, ${b.west}, ${b.south}, ${b.east})`
  const boxes = FULL_DETAIL_BOXES.map(b =>
    `(starts_with(base_bbl,'${b.borough}') AND ${inBox(b)}` +
    (FULL_DETAIL_MIN_HEIGHT_M > 0 ? ` AND height_roof >= ${ft(FULL_DETAIL_MIN_HEIGHT_M)})` : ")")).join(" OR ")
  await downloadPaged({
    where: `(${borough}) AND (height_roof >= ${ft(OUTER_MIN_HEIGHT_M)} OR ${boxes})`,
    select: "the_geom, base_bbl, bin, name, height_roof, feature_code",
    pageSize: 1000,
    dest: path.join(RAW, "buildings-outer.geojson"),
  })
}

if (only.includes("boroughs")) {
  await download(
    "https://data.cityofnewyork.us/resource/gthc-hcne.geojson?%24limit=10",
    path.join(RAW, "boroughs.geojson")
  )
}

if (only.includes("gtfs")) {
  await download(
    "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip",
    path.join(RAW, "gtfs.zip")
  )
  console.log("Extracting gtfs.zip → data-raw/gtfs/")
  await mkdir(path.join(RAW, "gtfs"), { recursive: true })
  execSync(`unzip -o "${path.join(RAW, "gtfs.zip")}" -d "${path.join(RAW, "gtfs")}"`, { stdio: "inherit" })
}
console.log("Done. Run build-city.mjs, build-subway.mjs, build-boroughs.mjs next.")
