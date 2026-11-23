/**
 * roofs.mjs — per-building ROOF colour + facade class for city.bin's ROOF chunk (lane R2, REALISM RUN).
 * Used by build-city.mjs (writes the chunk) and check-orientation.mjs (re-samples and compares).
 *
 * Roof colour: sampled from the committed orthoimagery (apps/web/public/ortho/17/{x}/{y}.webp, built by
 * ortho.mjs from NYC's 2018 6-inch TRUE orthoimagery, so roofs sit on their footprints) at the building's
 * oriented footprint: a SAMPLES × SAMPLES grid over the inner INNER fraction of the box (the centroid and
 * around it, clear of the parapet and the street) of samples with alpha ≥ 128. The photo was flown late
 * in the morning and Midtown's towers throw deep shadows over their neighbours' roofs; the scene draws its
 * own sun and shadows, so the sampling prefers the LIT part of a roof: the per-channel median of the
 * brighter half of the samples (by luminance), then a shadow compensation for roofs that are dark all
 * over (luminance L < SHADOW_L on 0–255: scaled to SHADOW_L − (SHADOW_L − L) × SHADOW_KEEP, gain ≤ 2.5,
 * hue kept). Both are processing choices on the real pixels, documented here, not invented colours.
 * Tiles are decoded with sharp (installed with Next; the same decoder each run, so the result is
 * deterministic and check-orientation can compare byte for byte). A record with no imagery under it
 * (none on 2026-11-23) gets NO_DATA_RGB and is counted.
 *
 * Facade class (the day material's wall type, scene/day/buildingsDay.ts): a stylisation rule from two real
 * footprint fields, construction_year (5zhs-2jue, a numeric string; missing on ~2% of Manhattan) and the
 * roof height, not a survey of materials:
 *   3 GLASS  built ≥ 1958 (Seagram) and ≥ 45 m, or built ≥ 1990 and ≥ 25 m: curtain-wall towers
 *   2 PANEL  built ≥ 1945, otherwise: post-war brick / precast panel, light
 *   1 STONE  built < 1945 and ≥ 40 m: pre-war towers and apartment houses (limestone, beige brick)
 *   0 BRICK  built < 1945 and < 40 m: walk-ups, tenements, rowhouses (red-brown brick)
 *   unknown year: ≥ 60 m → GLASS, else BRICK.
 */
import { readFile } from "fs/promises"
import { existsSync } from "fs"
import path from "path"
import { LON0, LAT0, K, cosLat } from "./projection.mjs"

export const FACADE = { brick: 0, stone: 1, panel: 2, glass: 3 }
export const ROOF_Z = 17
export const SAMPLES = 5
export const INNER = 0.6
export const NO_DATA_RGB = [128, 128, 128]
export const SHADOW_L = 100
export const SHADOW_KEEP = 0.45

export function facadeKind(constructionYear, hM) {
  const y = Number(constructionYear)
  if (!(y > 0)) return hM >= 60 ? FACADE.glass : FACADE.brick
  if ((y >= 1958 && hM >= 45) || (y >= 1990 && hM >= 25)) return FACADE.glass
  if (y >= 1945) return FACADE.panel
  return hM >= 40 ? FACADE.stone : FACADE.brick
}

const TILE = 256
function mercPx(lon, lat, z) {
  const n = TILE * 2 ** z
  const r = (lat * Math.PI) / 180
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n]
}

/**
 * records: [{ cx, cz, w, d, angle }] in city.bin order (scene metres; angle = three's rotation.y).
 * Returns { rgb: Uint8Array(count × 3), noData, tiles } or null when the ortho tiles aren't built.
 */
export async function sampleRoofs(records, orthoDir) {
  if (!existsSync(path.join(orthoDir, "index.json"))) return null
  let sharp
  try { sharp = (await import("sharp")).default } catch {
    throw new Error("roofs.mjs needs sharp (installed with next) to decode the ortho webp tiles")
  }
  const cache = new Map() // "x/y" → Uint8Array RGBA 256×256 | null
  async function tile(tx, ty) {
    const key = `${tx}/${ty}`
    if (cache.has(key)) return cache.get(key)
    const file = path.join(orthoDir, String(ROOF_Z), String(tx), `${ty}.webp`)
    let px = null
    if (existsSync(file)) {
      const { data, info } = await sharp(await readFile(file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      if (info.width === TILE && info.height === TILE && info.channels === 4) px = new Uint8Array(data.buffer, data.byteOffset, data.length)
    }
    cache.set(key, px)
    return px
  }
  const rgb = new Uint8Array(records.length * 3)
  let noData = 0
  const r = [], g = [], b = [], lum = []
  const med = (a) => { a.sort((p, q) => p - q); const n = a.length; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 }
  for (let i = 0; i < records.length; i++) {
    const { cx, cz, w, d, angle } = records[i]
    const c = Math.cos(angle), s = Math.sin(angle)
    r.length = g.length = b.length = lum.length = 0
    for (let a = 0; a < SAMPLES; a++) for (let k = 0; k < SAMPLES; k++) {
      const lu = ((a + 0.5) / SAMPLES - 0.5) * INNER * w
      const lv = ((k + 0.5) / SAMPLES - 0.5) * INNER * d
      // three's rotation.y = angle: local (x, z) → world (x·c + z·s, −x·s + z·c) (shaders/buildings.ts)
      const x = cx + lu * c + lv * s, z = cz - lu * s + lv * c
      const lon = x / (cosLat * K) + LON0, lat = LAT0 - z / K
      const [px, py] = mercPx(lon, lat, ROOF_Z)
      const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE)
      const t = await tile(tx, ty)
      if (!t) continue
      const o = ((Math.floor(py) - ty * TILE) * TILE + (Math.floor(px) - tx * TILE)) * 4
      if (t[o + 3] < 128) continue
      r.push(t[o]); g.push(t[o + 1]); b.push(t[o + 2])
      lum.push(0.2126 * t[o] + 0.7152 * t[o + 1] + 0.0722 * t[o + 2])
    }
    if (!r.length) { noData++; rgb.set(NO_DATA_RGB, i * 3); continue }
    // The brighter half of the samples (ties by sample order: deterministic).
    const idx = lum.map((l, k) => k).sort((p, q) => lum[q] - lum[p] || p - q).slice(0, Math.ceil(lum.length / 2))
    let R = med(idx.map(k => r[k])), G = med(idx.map(k => g[k])), B = med(idx.map(k => b[k]))
    const L = 0.2126 * R + 0.7152 * G + 0.0722 * B
    if (L < SHADOW_L) {
      const gain = Math.min(2.5, (SHADOW_L - (SHADOW_L - L) * SHADOW_KEEP) / Math.max(L, 1))
      R *= gain; G *= gain; B *= gain
    }
    rgb[i * 3] = Math.min(255, Math.round(R)); rgb[i * 3 + 1] = Math.min(255, Math.round(G)); rgb[i * 3 + 2] = Math.min(255, Math.round(B))
  }
  return { rgb, noData, tiles: [...cache.values()].filter(Boolean).length }
}

/** The ROOF chunk body: count × [r, g, b, facade class] (uint8). */
export function roofChunk(rgb, kinds) {
  const n = kinds.length
  const out = Buffer.alloc(n * 4)
  for (let i = 0; i < n; i++) {
    out[i * 4] = rgb[i * 3]; out[i * 4 + 1] = rgb[i * 3 + 1]; out[i * 4 + 2] = rgb[i * 3 + 2]; out[i * 4 + 3] = kinds[i]
  }
  return out
}
