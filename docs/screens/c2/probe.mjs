#!/usr/bin/env node
/**
 * Lane C2 (city final run: close-up look + perf) captures + fps probe. Runs against an already-running
 * server (production: `npm run build -w @dhruv/web && npx next start -p <port>` in apps/web).
 *
 *   node docs/screens/c2/probe.mjs <baseUrl> <outDir> <suite,suite,...> [--themes dark,light]
 *
 * Suites (each writes <outDir>/<suite>.json, PNGs where noted):
 *   views    overview + close-up street views at About (Times Sq) and Experience (Wall St), dark (and
 *            light with ?theme=light, see the handoff), 1440×900 + 390×844 (DPR 2): PNG at t = 6 s,
 *            DOM draw calls (median/max) and fps over the last 2 s
 *   travel   "/" → window.__travel.openZone("experience") (the real trip), desktop + phone: fps and
 *            draw calls over the whole trip, and at rest for 2 s after it ends
 *   rm       reduced motion close-up (Times Sq): two frames 2.5 s apart must be identical
 * Per-frame draw calls are counted by wrapping the WebGL draw calls (the same counter as
 * docs/screens/p6/probe.mjs), canvases in the document only.
 */
import { chromium } from "playwright"
import { mkdir, writeFile, readFile } from "node:fs/promises"
import path from "node:path"

const args = process.argv.slice(2)
const [BASE, OUT_ARG, SUITES_ARG = "views"] = args
const themesArg = args.indexOf("--themes")
const THEMES = themesArg >= 0 ? args[themesArg + 1].split(",") : ["dark"]
if (!BASE || !OUT_ARG) { console.error("usage: probe.mjs <baseUrl> <outDir> <suites> [--themes dark,light]"); process.exit(1) }
const OUT = path.resolve(OUT_ARG)
await mkdir(OUT, { recursive: true })
const log = (...a) => console.log("[c2]", ...a)

const VP = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}
const GPU_ARGS = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"]
// lon,lat,zoom: Times Sq (About's station, RIDE_STATIONS.about) and Wall St (William St, stop 230) at the
// close camera's zoom (TRAVEL.closeCam.zoomFactor 5).
export const VIEWS = [
  ["overview", ""],
  ["about-times-sq", "cam=-73.9855,40.7580,5"],
  ["experience-wall-st", "cam=-74.0091,40.7068,5"],
]

