#!/usr/bin/env node
/**
 * Lane R1 (REALISM RUN: city night) captures + perf probe, for the JUDGE. Runs against an already-running
 * production server (`npm run build -w @dhruv/web && npx next start -p <port>` in apps/web; never 3200).
 *
 *   node docs/screens/r1/probe.mjs <baseUrl> <outDir> <suite,suite,...> [--views a,b] [--vp desktop,mobile] [--extra "q=1"] [--tag x] [--wait ms]
 *
 * Suites (each writes <outDir>/<suite>[-tag].json, PNGs where noted):
 *   views    every VIEW below at 1440×900 (DPR 1) and 390×844 (DPR 2), dark: PNG at t = --wait (default 7 s),
 *            draw calls (median/max, WebGL draw calls on the page's canvases) and fps over the last 2 s
 *   travel   "/" → window.__travel.openZone("experience") (the real trip): fps + draw calls during it
 *   rm       reduced motion (Times Sq close-up): two frames 2.5 s apart must be pixel-identical
 *   round1   the JUDGE's round-1 list (docs/gates/judge/round-0.md on lane/judge, "R1 (night, dark)"): the overview
 *            (desktop + phone 390×844 @3, bloom on / ?bloom=0, each also with ?labels=0), the Times Sq and Wall St
 *            gate views, the six landmarks at zoom 6 (One WTC 4,420) with bloom on / off, Central Park and the
 *            Hudson piers; 7 s after __travel.ready(); per capture: draw calls, fps and the JUDGE's pixel
 *            statistics (luma mean / p95, share of px with L > 0.5, warm share of those) on a city crop.
 * Per-frame draw calls are counted by wrapping the WebGL draw entry points (as docs/screens/c2/probe.mjs).
 */
import { chromium } from "playwright"
import { mkdir, writeFile, readFile } from "node:fs/promises"
import path from "node:path"

const args = process.argv.slice(2)
const [BASE, OUT_ARG, SUITES_ARG = "views"] = args
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
if (!BASE || !OUT_ARG) { console.error("usage: probe.mjs <baseUrl> <outDir> <suites> [--views a,b] [--vp desktop,mobile] [--extra q] [--tag t]"); process.exit(1) }
const OUT = path.resolve(OUT_ARG)
await mkdir(OUT, { recursive: true })
const log = (...a) => console.log("[r1]", ...a)
const EXTRA = opt("--extra", "")
const TAG = opt("--tag", "")
const WAIT = Number(opt("--wait", "7000"))
const VPS = opt("--vp", "desktop,mobile").split(",")

