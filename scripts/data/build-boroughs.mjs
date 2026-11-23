#!/usr/bin/env node
/**
 * build-boroughs.mjs
 * Input:  data-raw/boroughs.geojson, data-raw/scope-streets.geojson (through bounds.mjs buildScope())
 * Output: apps/web/public/data/boroughs.json   the land the planes draw (Boroughs.tsx) and size from
 *                                             (City.tsx landRect)
 *         apps/web/public/data/bounds.json     ScopeBounds (bounds.mjs writeBounds(); written here too,
 *                                             so the existing `npm run data` line keeps it fresh)
 * Dataset: NYC Open Data Borough Boundaries ID: gthc-hcne (fetch.mjs). Fields as downloaded (checked
 *   2026-11-22, lane SI): borocode ("1".."5", text), boroname, shape_area, shape_leng; every geometry is
 *   a MultiPolygon. The old capitalised names stay as a fallback.
 *
 * Scope (city final run, decision 1; lane C1, Nov 22): only the rendered scope is land now: ONE ring,
 *   Manhattan (borocode "1") main island south of the 110th St centerline, exactly bounds.json's clip
 *   (4 m coast, 0.1 m rounding; no further simplification, so the land tint and the buildings' clip
 *   are the same polygon). The other four boroughs, Manhattan north of 110th and the other islands
 *   (lane SI's 5-borough land, 50 m rings) are gone; beyond the edge is the haze (haze.mjs).
 *   Output keeps BoroughData's shape: { boroughs: [{ id: "1", name, rings: [ring] }] }, ring open.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import path from "path"
import { buildScope, writeBounds } from "./bounds.mjs"
const ROOT = new URL("../../", import.meta.url).pathname
const raw = JSON.parse(await readFile(path.join(ROOT, "data-raw/boroughs.geojson"), "utf8"))
const f = raw.features.find(f => String(f.properties.borocode || f.properties.BoroCode) === "1")
if (!f) { console.error("no Manhattan (borocode 1) in data-raw/boroughs.geojson"); process.exit(1) }
const name = f.properties.boroname || f.properties.BoroName || f.properties.boro_name
const scope = await buildScope()
const boroughs = [{ id: "1", name, rings: [scope.bounds.clip] }]
const out = path.join(ROOT, "apps/web/public/data")
await mkdir(out, { recursive: true })
const json = JSON.stringify({ boroughs })
await writeFile(path.join(out, "boroughs.json"), json)
console.log(`Wrote 1 borough (${name}, the scope: ${scope.bounds.clip.length} vertices), ${(json.length / 1024).toFixed(1)} KB`)
await writeBounds()
