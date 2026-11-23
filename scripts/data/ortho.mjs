#!/usr/bin/env node
/**
 * ortho.mjs — the day ground (lane R2, REALISM RUN): NYC's own orthoimagery → apps/web/public/ortho/
 *
 *   node scripts/data/ortho.mjs            # verify the dataset live, download (resumable), build the tiles
 *   node scripts/data/ortho.mjs --fetch    # only verify + download into data-raw/ortho/
 *   node scripts/data/ortho.mjs --build    # only build the tiles from data-raw/ortho/ (no network)
 *   node scripts/data/ortho.mjs --textures # the day facade textures + environment map (Poly Haven) only
 *
 * Not part of `npm run data` (a 3 GB download, run by hand like build-landmask.py). Its output is
 * committed; build-city.mjs samples the roof colours from the committed z17 tiles (no network, no raw).
 * Builds and the app never hit the network for this: the tiles are static files under public/.
 *
 * ── Source (verified LIVE 2026-11-22/23 by lane R2, decision 66: ONE official NYC/NYS imagery host) ──
 *   Host      data.cityofnewyork.us (NYC Open Data, the host fetch.mjs already uses for the footprints)
 *   Dataset   "2018 Orthoimagery Manhattan", ID hxws-3mbm (/api/views/hxws-3mbm.json: attribution
 *             "Office of Technology and Innovation (OTI)", provenance "official", blobFilename
 *             2018_Manhattan_Orthoimagery_jp2.zip, blobFileSize 3,067,528,156 bytes, made public
 *             2019-03-18). Download: /download/hxws-3mbm/application/zip (302 → /api/views/hxws-3mbm/files/…).
 *   Product   NYC 2018 orthoimagery (NYC OTI GIS; github.com/CityOfNewYork/nyc-geo-metadata
 *             Metadata/Metadata_AerialImagery.md): flown April 14 – May 2, 2018 (all five boroughs),
 *             6-inch (0.5 ft) pixels, full TRUE orthoimagery (building lean removed, so roofs sit on
 *             their footprints) with colour infrared; collected in NY State Plane Long Island,
 *             NAD83, US survey feet (EPSG:2263). The same imagery maps.nyc.gov's 2018 photo tile layer
 *             was built from.
 *   Licence   CC BY 4.0. maps.nyc.gov/tiles: "Each of these map tile sets are © City of New York,
 *             licensed for reuse under the Creative Commons Attribution (CC BY 4.0)"; the dataset's
 *             metadata (nyc-geo-metadata, above): Use Limitations "CC BY 4.0", Access Rights "Public".
 *             Free to use, adapt and redistribute WITH ATTRIBUTION: "Orthoimagery © City of New York
 *             (OTI), 2018, CC BY 4.0" (written into index.json and public/ortho/README.md; the site's
 *             credits must carry it, see docs/handoffs/r2-to-i.md).
 *   Not used  maps.nyc.gov's XYZ photo tiles (now return a "Map Tile Service has moved" tile; the new
 *             home api-portal.nyc.gov needs a subscription key), NYS ITS orthos.its.ny.gov (its licence
 *             field is only an "as is" disclaimer, no use grant), and never Google / Mapbox / Bing.
 *
 * ── Day textures (--textures; Poly Haven, CC0) ──────────────────────────────────────────────────────
 *   Host      polyhaven.com: api.polyhaven.com/info|files/<id> (verified live 2026-11-23) and its download
 *             CDN dl.polyhaven.org. Licence (polyhaven.com/license, verified 2026-11-23): "Our assets are
 *             all licensed as CC0, which is effectively Public Domain" — "You do not need to give credit",
 *             "You can use our assets for any purpose", "You can redistribute them".
 *   TEXTURES below: each id's 1k diffuse JPG → apps/web/public/textures/<file>.webp (512 px, q 82);
 *   the HDRI's 1k .hdr is box-downsampled to 256 × 128 (flat RGBE; three's HDRLoader reads it). Sizes are printed and checked
 *   against ASSET_BUDGET.texturesMB (12 MB). ambientCG (CC0 too) has facade-with-window textures, but its
 *   downloads redirect to acg-download.struffelproductions.com, a host outside this run's allowlist, so
 *   the window grid is procedural (scene/day/buildingsDay.ts) and only the wall materials come from here.
 *
 * ── Output ──────────────────────────────────────────────────────────────────────────────────────
 *   apps/web/public/ortho/{z}/{x}/{y}.webp   Web Mercator XYZ tiles (the OSM/Google scheme, 256 px),
 *                                             z14–z16 over the scope + ORTHO_MARGIN_M, z17 only on
 *                                             tiles that touch the scope (+ Z17_PAD_M); where the
 *                                             imagery has no data the pixels are transparent-free
 *                                             (filled with the nearest valid colour is NOT done:
 *                                             the tile is simply left out, see index.json `tiles`).
 *   apps/web/public/ortho/index.json          { version, attribution, licence, source, tileSize, zooms:
 *                                             { z: { x0, y0, cols, rows, mask (base64 bitset of the
 *                                             tiles that exist, row-major) } }, bytes }
 *   Budget: ASSET_BUDGET.orthoMB (30 MB committed); the script fails above it.
 *
 * The raster work (JPEG 2000 decoding at reduced resolution, State Plane → Web Mercator resampling,
 * webp encoding) is ortho_tiles.py: Python 3 + numpy + Pillow (Pillow's bundled OpenJPEG decodes the
 * JP2s; checked with PIL.features.check("jpg_2000")). Built with Python 3.14, numpy 2.5.3, Pillow 12.3.
 */