const VP = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  phone3: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
}
// The JUDGE's round-1 views (round-0.md): [file name, ?cam, extra flags, viewports].
const ROUND1 = [
  ["overview", "", "", ["desktop", "phone3"]],
  ["overview-bloom0", "", "bloom=0", ["desktop", "phone3"]],
  ["overview-nolabels", "", "labels=0", ["desktop", "phone3"]],
  ["overview-bloom0-nolabels", "", "bloom=0&labels=0", ["desktop", "phone3"]],
  ["times-sq", "cam=-73.9855,40.7580,5", "", ["desktop"]],
  ["times-sq-nolabels", "cam=-73.9855,40.7580,5", "labels=0", ["desktop"]],
  ["wall-st", "cam=-74.0091,40.7068,5", "", ["desktop"]],
  ["wall-st-nolabels", "cam=-74.0091,40.7068,5", "labels=0", ["desktop"]],
  ...[["esb", "-73.9856,40.7483,6"], ["chrysler", "-73.9753,40.7517,6"], ["270park", "-73.9760,40.7560,6"],
    ["432park", "-73.9719,40.7616,6"], ["vanderbilt", "-73.9787,40.7530,6"], ["owtc", "-74.0133,40.7131,4,420"]]
    .flatMap(([n, c]) => [[n, `cam=${c}`, "", ["desktop"]], [`${n}-bloom0`, `cam=${c}`, "bloom=0", ["desktop"]]]),
  ["central-park", "cam=-73.9654,40.7829,4", "", ["desktop"]],
  ["central-park-nolabels", "cam=-73.9654,40.7829,4", "labels=0", ["desktop"]],
  ["hudson-piers", "cam=-74.0110,40.7250,5", "", ["desktop"]],
  ["hudson-piers-nolabels", "cam=-74.0110,40.7250,5", "labels=0", ["desktop"]],
]
// City crops for the statistics (CSS px): right of the desktop hero copy, under the nav; the overview's island.
const CROP = {
  overview: { desktop: [620, 72, 1100, 760], phone3: [0, 330, 390, 772] },
  close: { desktop: [480, 72, 1440, 900], phone3: [0, 330, 390, 772] },
}
const GPU_ARGS = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"]
// name → ?cam=lon,lat,zoom[,heightM] (hooks/useDevParams.ts). Landmark close-ups frame the crown.
export const VIEWS = {
  overview: "",
  "times-sq": "cam=-73.9855,40.7580,5",
  "wall-st": "cam=-74.0091,40.7068,5",
  "central-park": "cam=-73.9690,40.7790,2.2",
  midtown: "cam=-73.9800,40.7540,2.4,120",
  esb: "cam=-73.9856,40.7483,5,340",
  owtc: "cam=-74.0133,40.7131,4,420",
  chrysler: "cam=-73.9753,40.7517,6,265",
  jpmc: "cam=-73.9760,40.7560,6,390",
  "432park": "cam=-73.9719,40.7617,6,400",
  vanderbilt: "cam=-73.9785,40.7530,6,380",
  "hudson-water": "cam=-74.0150,40.7300,2.5",
}
const VIEW_NAMES = opt("--views", Object.keys(VIEWS).join(",")).split(",")

const INIT = () => {
  const st = { calls: 0, frames: [] }
  window.__r1 = st
  const wrap = proto => {
    if (!proto) return
    for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced", "multiDrawArraysInstancedWEBGL"]) {
      const orig = proto[name]
      if (!orig) continue
      proto[name] = function (...a) { if (this.canvas && this.canvas.isConnected) st.calls++; return orig.apply(this, a) }
    }
  }
  wrap(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype)
  wrap(window.WebGLRenderingContext && WebGLRenderingContext.prototype)
  const loop = now => {
    st.frames.push([Math.round(now), st.calls])
    if (st.frames.length > 6000) st.frames.shift()
    st.calls = 0
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}

async function newPage(browser, vpName, extra = {}) {
  const ctx = await browser.newContext({ ...VP[vpName], viewport: { width: VP[vpName].width, height: VP[vpName].height }, colorScheme: "dark", ...extra })
  await ctx.addInitScript(INIT)
  const page = await ctx.newPage()
  const rec = { errors: [], pageErrors: [] }
  page.on("console", m => { if (m.type() === "error") rec.errors.push(m.text()) })
  page.on("pageerror", e => rec.pageErrors.push(String(e.message || e)))
  return { ctx, page, rec }
}
const uniq = a => [...new Set(a)]
const frames = page => page.evaluate(() => window.__r1.frames.slice())
function stats(fr, fromMs, toMs = Infinity) {
  const w = fr.filter(f => f[0] >= fromMs && f[0] <= toMs)
  const drawn = w.filter(f => f[1] > 0).map(f => f[1]).sort((a, b) => a - b)
  const dur = w.length > 1 ? (w[w.length - 1][0] - w[0][0]) / 1000 : 0
  let worst = 0
  for (let i = 1; i < w.length; i++) worst = Math.max(worst, w[i][0] - w[i - 1][0])
  return {
    frames: w.length,
    drawCallsMedian: drawn[Math.floor(drawn.length / 2)] ?? 0,
    drawCallsMax: drawn[drawn.length - 1] ?? 0,
    fps: dur ? Math.round(((w.length - 1) / dur) * 10) / 10 : 0,
    worstFrameMs: worst,
  }
}
async function shot(page, file) {
  for (let i = 0; ; i++) {
    try { await page.screenshot({ path: path.join(OUT, file) }); return file }
    catch (e) { if (i >= 3) throw e; await page.waitForTimeout(300) }
  }
}
async function pixelDiff(browser, a, b) {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const [da, db] = await Promise.all([a, b].map(async f => `data:image/png;base64,${(await readFile(path.join(OUT, f))).toString("base64")}`))
  const r = await page.evaluate(async ([da, db]) => {
    const load = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = src })
    const [ia, ib] = await Promise.all([load(da), load(db)])
    const px = img => { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data }
    const pa = px(ia), pb = px(ib)
    let diff = 0
    for (let i = 0; i < pa.length; i += 4) if (pa[i] !== pb[i] || pa[i + 1] !== pb[i + 1] || pa[i + 2] !== pb[i + 2]) diff++
    return { diffPixels: diff }
  }, [da, db])
  await ctx.close()
  return r
}

