#!/usr/bin/env node
/**
 * fetch.mjs — downloads raw data into data-raw/
 *
 *   node scripts/data/fetch.mjs                          # everything (what `npm run data` runs)
 *   node scripts/data/fetch.mjs --only buildings,boroughs # just these sources
 *     sources: buildings (Manhattan), haze (outer-borough towers, the haze field only), boroughs, gtfs,
 *              scope (the 110th St centerline, bounds.mjs), streets (Manhattan's street centerline, streets.mjs)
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
 *   buildings-outer.geojson  the HAZE source since lane C1 (city final run, decision 1: the outer
 *                            boroughs aren't rendered any more; haze.mjs turns their towers into the
 *                            out-of-focus "more city" beyond the scope). The query is v1 part 5 +
 *                            lane SI's outer-borough download, unchanged so the file (and haze.bin)
 *                            rebuild byte-identically: borough 2/3/4/5 AND (height_roof ≥ 98 ft OR
 *                            (inside that borough's full-detail box AND height_roof ≥ 65 ft)), the
 *                            boxes and floors below (were scripts/data/outer.mjs, deleted by C1).
 *                            Only the columns build-city/haze use. (3,309 rows on 2026-11-22; 1,000
 *                            per page.)
 *   scope-streets.geojson    the 110th St centerline (NYC Street Centerline inkn-q76z), bounds.mjs
 *                            fetchScopeStreets(); dataset id and fields in bounds.mjs's header.
 *   streets.geojson          Manhattan's constructed streets + highways (inkn-q76z, lane C2): street lights
 *                            and car-light runs, streets.mjs fetchStreets(); fields in streets.mjs's header.
 *
 * Retired by lane C1: the outer boroughs + Staten Island as rendered scenery (city.bin, boroughs.json,
 * subway.json are cropped to Manhattan south of 110th St; decision 46).
 */
import { mkdir, writeFile } from "fs/promises"
import { execSync } from "child_process"
import path from "path"
import { fetchScopeStreets } from "./bounds.mjs"
import { fetchStreets } from "./streets.mjs"

// The haze source query (v1 part 5 + lane SI's outer-borough rules; outer.mjs until lane C1).
// Borough codes = base_bbl's first digit (2 Bronx, 3 Brooklyn, 4 Queens, 5 Staten Island).
const HAZE_BOROUGHS = [2, 3, 4, 5]
const HAZE_MIN_HEIGHT_M = 30          // towers ≥ 30 m everywhere
const HAZE_BOX_MIN_HEIGHT_M = 20      // ≥ 20 m inside the full-detail boxes
// Downtown Brooklyn: 40.680–40.705 N, −74.005…−73.970 (the Brooklyn Bridge Park piers whole);
// Long Island City: 40.735–40.757 N, −73.965…−73.925 (Hunters Point South at −73.9615…−73.9604).
const HAZE_BOXES = [
  { name: "Downtown Brooklyn", borough: 3, south: 40.68, north: 40.705, west: -74.005, east: -73.97 },
  { name: "Long Island City", borough: 4, south: 40.735, north: 40.757, west: -73.965, east: -73.925 },
]

const ROOT = new URL("../../", import.meta.url).pathname
const RAW = path.join(ROOT, "data-raw")
await mkdir(RAW, { recursive: true })

const SOURCES = ["buildings", "haze", "boroughs", "gtfs", "scope", "streets"]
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

if (only.includes("haze")) {
  // Feet thresholds rounded DOWN (98 ft < 30 m, 65 ft < 20 m): the same server-side superset as part 5.
  const ft = (m) => Math.floor(m / 0.3048)
  const borough = HAZE_BOROUGHS.map(b => `starts_with(base_bbl,'${b}')`).join(" OR ")
  // within_box(col, top-left lat, top-left lon, bottom-right lat, bottom-right lon)
  const inBox = (b) => `within_box(the_geom, ${b.north}, ${b.west}, ${b.south}, ${b.east})`
  const boxes = HAZE_BOXES.map(b =>
    `(starts_with(base_bbl,'${b.borough}') AND ${inBox(b)} AND height_roof >= ${ft(HAZE_BOX_MIN_HEIGHT_M)})`).join(" OR ")
  await downloadPaged({
    where: `(${borough}) AND (height_roof >= ${ft(HAZE_MIN_HEIGHT_M)} OR ${boxes})`,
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
if (only.includes("scope")) await fetchScopeStreets()
if (only.includes("streets")) await fetchStreets()
console.log("Done. Run build-city.mjs, build-subway.mjs, build-boroughs.mjs next.")
