#!/usr/bin/env node
/**
 * bounds.mjs — the rendered SCOPE (city final run, decision 1; lane C1): Manhattan from the Battery
 * to 110th St (the top of Central Park) → apps/web/public/data/bounds.json (ScopeBounds, types.ts).
 *
 *   node scripts/data/bounds.mjs           # build from data-raw/ (fetches the street file if missing)
 *   node scripts/data/bounds.mjs --fetch   # re-download data-raw/scope-streets.geojson first
 *
 * Every data step that crops to the scope (build-city, build-subway, build-boroughs, check-orientation)
 * calls buildScope() itself, so the steps don't depend on their order; build-boroughs.mjs also writes
 * bounds.json (so the existing `npm run data` line keeps it fresh), and check-orientation.mjs fails if
 * the committed bounds.json differs from a fresh build.
 *
 * ── Datasets ──────────────────────────────────────────────────────────────────────────────────────
 *   Borough Boundaries        ID: gthc-hcne  data-raw/boroughs.geojson (fetch.mjs). Manhattan = borocode
 *     "1"; its MAIN ISLAND only (the largest polygon, zones.mjs loadManhattan), with the same 4 m
 *     Douglas–Peucker coast as the zones (zones.mjs COAST_TOL), so every zone sits inside the clip.
 *     Roosevelt, Governors, Randalls/Wards, Liberty, Ellis and U Thant islands are outside the scope.
 *   NYC Street Centerline     ID: inkn-q76z  (CSCL, name "Centerline", attribution Office of Technology
 *     and Innovation (OTI); fields re-verified LIVE 2026-11-22 from /api/views/inkn-q76z.json, rows
 *     updated 2026-11-21: the_geom multiline, stname_label text, boroughcode text, rw_type number,
 *     physicalid number; --fetch re-checks them). Download: boroughcode = '1' AND stname_label IN
 *     ('CATHEDRAL PKWY', 'CENTRAL PARK N', 'E 110 ST'), ordered by stname_label, physicalid
 *     (23 segments on 2026-11-22: 8 + 5 + 10, all rw_type 1) → data-raw/scope-streets.geojson.
 *     zones-streets.geojson (zones.mjs) holds only CATHEDRAL PKWY of these, so the scope keeps its own
 *     file; zones.json is untouched.
 *
 * ── The 110th St line ─────────────────────────────────────────────────────────────────────────────
 *   W 110th St is signed Cathedral Pkwy (Riverside Dr → Frederick Douglass Circle at CPW), then
 *   Central Park North (→ Duke Ellington Circle at 5th Ave), then E 110th St (→ the FDR Dr). The line
 *   is zones.mjs's street-graph shortest path (streetLine) between hints at its two ends; the
 *   circles (≈ 54 m at Frederick Douglass, ≈ 87 m at Duke Ellington, no CSCL segment with these
 *   labels across them) are joined straight, like every zone edge. The west hint is zones.mjs's n110
 *   hint (Riverside Dr, where the straight part ends; the CSCL line then curls north along it), so the
 *   Cathedral Pkwy stretch is the SAME line as the Interests zone's north edge (check-orientation
 *   checks it). Both ends run straight on into the rivers (zones.mjs halfPlane), and the clip is
 *   Manhattan − everything north of that line.
 *
 * ── Output (ScopeBounds, packages/city/src/types.ts) ──────────────────────────────────────────────
 *   { clip: [x, z][]  open ring, the scope polygon (one piece), coordinates rounded to 0.1 m;
 *     north: [[x, z], [x, z]]  the 110th St edge's two ends where it meets the Hudson (west) and the
 *            East River (east) shores: the westmost and eastmost clip vertices on the line;
 *     bbox: { minX, maxX, minZ, maxZ } of clip }
 *   Shared projection (projection.mjs): 1 unit = 1 m, north = −z.
 */
import { readFile, writeFile, mkdir } from "fs/promises"
import { existsSync } from "fs"
import path from "path"
import { pathToFileURL } from "url"
import polygonClipping from "polygon-clipping"
import {
  loadManhattan, simplifyRing, streetLine, halfPlane, extended, close, open, ringArea, pointInRing,
  verifyFields, getJson, COAST_TOL, BOUNDARIES, CENTERLINE_ID, CENTERLINE_FIELDS,
} from "./zones.mjs"

const ROOT = new URL("../../", import.meta.url).pathname
export const SCOPE_RAW = path.join(ROOT, "data-raw/scope-streets.geojson")
export const BOUNDS_OUT = path.join(ROOT, "apps/web/public/data/bounds.json")

export const SCOPE_LINE = {
  side: "north",
  labels: ["CATHEDRAL PKWY", "CENTRAL PARK N", "E 110 ST"],
  from: BOUNDARIES.n110.from,          // Riverside Dr (zones.mjs n110)
  to: [40.7913, -73.9361],             // E 110th St's east end at the FDR Dr (CSCL physicalid 187695)
  raw: SCOPE_RAW,
}
const MIN_PIECE_M2 = 200 // a piece of the main island this small (a pier tip cut by the line) is dropped
const r1 = (v) => Math.round(v * 10) / 10

