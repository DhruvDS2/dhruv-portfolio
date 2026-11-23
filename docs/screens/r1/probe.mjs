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