const INIT = () => {
  const st = { calls: 0, frames: [] }
  window.__c2 = st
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
  const ctx = await browser.newContext({ viewport: { width: VP[vpName].width, height: VP[vpName].height }, ...VP[vpName], ...extra })
  await ctx.addInitScript(INIT)
  const page = await ctx.newPage()
  const rec = { errors: [], pageErrors: [] }
  page.on("console", m => { if (m.type() === "error") rec.errors.push(m.text()) })
  page.on("pageerror", e => rec.pageErrors.push(String(e.message || e)))
  return { ctx, page, rec }
}
const uniq = a => [...new Set(a)]
const frames = page => page.evaluate(() => window.__c2.frames.slice())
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
    let diff = 0, changed = 0
    for (let i = 0; i < pa.length; i += 4) {
      const d = Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2])
      if (d > 0) diff++
      if (d > 6) changed++
    }
    return { diffPixels: diff, changedPixels: changed }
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
  const t0 = Date.now()
  const out = { suite, base: BASE, gpu, when: new Date().toISOString(), captures: {} }

  if (suite === "views") {
    for (const theme of THEMES) for (const vp of ["desktop", "mobile"]) for (const [name, q] of VIEWS) {
      const qs = [q, theme === "light" ? "theme=light" : ""].filter(Boolean).join("&")
      const { ctx, page, rec } = await newPage(browser, vp, theme === "light" ? { colorScheme: "light" } : { colorScheme: "dark" })
      await page.goto(`${BASE}/${qs ? "?" + qs : ""}`, { waitUntil: "commit", timeout: 60000 })
      await page.waitForTimeout(6000)
      const png = await shot(page, `${name}-${theme}-${vp}.png`)
      const fr = await frames(page)
      out.captures[`${name} ${theme} ${vp}`] = { q: qs, png, ...stats(fr, fr[fr.length - 1][0] - 2000), errors: uniq(rec.errors), pageErrors: uniq(rec.pageErrors) }
      log(name, theme, vp, JSON.stringify(stats(fr, fr[fr.length - 1][0] - 2000)))
      await ctx.close()
    }
  }

  if (suite === "travel") {
    for (const vp of ["desktop", "mobile"]) {
      const { ctx, page, rec } = await newPage(browser, vp)
      await page.goto(`${BASE}/`, { waitUntil: "commit", timeout: 60000 })
      await page.waitForFunction(() => window.__travel?.ready() === true, null, { timeout: 120000, polling: 250 })
      await page.waitForTimeout(3000)
      const fr0 = await frames(page)
      const rest = stats(fr0, fr0[fr0.length - 1][0] - 2000)
      // Canvas DPR (drawing-buffer px per CSS px) sampled every 100 ms: adaptive DPR drops it while the camera moves.
      await page.evaluate(() => {
        const c = document.querySelector("canvas"); window.__c2dpr = []
        window.__c2dprTimer = setInterval(() => window.__c2dpr.push([Math.round(performance.now()), Math.round((c.width / c.clientWidth) * 100) / 100]), 100)
      })
      const start = await page.evaluate(() => { window.__travel.openZone("experience"); return performance.now() })
      await page.waitForFunction(() => { const t = window.__travel.trips(); return t.length > 0 && t[t.length - 1].endedAt !== null && !window.__travel.busy() }, null, { timeout: 60000, polling: 100 })
      const end = await page.evaluate(() => performance.now())
      await page.waitForTimeout(1500)
      const dpr = await page.evaluate(() => { clearInterval(window.__c2dprTimer); return window.__c2dpr })
      const dprDuring = [...new Set(dpr.filter(([t]) => t >= start && t <= end).map(([, d]) => d))]
      const dprRest = dpr.length ? dpr[dpr.length - 1][1] : null
      const trip = await page.evaluate(() => { const t = window.__travel.last(); return { from: t.from, to: t.to, duration: t.duration, segments: t.segments } })
      await shot(page, `travel-end-${vp}.png`)
      const fr = await frames(page)
      out.captures[`travel ${vp}`] = { trip, restBefore: rest, during: stats(fr, start, end), dprDuring, dprRestAfter: dprRest, wallSeconds: Math.round(end - start) / 1000, errors: uniq(rec.errors), pageErrors: uniq(rec.pageErrors) }
      log("travel", vp, JSON.stringify(out.captures[`travel ${vp}`].during), "rest", JSON.stringify(rest), "dpr during", JSON.stringify(dprDuring), "after", dprRest)
      await ctx.close()
    }
  }

  if (suite === "rm") {
    for (const [name, q] of [VIEWS[1], VIEWS[0]]) {
      const { ctx, page, rec } = await newPage(browser, "desktop", { reducedMotion: "reduce" })
      await page.goto(`${BASE}/${q ? "?" + q : ""}`, { waitUntil: "commit", timeout: 60000 })
      await page.waitForTimeout(5000)
      const a = await shot(page, `rm-${name}-t5s.png`)
      await page.waitForTimeout(2500)
      const b = await shot(page, `rm-${name}-t7.5s.png`)
      out.captures[`rm ${name}`] = { q, pngs: [a, b], diff: await pixelDiff(browser, a, b), errors: uniq(rec.errors), pageErrors: uniq(rec.pageErrors) }
      log("rm", name, JSON.stringify(out.captures[`rm ${name}`].diff))
      await ctx.close()
    }
  }

  out.seconds = Math.round((Date.now() - t0) / 100) / 10
  await writeFile(path.join(OUT, `${suite}.json`), JSON.stringify(out, null, 1) + "\n")
  log(`${suite} done in ${out.seconds}s`)
}
await browser.close()