/** The JUDGE's night statistics on a crop of a PNG: luma (Rec. 709, 0–1) mean / p95, % px with L > 0.5, warm share of those. */
async function pixelStats(browser, file, crop, dpr) {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const data = `data:image/png;base64,${(await readFile(path.join(OUT, file))).toString("base64")}`
  const r = await page.evaluate(async ([data, crop, dpr]) => {
    const img = await new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = data })
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height
    const x = c.getContext("2d"); x.drawImage(img, 0, 0)
    const [x0, y0, x1, y1] = crop.map(v => Math.round(v * dpr))
    const px = x.getImageData(x0, y0, Math.min(img.width, x1) - x0, Math.min(img.height, y1) - y0).data
    const L = [], hist = new Uint32Array(256)
    let lit = 0, warm = 0, n = 0, sum = 0
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
      sum += l; n++; hist[Math.min(255, Math.round(l * 255))]++
      if (l > 0.5) { lit++; if (r - b > 0.12) warm++ }
    }
    let acc = 0, p95 = 0
    for (let k = 0; k < 256; k++) { acc += hist[k]; if (acc >= 0.95 * n) { p95 = k / 255; break } }
    return { lumaMean: +(sum / n).toFixed(3), lumaP95: +p95.toFixed(3), litPct: +((100 * lit) / n).toFixed(2), warmShareOfLit: lit ? +((100 * warm) / lit).toFixed(1) : 0 }
  }, [data, crop, dpr])
  await ctx.close()
  return r
}

const browser = await chromium.launch({ channel: "chromium", args: GPU_ARGS })
const gpu = await (async () => {
  const p = await browser.newPage()
  const s = await p.evaluate(() => { const gl = document.createElement("canvas").getContext("webgl2"); const e = gl && gl.getExtension("WEBGL_debug_renderer_info"); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null })
  await p.close()
  return s
})()
log("gpu", gpu)