export async function fetchScopeStreets() {
  await verifyFields(CENTERLINE_ID, CENTERLINE_FIELDS)
  const q = new URLSearchParams({
    $select: "the_geom, stname_label, boroughcode, rw_type, physicalid",
    $where: `boroughcode = '1' AND stname_label IN (${SCOPE_LINE.labels.map(l => `'${l}'`).join(", ")})`,
    $order: "stname_label, physicalid",
    $limit: "50000",
  })
  const streets = await getJson(`https://data.cityofnewyork.us/resource/${CENTERLINE_ID}.geojson?${q}`)
  if (!Array.isArray(streets.features) || !streets.features.length) throw new Error("no 110th St centerline features")
  await mkdir(path.dirname(SCOPE_RAW), { recursive: true })
  await writeFile(SCOPE_RAW, JSON.stringify(streets))
  console.log(`  saved ${streets.features.length} centerline segments → ${path.relative(ROOT, SCOPE_RAW)}`)
}

function distToPolyline(x, z, line) {
  let d = Infinity
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i]
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
    d = Math.min(d, Math.hypot(x - (ax + t * dx), z - (az + t * dz)))
  }
  return d
}

let cached = null
/** The scope, built from data-raw (deterministic; memoised per process). */
export async function buildScope() {
  if (cached) return cached
  if (!existsSync(SCOPE_RAW)) throw new Error(`${path.relative(ROOT, SCOPE_RAW)} missing: run node scripts/data/bounds.mjs --fetch (or fetch.mjs --only scope)`)
  const streets = JSON.parse(await readFile(SCOPE_RAW, "utf8")).features
  const man = await loadManhattan()
  const coast = simplifyRing(man.ring, COAST_TOL)
  const s = streetLine(streets, SCOPE_LINE, "scope 110th St")
  const north = halfPlane(s.line, "north")
  const south = polygonClipping.difference([[close(coast)]], [north])
  const pieces = south.map(p => ({ ring: open(p[0]), holes: p.length - 1, area: Math.abs(ringArea(p[0])) })).sort((a, b) => b.area - a.area)
  if (!pieces.length) throw new Error("the scope is empty")
  const main = pieces[0]
  if (main.holes) throw new Error(`the scope has ${main.holes} hole(s); expected none (zones.mjs drops the island's one hole)`)
  const dropped = pieces.slice(1)
  const big = dropped.filter(p => p.area >= MIN_PIECE_M2)
  if (big.length) throw new Error(`the 110th St line cuts off ${big.length} piece(s) ≥ ${MIN_PIECE_M2} m² south of it: ${big.map(p => p.area.toFixed(0) + " m²").join(", ")}`)

  const clip = main.ring.map(([x, z]) => [r1(x), r1(z)])
  // The north edge: clip vertices on the (extended) line; its ends are the westmost and eastmost.
  const ext = extended(s.line)
  const onLine = clip.filter(([x, z]) => distToPolyline(x, z, ext) < 0.2)
  if (onLine.length < 2) throw new Error("the clip has no 110th St edge")
  const west = onLine.reduce((a, b) => (b[0] < a[0] ? b : a)), east = onLine.reduce((a, b) => (b[0] > a[0] ? b : a))
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const [x, z] of clip) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z) }
  const bbox = { minX, maxX, minZ, maxZ }
  // bbox prefilter for point-in-clip tests
  const inside = (x, z) => x >= minX && x <= maxX && z >= minZ && z <= maxZ && pointInRing(x, z, clip)
  cached = {
    bounds: { clip, north: [west, east], bbox },
    inside,
    northOf: (x, z) => pointInRing(x, z, north[0]),   // north of the 110th St line (land or water)
    onIsland: (x, z) => pointInRing(x, z, coast),     // on Manhattan's main island (4 m coast)
    line: s.line, ext, coast,
    info: { segments: s.segments, joins: s.joins, lengthM: s.lengthM, linePts: s.line.length, coastPts: coast.length, edgePts: onLine.length, droppedPieces: dropped.length, droppedM2: dropped.reduce((a, p) => a + p.area, 0), areaM2: main.area },
  }
  return cached
}

/** Writes bounds.json; returns the JSON text. */
export async function writeBounds({ log = console.log } = {}) {
  const sc = await buildScope()
  const json = JSON.stringify(sc.bounds)
  await mkdir(path.dirname(BOUNDS_OUT), { recursive: true })
  await writeFile(BOUNDS_OUT, json)
  const i = sc.info, [w, e] = sc.bounds.north
  log(`Wrote ${path.relative(ROOT, BOUNDS_OUT)}: ${sc.bounds.clip.length} clip vertices, ${(json.length / 1024).toFixed(1)} KB, ${(i.areaM2 / 1e6).toFixed(2)} km²`)
  log(`  110th St line: ${i.segments} CSCL segments, ${i.joins} straight joins (the two circles), path ${i.lengthM.toFixed(0)} m → ${i.linePts} pts; edge ${w.join(", ")} → ${e.join(", ")} (${Math.hypot(e[0] - w[0], e[1] - w[1]).toFixed(0)} m)`)
  log(`  bbox x ${sc.bounds.bbox.minX}…${sc.bounds.bbox.maxX}, z ${sc.bounds.bbox.minZ}…${sc.bounds.bbox.maxZ}; ${i.droppedPieces} sliver(s) north of the cut dropped (${i.droppedM2.toFixed(0)} m²)`)
  return json
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    if (process.argv.includes("--fetch") || !existsSync(SCOPE_RAW)) { console.log("Fetching the 110th St centerline (NYC Open Data inkn-q76z)"); await fetchScopeStreets() }
    await writeBounds()
  } catch (e) { console.error(`bounds.mjs failed: ${e.message}`); process.exit(1) }
}
