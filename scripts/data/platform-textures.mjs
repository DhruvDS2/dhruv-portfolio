#!/usr/bin/env node
/**
 * platform-textures.mjs: the CC0 PBR textures of the station platform (REALISM RUN, lane R3; decision 66)
 *   → apps/web/public/textures/platform/*.webp + SOURCES.md
 *
 *   node scripts/data/platform-textures.mjs           # build from data-raw/textures/ (downloads what's missing)
 *   node scripts/data/platform-textures.mjs --fetch   # re-download every source zip first
 *
 * Source: ambientCG (https://ambientcg.com), every asset CC0 1.0 Universal (public domain; ambientCG's licence page,
 * checked 2026-11-22: "All assets are provided under the Creative Commons CC0 1.0 Universal License"). Each asset is
 * looked up through ambientCG's own API (api/v2/full_json?id=…) and downloaded from the 1K-JPG zip it lists
 * (ambientcg.com/get?file=… redirects to ambientCG's download CDN, acg-download.struffelproductions.com). Zips land in
 * data-raw/textures/ (gitignored); only the converted webp files are committed.
 *
 * Maps (ambientCG naming: <id>_1K-JPG_<Map>.jpg; NormalGL = OpenGL convention, what three.js expects):
 *   Tiles010        white glazed subway tile, running bond      Color, NormalGL, Roughness   walls
 *   Concrete047A    worn concrete                               Color, NormalGL, Roughness   floor, stairs, ceiling
 *   Gravel024       dark gravel                                 Color, NormalGL, Roughness   track-bed ballast
 *   PaintedMetal006 painted steel (relief only)                 NormalGL, Roughness          columns (colour is ours)
 * Output: webp (sharp), sizes per map below; budget for the lane ≤ 6 MB (ASSET_BUDGET.texturesMB = 12 for the run).
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "fs"
import { execSync } from "child_process"
import path from "path"
import sharp from "sharp"

const ROOT = new URL("../../", import.meta.url).pathname
const RAW = path.join(ROOT, "data-raw/textures")
const OUT = path.join(ROOT, "apps/web/public/textures/platform")
const FETCH = process.argv.includes("--fetch")
const BUDGET_MB = 6

// [asset, map, output name, size px, webp quality]
const ASSETS = {
  Tiles010: [["Color", "tile_color", 1024, 82], ["NormalGL", "tile_normal", 1024, 88], ["Roughness", "tile_rough", 512, 80]],
  Concrete047A: [["Color", "concrete_color", 1024, 78], ["NormalGL", "concrete_normal", 512, 85], ["Roughness", "concrete_rough", 512, 78]],
  Gravel024: [["Color", "ballast_color", 1024, 78], ["NormalGL", "ballast_normal", 1024, 82], ["Roughness", "ballast_rough", 512, 75]],
  PaintedMetal006: [["NormalGL", "steel_normal", 512, 85], ["Roughness", "steel_rough", 512, 78]],
}

async function download(id) {
  const meta = await (await fetch(`https://ambientcg.com/api/v2/full_json?id=${id}&include=downloadData`)).json()
  const asset = meta.foundAssets?.[0]
  if (!asset || asset.assetId !== id) throw new Error(`ambientCG: ${id} not found`)
  const dl = asset.downloadFolders.default.downloadFiletypeCategories.zip.downloads.find(d => d.attribute === "1K-JPG")
  if (!dl) throw new Error(`ambientCG: ${id} has no 1K-JPG zip`)
  const res = await fetch(dl.downloadLink)
  if (!res.ok) throw new Error(`ambientCG: ${id} download HTTP ${res.status}`)
  const zip = path.join(RAW, `${id}_1K-JPG.zip`)
  writeFileSync(zip, Buffer.from(await res.arrayBuffer()))
  const dir = path.join(RAW, id)
  mkdirSync(dir, { recursive: true })
  execSync(`unzip -o -q "${zip}" -d "${dir}"`)
  console.log(`  ${id}: ${(statSync(zip).size / 1e6).toFixed(1)} MB zip (${dl.downloadLink})`)
}

mkdirSync(RAW, { recursive: true })
mkdirSync(OUT, { recursive: true })
const rows = []
let total = 0
for (const [id, maps] of Object.entries(ASSETS)) {
  if (FETCH || !existsSync(path.join(RAW, id))) await download(id)
  const files = readdirSync(path.join(RAW, id))
  for (const [map, name, size, quality] of maps) {
    const src = files.find(f => f === `${id}_1K-JPG_${map}.jpg`)
    if (!src) throw new Error(`${id}: no ${map} map in the zip (${files.join(", ")})`)
    const out = path.join(OUT, `${name}.webp`)
    let img = sharp(path.join(RAW, id, src)).resize(size, size)
    if (map === "Roughness") img = img.greyscale()
    await img.webp({ quality, effort: 6 }).toFile(out)
    const bytes = statSync(out).size
    total += bytes
    rows.push(`| ${name}.webp | ${id} | ${map} | ${size}² | ${(bytes / 1024).toFixed(0)} KB |`)
  }
}
// The station-sign font for troika (it needs a .ttf/.otf/.woff URL, else it fetches one from a CDN): Inter Tight
// Bold (DESIGN.md's display face), latin subset, from the @fontsource/inter-tight dependency (OFL-1.1).
const FONT_SRC = path.join(ROOT, "node_modules/@fontsource/inter-tight/files/inter-tight-latin-700-normal.woff")
const fontVersion = JSON.parse((await import("fs")).readFileSync(path.join(ROOT, "node_modules/@fontsource/inter-tight/package.json"), "utf8")).version
copyFileSync(FONT_SRC, path.join(OUT, "inter-tight-700.woff"))
copyFileSync(path.join(ROOT, "node_modules/@fontsource/inter-tight/LICENSE"), path.join(OUT, "OFL-inter-tight.txt"))
const fontBytes = statSync(path.join(OUT, "inter-tight-700.woff")).size
total += fontBytes

const md = `# Platform textures (lane R3)

Built by \`scripts/data/platform-textures.mjs\` from ambientCG 1K-JPG downloads (converted to webp with sharp).
Licence: **CC0 1.0 Universal** (public domain), every asset: https://ambientcg.com (licence: https://docs.ambientcg.com/license/).
Asset pages: ${Object.keys(ASSETS).map(id => `[${id}](https://ambientcg.com/view?id=${id})`).join(", ")}.

| File | ambientCG asset | Map | Size | Bytes |
|---|---|---|---|---|
${rows.join("\n")}

Font: \`inter-tight-700.woff\` (${(fontBytes / 1024).toFixed(0)} KB), Inter Tight Bold latin, copied from npm \`@fontsource/inter-tight@${fontVersion}\`
(\`files/inter-tight-latin-700-normal.woff\`); SIL Open Font License 1.1, \`OFL-inter-tight.txt\` (the package's LICENSE).
Used by troika for the station signs (a font URL keeps troika off its CDN fallback).

Total: ${(total / 1e6).toFixed(2)} MB (lane budget ${BUDGET_MB} MB of ASSET_BUDGET.texturesMB).
`
writeFileSync(path.join(OUT, "SOURCES.md"), md)
console.log(md)
if (total > BUDGET_MB * 1e6) { console.error(`over budget: ${(total / 1e6).toFixed(2)} MB > ${BUDGET_MB} MB`); process.exit(1) }
