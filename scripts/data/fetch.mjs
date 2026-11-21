#!/usr/bin/env node
/**
 * fetch.mjs — downloads raw data into data-raw/
 * Datasets verified 2026-11-20 (URLs re-verified live):
 *   NYC Building Footprints  ID: 5zhs-2jue (Socrata)  Height field: height_roof (feet)
 *     Pre-filtered to Manhattan via base_bbl like '1%' (~45K buildings, one request)
 *   NYC Borough Boundaries   ID: gthc-hcne (Socrata)  Name: BoroName  Code: BoroCode
 *   MTA GTFS subway static   https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip (~5.6 MB)
 *     routes.txt: route_id, route_color (hex no #)
 *     shapes.txt: shape_id, shape_pt_lat, shape_pt_lon, shape_pt_sequence
 *     trips.txt:  trip_id, route_id, shape_id
 *     stops.txt:  stop_id, stop_name, stop_lat, stop_lon, parent_station
 */
import { mkdir, writeFile } from "fs/promises"
import { execSync } from "child_process"
import path from "path"
const ROOT = new URL("../../", import.meta.url).pathname
const RAW = path.join(ROOT, "data-raw")
await mkdir(RAW, { recursive: true })

async function download(url, dest) {
  console.log(`Downloading ${url} → ${dest}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`)
  const buf = await res.arrayBuffer()
  await writeFile(dest, Buffer.from(buf))
  console.log(`  saved ${(buf.byteLength / 1e6).toFixed(1)} MB`)
}

// Manhattan buildings only (base_bbl starts with '1'); ~45K buildings fits in one 50K page
await download(
  "https://data.cityofnewyork.us/resource/5zhs-2jue.geojson?%24where=base_bbl%20like%20'1%25'&%24limit=50000",
  path.join(RAW, "buildings.geojson")
)
await download(
  "https://data.cityofnewyork.us/resource/gthc-hcne.geojson?%24limit=10",
  path.join(RAW, "boroughs.geojson")
)
await download(
  "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip",
  path.join(RAW, "gtfs.zip")
)
console.log("Extracting gtfs.zip → data-raw/gtfs/")
await mkdir(path.join(RAW, "gtfs"), { recursive: true })
execSync(`unzip -o "${path.join(RAW, "gtfs.zip")}" -d "${path.join(RAW, "gtfs")}"`, { stdio: "inherit" })
console.log("Done. Run build-city.mjs, build-subway.mjs, build-boroughs.mjs next.")