import { createWriteStream, existsSync, statSync } from "fs"
import { mkdir, readFile } from "fs/promises"
import { createHash } from "crypto"
import { spawnSync } from "child_process"
import path from "path"
import { Readable } from "stream"
import { pipeline } from "stream/promises"

const ROOT = new URL("../../", import.meta.url).pathname
export const ORTHO_RAW = path.join(ROOT, "data-raw/ortho")
export const ORTHO_OUT = path.join(ROOT, "apps/web/public/ortho")
const DATASET = "hxws-3mbm"
const HOST = "https://data.cityofnewyork.us"
const EXPECT = { name: "2018 Orthoimagery Manhattan", blobFilename: "2018_Manhattan_Orthoimagery_jp2.zip", attribution: "Office of Technology and Innovation (OTI)" }
export const ZIP = path.join(ORTHO_RAW, EXPECT.blobFilename)

const args = new Set(process.argv.slice(2))
const doTextures = args.has("--textures")
const doFetch = !args.has("--build") && !doTextures
const doBuild = !args.has("--fetch") && !doTextures

// Poly Haven assets for the day facades (scene/day/buildingsDay.ts) and the glass reflections.
export const TEXTURES_OUT = path.join(ROOT, "apps/web/public/textures")
export const TEXTURES = [
  { id: "exterior_wall_cladding_02", map: "Diffuse", out: "brick.webp", role: "brick facades (red-brown brick)" },
  { id: "large_sandstone_blocks", map: "Diffuse", out: "stone.webp", role: "stone / limestone facades (beige)" },
  { id: "rectangular_facade_tiles_02", map: "Diffuse", out: "panel.webp", role: "post-war panel / spandrel facades (light concrete)" },
  { id: "canary_wharf", map: "hdri", format: "hdr", out: "env-canary-wharf-256.hdr", role: "environment map (glass reflections), box-downsampled 1k → 256 × 128" },
]