for (const suite of SUITES_ARG.split(",")) {
  const out = { suite, base: BASE, gpu, extra: EXTRA, when: new Date().toISOString(), captures: {} }
  const sfx = TAG ? `-${TAG}` : ""

  if (suite === "views") {
    for (const vp of VPS) for (const name of VIEW_NAMES) {
      const q = VIEWS[name]
      const qs = [q, EXTRA].filter(Boolean).join("&")
      const { ctx, page, rec } = await newPage(browser, vp)
      await page.goto(`${BASE}/${qs ? "?" + qs : ""}`, { waitUntil: "commit", timeout: 60000 })
      await page.waitForTimeout(WAIT)
      const png = await shot(page, `${name}${sfx}-${vp}.png`)
      const fr = await frames(page)
      const s = stats(fr, fr[fr.length - 1][0] - 2000)
      out.captures[`${name} ${vp}`] = { q: qs, png, ...s, errors: uniq(rec.errors), pageErrors: uniq(rec.pageErrors) }
      log(name, vp, JSON.stringify(s), rec.pageErrors.length ? `PAGE ERRORS ${uniq(rec.pageErrors).join(" | ")}` : "")
      await ctx.close()
    }
  }

  if (suite === "travel") {
    for (const vp of VPS) {
      const { ctx, page, rec } = await newPage(browser, vp)
      await page.goto(`${BASE}/${EXTRA ? "?" + EXTRA : ""}`, { waitUntil: "commit", timeout: 60000 })
      await page.waitForFunction(() => window.__travel?.ready() === true, null, { timeout: 120000, polling: 250 })
      await page.waitForTimeout(3000)
      const fr0 = await frames(page)
      const rest = stats(fr0, fr0[fr0.length - 1][0] - 2000)
      const start = await page.evaluate(() => { window.__travel.openZone("experience"); return performance.now() })
      await page.waitForTimeout(900)
      await shot(page, `travel-mid${sfx}-${vp}.png`)
      await page.waitForFunction(() => { const t = window.__travel.trips(); return t.length > 0 && t[t.length - 1].endedAt !== null && !window.__travel.busy() }, null, { timeout: 60000, polling: 100 })
      const end = await page.evaluate(() => performance.now())
      await page.waitForTimeout(1500)
      await shot(page, `travel-end${sfx}-${vp}.png`)
      const fr = await frames(page)
      out.captures[`travel ${vp}`] = { restBefore: rest, during: stats(fr, start, end), wallSeconds: Math.round(end - start) / 1000, errors: uniq(rec.errors), pageErrors: uniq(rec.pageErrors) }
      log("travel", vp, JSON.stringify(out.captures[`travel ${vp}`].during), "rest", JSON.stringify(rest))
      await ctx.close()
    }
  }

  if (suite === "round1") {
    for (const [name, cam, flags, vps] of ROUND1) for (const vp of vps) {
      const qs = [cam, flags, EXTRA].filter(Boolean).join("&")
      const { ctx, page, rec } = await newPage(browser, vp)
      await page.goto(`${BASE}/${qs ? "?" + qs : ""}`, { waitUntil: "commit", timeout: 60000 })
      await page.waitForFunction(() => window.__travel?.ready() === true, null, { timeout: 120000, polling: 250 }).catch(() => {})
      await page.waitForTimeout(7000)
      const png = await shot(page, `${name}-${vp}.png`)
      const fr = await frames(page)
      const s = stats(fr, fr[fr.length - 1][0] - 2000)
      const crop = (name.startsWith("overview") ? CROP.overview : CROP.close)[vp] ?? CROP.close.desktop
      const px = await pixelStats(browser, png, crop, VP[vp].deviceScaleFactor)
      out.captures[`${name} ${vp}`] = { q: qs, png, ...s, pixels: { crop, ...px }, errors: uniq(rec.errors), pageErrors: uniq(rec.pageErrors) }
      log(name, vp, JSON.stringify(s), JSON.stringify(px), rec.pageErrors.length ? `PAGE ERRORS ${uniq(rec.pageErrors).join(" | ")}` : "")
      await ctx.close()
    }
  }

  if (suite === "rm") {
    for (const vp of VPS) {
      const { ctx, page, rec } = await newPage(browser, vp, { reducedMotion: "reduce" })
      const qs = [VIEWS["times-sq"], EXTRA].filter(Boolean).join("&")
      await page.goto(`${BASE}/?${qs}`, { waitUntil: "commit", timeout: 60000 })
      await page.waitForTimeout(6000)
      const a = await shot(page, `rm-a${sfx}-${vp}.png`)
      await page.waitForTimeout(2500)
      const b = await shot(page, `rm-b${sfx}-${vp}.png`)
      out.captures[`rm ${vp}`] = { ...(await pixelDiff(browser, a, b)), errors: uniq(rec.errors), pageErrors: uniq(rec.pageErrors) }
      log("rm", vp, JSON.stringify(out.captures[`rm ${vp}`]))
      await ctx.close()
    }
  }

  await writeFile(path.join(OUT, `${suite}${sfx}.json`), JSON.stringify(out, null, 2))
}
await browser.close()