// ASSET_BUDGET from the frozen constants (packages/city/src/constants.ts), read as text.
async function assetBudget() {
  const consts = await readFile(path.join(ROOT, "packages/city/src/constants.ts"), "utf8")
  const m = /ASSET_BUDGET\s*=\s*\{\s*orthoMB:\s*([\d.]+),\s*texturesMB:\s*([\d.]+)/.exec(consts)
  if (!m) { console.error("ASSET_BUDGET not found in constants.ts"); process.exit(1) }
  return { orthoMB: Number(m[1]), texturesMB: Number(m[2]) }
}

async function verifyDataset() {
  const res = await fetch(`${HOST}/api/views/${DATASET}.json`)
  if (!res.ok) throw new Error(`${DATASET} metadata: ${res.status}`)
  const v = await res.json()
  for (const [k, want] of Object.entries(EXPECT)) {
    if (v[k] !== want) throw new Error(`${DATASET}.${k} is ${JSON.stringify(v[k])}, expected ${JSON.stringify(want)}: re-verify the dataset`)
  }
  console.log(`  ✓ ${DATASET}: "${v.name}", ${v.attribution}, ${v.blobFilename} ${(v.blobFileSize / 1e9).toFixed(2)} GB, public since ${new Date(v.publicationDate * 1000).toISOString().slice(0, 10)}`)
  return v.blobFileSize
}

// Resumable download (Range) straight to disk: the zip is ~3 GB.
async function download(size) {
  await mkdir(ORTHO_RAW, { recursive: true })
  for (let attempt = 1; attempt <= 6; attempt++) {
    const have = existsSync(ZIP) ? statSync(ZIP).size : 0
    if (have === size) { console.log(`  ✓ ${path.relative(ROOT, ZIP)} complete (${have} bytes)`); return }
    if (have > size) throw new Error(`${ZIP} is larger than the published size: delete it and re-run`)
    console.log(`  downloading ${EXPECT.blobFilename} from byte ${have} (attempt ${attempt})`)
    try {
      const res = await fetch(`${HOST}/download/${DATASET}/application/zip`, { headers: have ? { Range: `bytes=${have}-` } : {} })
      if (!(res.ok || res.status === 206)) throw new Error(`${res.status} ${res.statusText}`)
      if (have && res.status !== 206) throw new Error("server ignored the Range header")
      let got = have, last = Date.now()
      const body = Readable.fromWeb(res.body)
      body.on("data", c => {
        got += c.length
        if (Date.now() - last > 15000) { last = Date.now(); console.log(`    ${(got / 1e9).toFixed(2)} / ${(size / 1e9).toFixed(2)} GB`) }
      })
      await pipeline(body, createWriteStream(ZIP, { flags: have ? "a" : "w" }))
    } catch (e) {
      console.log(`    interrupted: ${e.message}`)
      await new Promise(r => setTimeout(r, 3000 * attempt))
    }
  }
  const have = existsSync(ZIP) ? statSync(ZIP).size : 0
  if (have !== size) throw new Error(`download incomplete: ${have} of ${size} bytes (re-run to resume)`)
}

if (doFetch) {
  console.log("ortho: verifying the dataset (data.cityofnewyork.us)")
  const size = await verifyDataset()
  await download(size)
  // The Brooklyn / Queens / Bronx shores around the scope: only the needed JP2 members, by HTTP Range.
  console.log("ortho: fetching the outer-borough tiles near the scope (ortho_tiles.py surround)")
  const r = spawnSync("python3", ["-I", "-u", path.join(ROOT, "scripts/data/ortho_tiles.py"), "surround", "--bounds", path.join(ROOT, "apps/web/public/data/bounds.json"), "--out", path.join(ORTHO_RAW, "surround")], { stdio: "inherit" })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

if (doBuild) {
  if (!existsSync(ZIP)) { console.error(`${path.relative(ROOT, ZIP)} missing: run node scripts/data/ortho.mjs --fetch`); process.exit(1) }
  const r = spawnSync("python3", ["-I", "-u", path.join(ROOT, "scripts/data/ortho_tiles.py"), "tiles", "--zip", ZIP, "--out", ORTHO_OUT, "--bounds", path.join(ROOT, "apps/web/public/data/bounds.json"), "--surround", path.join(ORTHO_RAW, "surround")], { stdio: "inherit" })
  if (r.status !== 0) process.exit(r.status ?? 1)
  const index = JSON.parse(await readFile(path.join(ORTHO_OUT, "index.json"), "utf8"))
  const ASSET_BUDGET = await assetBudget()
  const mb = index.bytes / 1e6
  console.log(`ortho: ${index.count} tiles, ${mb.toFixed(2)} MB (budget ${ASSET_BUDGET.orthoMB} MB)`)
  if (mb > ASSET_BUDGET.orthoMB) { console.error(`ortho tiles are over ASSET_BUDGET.orthoMB`); process.exit(1) }
}

if (doTextures) {
  const raw = path.join(ROOT, "data-raw/textures")
  await mkdir(raw, { recursive: true })
  await mkdir(TEXTURES_OUT, { recursive: true })
  let total = 0
  for (const t of TEXTURES) {
    const info = await (await fetch(`https://api.polyhaven.com/info/${t.id}`)).json()
    if (!info?.name) throw new Error(`Poly Haven asset ${t.id} not found`)
    const files = await (await fetch(`https://api.polyhaven.com/files/${t.id}`)).json()
    const fmt = t.format ?? "jpg"
    const entry = files?.[t.map]?.["1k"]?.[fmt]
    if (!entry?.url?.startsWith("https://dl.polyhaven.org/")) throw new Error(`${t.id}: no 1k ${fmt} ${t.map} on dl.polyhaven.org`)
    const src = path.join(raw, path.basename(entry.url))
    if (!existsSync(src) || statSync(src).size !== entry.size) {
      const res = await fetch(entry.url)
      if (!res.ok) throw new Error(`${entry.url}: ${res.status}`)
      await pipeline(Readable.fromWeb(res.body), createWriteStream(src))
    }
    const md5 = createHash("md5").update(await readFile(src)).digest("hex")
    if (entry.md5 && md5 !== entry.md5) throw new Error(`${src}: md5 ${md5} ≠ ${entry.md5}`)
    const dest = path.join(TEXTURES_OUT, t.out)
    if (fmt === "hdr") {
      // 256 × 128 is plenty for blurry glass reflections, and three's PMREM of it is ~16× cheaper than of
      // the 1k original (a long task on phones and in Lighthouse's software GL).
      const r = spawnSync("python3", ["-I", path.join(ROOT, "scripts/data/ortho_tiles.py"), "hdr", "--src", src, "--out", dest, "--width", "256"], { stdio: "inherit" })
      if (r.status !== 0) process.exit(r.status ?? 1)
    } else {
      const r = spawnSync("python3", ["-I", path.join(ROOT, "scripts/data/ortho_tiles.py"), "texture", "--src", src, "--out", dest, "--size", "512"], { stdio: "inherit" })
      if (r.status !== 0) process.exit(r.status ?? 1)
    }
    const bytes = statSync(dest).size
    total += bytes
    console.log(`  ✓ ${t.out.padEnd(26)} ${(bytes / 1024).toFixed(0).padStart(5)} KB  ← Poly Haven "${info.name}" (${t.id}, ${Object.keys(info.authors ?? {}).join(", ")}; CC0) ${t.role}`)
  }
  const ASSET_BUDGET = await assetBudget()
  console.log(`textures: ${(total / 1e6).toFixed(2)} MB (budget ${ASSET_BUDGET.texturesMB} MB)`)
  if (total / 1e6 > ASSET_BUDGET.texturesMB) { console.error("textures are over ASSET_BUDGET.texturesMB"); process.exit(1) }
}
