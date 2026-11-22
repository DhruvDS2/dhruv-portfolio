#!/usr/bin/env node
/**
 * Lane P6 perf + safety probe (docs/gates/part6-*.md). Runs against an already-running server
 * (production: `npm run build -w @dhruv/web && npx next start -p <port>` in apps/web).
 *
 *   node docs/screens/p6/probe.mjs <baseUrl> <outDir> <suite,suite,...>
 *
 * Suites (each writes <outDir>/<suite>.json, plus PNGs where noted):
 *   budgets   every route × 1440×900 / 390×844: DOM draw calls (median/max over 2s after the
 *             intro, and max over the whole load), FPS, offscreen (glyph) draws, console
 *             errors + warnings, page errors, requests to any host other than the server
 *   timeline  "/" both viewports: per-frame draw calls from navigation start, the first frame
 *             that draws and the first with data, long tasks, resource timings; t=0.5/1/2 s PNGs
 *   profile   "/" desktop: CPU profile (CDP, 100 µs), self time by function inside the
 *             longest busy stretch of the first 4 s (the startup stall)
 *   rm        reduced motion "/" both viewports: PNGs at t=1.5/4/7 s, pixel diff 4 vs 7 s
 *             (static scene = 0), draw calls
 *   pause     "/" and /about desktop: draw calls per frame after scrolling the map away (0 =
 *             paused) and after scrolling back
 *   ctxloss   "/" desktop: WEBGL_lose_context mid-run → page errors, hero HTML still there,
 *             then restoreContext → does it draw again
 *   nowebgl   separate browser with --disable-webgl --disable-webgl2 --disable-3d-apis: "/" and
 *             /about both viewports, errors, whether the HTML hero / page is visible, PNGs
 *   closeups  decision 13: ?cam= close-ups of the window lights and the 7 iconic buildings,
 *             desktop + mobile, plus reduced-motion pairs (static check)
 */
import { chromium } from "playwright"
import { mkdir, writeFile, readFile } from "node:fs/promises"
import path from "node:path"

const [BASE, OUT_ARG, SUITES_ARG = "budgets"] = process.argv.slice(2)
if (!BASE || !OUT_ARG) { console.error("usage: probe.mjs <baseUrl> <outDir> <suites>"); process.exit(1) }
const OUT = path.resolve(OUT_ARG)
const SUITES = SUITES_ARG.split(",")
await mkdir(OUT, { recursive: true })
const log = (...a) => console.log("[p6]", ...a)
const ORIGIN = new URL(BASE).origin

const VP = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}
const ROUTES = ["/", "/about", "/projects", "/experience", "/interests", "/life", "/say-hi", "/projects/faxtract"]
const GPU_ARGS = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"]

// Per-frame DOM draw calls (canvases in the document only = the scene budget) and offscreen
// draws (troika's detached glyph canvas), stamped with performance.now() (ms from navigation
// start). Long tasks are observed from the start too.
const INIT = () => {
  const st = { calls: 0, off: 0, frames: [], longtasks: [] }
  window.__p6 = st
  const wrap = proto => {
    if (!proto) return
    for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
      const orig = proto[name]
      if (!orig) continue
      proto[name] = function (...a) {
        const c = this.canvas
        if (c && c.isConnected) st.calls++; else st.off++
        return orig.apply(this, a)
      }
    }
  }
  wrap(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype)
  wrap(window.WebGLRenderingContext && WebGLRenderingContext.prototype)
  const loop = now => {
    st.frames.push([Math.round(now), st.calls, st.off])
    if (st.frames.length > 4000) st.frames.shift()
    st.calls = 0; st.off = 0
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
  try {
    new PerformanceObserver(l => { for (const e of l.getEntries()) st.longtasks.push([Math.round(e.startTime), Math.round(e.duration)]) })
      .observe({ type: "longtask", buffered: true })
  } catch {}
}

async function newPage(browser, vpName, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: VP[vpName].width, height: VP[vpName].height }, ...VP[vpName], ...extra })
  await ctx.addInitScript(INIT)
  const page = await ctx.newPage()
  const rec = { errors: [], warnings: [], pageErrors: [], external: [], failed: [] }
  page.on("console", m => {
    if (m.type() === "error") rec.errors.push(m.text())
    else if (m.type() === "warning") rec.warnings.push(m.text())
  })
  page.on("pageerror", e => rec.pageErrors.push(String(e.message || e)))
  page.on("request", r => { const u = r.url(); if (!u.startsWith(ORIGIN) && !u.startsWith("data:") && !u.startsWith("blob:")) rec.external.push(u) })
  page.on("requestfailed", r => rec.failed.push(`${r.url()} ${r.failure()?.errorText}`))
  return { ctx, page, rec }
}
const uniq = a => [...new Set(a)]
const finish = rec => ({ errors: uniq(rec.errors), warnings: uniq(rec.warnings), pageErrors: uniq(rec.pageErrors), external: uniq(rec.external), failed: uniq(rec.failed) })

const frames = page => page.evaluate(() => window.__p6.frames.slice())
function stats(fr, fromMs, toMs = Infinity) {
  const w = fr.filter(f => f[0] >= fromMs && f[0] <= toMs)
  const drawn = w.filter(f => f[1] > 0).map(f => f[1]).sort((a, b) => a - b)
  const dur = w.length > 1 ? (w[w.length - 1][0] - w[0][0]) / 1000 : 0
  return {
    frames: w.length,
    drawnFrames: drawn.length,
    drawCallsMedian: drawn[Math.floor(drawn.length / 2)] ?? 0,
    drawCallsMax: drawn[drawn.length - 1] ?? 0,
    fps: dur ? Math.round(((w.length - 1) / dur) * 10) / 10 : 0,
    offscreenMax: Math.max(0, ...w.map(f => f[2])),
  }
}

async function shot(page, file) {
  for (let i = 0; ; i++) {
    try { await page.screenshot({ path: path.join(OUT, file) }); return file }
    catch (e) { if (i >= 3) throw e; await page.waitForTimeout(300) }
  }
}

// Pixel diff of two PNGs in a page (no image deps).
async function pixelDiff(browser, a, b) {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const [da, db] = await Promise.all([a, b].map(async f => `data:image/png;base64,${(await readFile(path.join(OUT, f))).toString("base64")}`))
  const r = await page.evaluate(async ([da, db]) => {
    const load = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = src })
    const [ia, ib] = await Promise.all([load(da), load(db)])
    const px = img => { const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data }
    const pa = px(ia), pb = px(ib)
    // diffPixels: any change; changedPixels: a change above ±2 per channel summed (> 6). CSS
    // gradients over the canvas are dithered with ±1 noise that differs between screenshots
    // (seen on the phone hero fade), which is not scene motion.
    let diff = 0, changed = 0
    for (let i = 0; i < pa.length; i += 4) {
      const d = Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2])
      if (d > 0) diff++
      if (d > 6) changed++
    }
    return { width: ia.width, height: ia.height, diffPixels: diff, changedPixels: changed }
  }, [da, db])
  await ctx.close()
  return r
}

// P6_SOFTWARE_GL=1: no GPU flags (new headless falls back to SwiftShader, as Lighthouse's
// headless Chrome does), to compare against the real-GPU numbers.
async function launchGpu() { return chromium.launch({ channel: "chromium", args: process.env.P6_SOFTWARE_GL ? [] : GPU_ARGS }) }

const results = {}
const browser = await launchGpu()
const gpu = await (async () => {
  const p = await browser.newPage()
  const s = await p.evaluate(() => { const gl = document.createElement("canvas").getContext("webgl2"); const e = gl && gl.getExtension("WEBGL_debug_renderer_info"); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null })
  await p.close()
  return s
})()
log("gpu", gpu)

for (const suite of SUITES) {
  const t0 = Date.now()
  const out = { suite, base: BASE, gpu, when: new Date().toISOString() }

  if (suite === "budgets") {
    out.routes = {}
    for (const route of ROUTES) for (const vp of ["desktop", "mobile"]) {
      const { ctx, page, rec } = await newPage(browser, vp)
      await page.goto(BASE + route, { waitUntil: "commit", timeout: 60000 })
      await page.waitForTimeout(8000)
      const fr = await frames(page)
      const last = fr.length ? fr[fr.length - 1][0] : 0
      out.routes[`${route} ${vp}`] = { settled: stats(fr, last - 2000), wholeLoad: stats(fr, 0), ...finish(rec) }
      log(route, vp, JSON.stringify(out.routes[`${route} ${vp}`].settled), rec.errors.length + rec.pageErrors.length, "errors", rec.warnings.length, "warnings", rec.external.length, "external")
      await ctx.close()
    }
  }

  if (suite === "timeline") {
    out.viewports = {}
    for (const vp of ["desktop", "mobile"]) {
      const { ctx, page, rec } = await newPage(browser, vp)
      const nav = Date.now()
      await page.goto(BASE + "/", { waitUntil: "commit", timeout: 60000 })
      const pngs = []
      for (const t of [0.5, 1, 2]) {
        const wait = nav + t * 1000 - Date.now()
        if (wait > 0) await page.waitForTimeout(wait)
        pngs.push(await shot(page, `timeline-${vp}-t${t}s.png`))
      }
      await page.waitForTimeout(3000)
      const fr = await frames(page)
      const r = await page.evaluate(() => ({
        longtasks: window.__p6.longtasks,
        resources: performance.getEntriesByType("resource")
          .filter(e => /\.(bin|json|ttf|js)(\?|$)/.test(e.name))
          .map(e => ({ name: e.name.replace(location.origin, ""), start: Math.round(e.startTime), end: Math.round(e.responseEnd), kb: Math.round((e.transferSize || 0) / 1024) }))
          .sort((a, b) => a.end - b.end),
        nav: (() => { const n = performance.getEntriesByType("navigation")[0]; return n ? { responseEnd: Math.round(n.responseEnd), domContentLoaded: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd) } : null })(),
        fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? -1),
      }))
      const firstDraw = fr.find(f => f[1] > 0)
      const firstData = fr.find(f => f[1] >= 10)
      out.viewports[vp] = {
        firstCanvasDrawMs: firstDraw?.[0] ?? null,
        firstDataFrameMs: firstData?.[0] ?? null,
        firstGlyphPassMs: fr.find(f => f[2] > 0)?.[0] ?? null,
        glyphPassDraws: fr.filter(f => f[2] > 0).map(f => [f[0], f[2]]),
        gapsOver50ms: fr.slice(1).map((f, i) => [fr[i][0], f[0] - fr[i][0]]).filter(g => g[1] > 50),
        ...r, pngs, ...finish(rec),
        frameCallsFirst3s: fr.filter(f => f[0] < 3000).map(f => [f[0], f[1]]),
      }
      log("timeline", vp, "first draw", out.viewports[vp].firstCanvasDrawMs, "first data", out.viewports[vp].firstDataFrameMs, "longtasks", JSON.stringify(r.longtasks))
      await ctx.close()
    }
  }

  if (suite === "profile") {
    const { ctx, page, rec } = await newPage(browser, "desktop")
    const cdp = await ctx.newCDPSession(page)
    await cdp.send("Profiler.enable")
    await cdp.send("Profiler.setSamplingInterval", { interval: 100 })
    await cdp.send("Profiler.start")
    await page.goto(BASE + "/", { waitUntil: "commit", timeout: 60000 })
    await page.waitForTimeout(4000)
    const { profile } = await cdp.send("Profiler.stop")
    const lt = await page.evaluate(() => window.__p6.longtasks)
    // Sample times (µs from profile start) → node id; find the longest busy run (no idle/program
    // gap > 8 ms) and attribute self time by function inside it.
    const byId = new Map(profile.nodes.map(n => [n.id, n]))
    const idle = new Set(profile.nodes.filter(n => n.callFrame.functionName === "(idle)").map(n => n.id))
    let t = 0
    const samples = profile.samples.map((id, i) => { t += profile.timeDeltas[i]; return [t, id] })
    const runs = []
    let cur = null
    for (const [ts, id] of samples) {
      if (idle.has(id)) { if (cur && ts - cur.last > 8000) { runs.push(cur); cur = null } continue }
      if (!cur || ts - cur.last > 8000) { if (cur) runs.push(cur); cur = { start: ts, last: ts, ids: [] } }
      cur.last = ts; cur.ids.push(id)
    }
    if (cur) runs.push(cur)
    runs.sort((a, b) => (b.last - b.start) - (a.last - a.start))
    const attribute = run => {
      const self = new Map(), incl = new Map()
      for (const id of run.ids) {
        const n = byId.get(id)
        const key = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.replace(/^.*\/_next\//, "_next/")}:${n.callFrame.lineNumber}`
        self.set(key, (self.get(key) || 0) + 0.1)
      }
      // inclusive by walking parents
      const parent = new Map()
      for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id)
      for (const id of run.ids) {
        const seen = new Set()
        for (let p = id; p !== undefined; p = parent.get(p)) {
          const n = byId.get(p)
          const key = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.replace(/^.*\/_next\//, "_next/")}:${n.callFrame.lineNumber}`
          if (seen.has(key)) continue
          seen.add(key); incl.set(key, (incl.get(key) || 0) + 0.1)
        }
      }
      const top = m => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, v]) => [k, Math.round(v * 10) / 10])
      return { durationMs: Math.round((run.last - run.start) / 100) / 10, samples: run.ids.length, selfMs: top(self), inclusiveMs: top(incl) }
    }
    out.longtasks = lt
    out.busyRuns = runs.slice(0, 3).map(attribute)
    out.errors = finish(rec)
    await writeFile(path.join(OUT, "profile.cpuprofile"), JSON.stringify(profile))
    log("profile: longest busy runs", out.busyRuns.map(r => r.durationMs))
    await ctx.close()
  }

  if (suite === "rm") {
    out.viewports = {}
    for (const vp of ["desktop", "mobile"]) {
      const { ctx, page, rec } = await newPage(browser, vp, { reducedMotion: "reduce" })
      const nav = Date.now()
      await page.goto(BASE + "/", { waitUntil: "commit", timeout: 60000 })
      const pngs = []
      for (const t of [1.5, 4, 7]) {
        const wait = nav + t * 1000 - Date.now()
        if (wait > 0) await page.waitForTimeout(wait)
        pngs.push(await shot(page, `rm-${vp}-t${t}s.png`))
      }
      const fr = await frames(page)
      const last = fr[fr.length - 1][0]
      out.viewports[vp] = {
        settled: stats(fr, last - 2000),
        diff_4_vs_7: await pixelDiff(browser, pngs[1], pngs[2]),
        diff_1p5_vs_7: await pixelDiff(browser, pngs[0], pngs[2]),
        pngs, ...finish(rec),
      }
      log("rm", vp, JSON.stringify(out.viewports[vp].settled), "diff 4/7", out.viewports[vp].diff_4_vs_7, "diff 1.5/7", out.viewports[vp].diff_1p5_vs_7)
      await ctx.close()
    }
  }

  if (suite === "pause") {
    out.routes = {}
    for (const route of ["/", "/about"]) for (const vp of ["desktop", "mobile"]) {
      const { ctx, page, rec } = await newPage(browser, vp)
      await page.goto(BASE + route, { waitUntil: "load", timeout: 60000 })
      await page.waitForTimeout(6000)
      const now = () => page.evaluate(() => Math.round(performance.now()))
      const a0 = await now()
      await page.waitForTimeout(1000)
      await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }))
      await page.waitForTimeout(600)
      const b0 = await now()
      await page.waitForTimeout(1500)
      const b1 = await now()
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }))
      await page.waitForTimeout(600)
      const c0 = await now()
      await page.waitForTimeout(1000)
      const fr = await frames(page)
      const scrollY = await page.evaluate(() => [window.scrollY, document.documentElement.scrollHeight, innerHeight])
      out.routes[`${route} ${vp}`] = {
        before: stats(fr, a0, a0 + 1000),
        scrolledAway: stats(fr, b0, b1),
        callsWhileAway: fr.filter(f => f[0] >= b0 && f[0] <= b1).reduce((s, f) => s + f[1], 0),
        back: stats(fr, c0),
        pageHeight: scrollY, ...finish(rec),
      }
      log("pause", route, vp, "away calls", out.routes[`${route} ${vp}`].callsWhileAway, "back", out.routes[`${route} ${vp}`].back.drawCallsMedian)
      await ctx.close()
    }
  }

  if (suite === "ctxloss") {
    out.viewports = {}
    for (const vp of ["desktop", "mobile"]) {
      const { ctx, page, rec } = await newPage(browser, vp)
      await page.goto(BASE + "/", { waitUntil: "load", timeout: 60000 })
      await page.waitForTimeout(6000)
      const lost = await page.evaluate(() => {
        const c = document.querySelector("[data-city-stage] canvas")
        if (!c) return "no canvas"
        const gl = c.getContext("webgl2") || c.getContext("webgl")
        const ext = gl && gl.getExtension("WEBGL_lose_context")
        if (!ext) return "no WEBGL_lose_context"
        window.__p6ext = ext
        ext.loseContext()
        return "lost"
      })
      await page.waitForTimeout(1500)
      const tl = await page.evaluate(() => Math.round(performance.now()))
      await page.waitForTimeout(1000)
      const during = stats(await frames(page), tl)
      const html = await page.evaluate(() => ({
        h1: document.querySelector("h1")?.textContent ?? null,
        h1Visible: (() => { const h = document.querySelector("h1"); if (!h) return false; const r = h.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(h).visibility !== "hidden" })(),
        canvasCount: document.querySelectorAll("canvas").length,
        nextError: !!document.querySelector("nextjs-portal, #__next-error, [data-nextjs-error]") || /Application error/i.test(document.body.innerText),
      }))
      await shot(page, `ctxloss-${vp}-lost.png`)
      await page.evaluate(() => window.__p6ext?.restoreContext())
      await page.waitForTimeout(2500)
      const tr = await page.evaluate(() => Math.round(performance.now()))
      await page.waitForTimeout(1500)
      const after = stats(await frames(page), tr)
      await shot(page, `ctxloss-${vp}-restored.png`)
      // Navigation still works after a loss/restore.
      await page.goto(BASE + "/about", { waitUntil: "load" }).catch(() => {})
      out.viewports[vp] = { lost, during, html, afterRestore: after, ...finish(rec) }
      log("ctxloss", vp, lost, "during", during.drawCallsMedian, "after restore", after.drawCallsMedian, "pageErrors", rec.pageErrors.length)
      await ctx.close()
    }
  }

  if (suite === "nowebgl") {
    const nb = await chromium.launch({ channel: "chromium", args: ["--disable-webgl", "--disable-webgl2", "--disable-3d-apis"] })
    out.routes = {}
    for (const route of ["/", "/about"]) for (const vp of ["desktop", "mobile"]) {
      const { ctx, page, rec } = await newPage(nb, vp)
      await page.goto(BASE + route, { waitUntil: "load", timeout: 60000 })
      await page.waitForTimeout(5000)
      const info = await page.evaluate(() => {
        const vis = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden" && getComputedStyle(el).opacity !== "0" }
        const h1 = document.querySelector("h1")
        return {
          webgl2: !!document.createElement("canvas").getContext("webgl2"),
          webgl: !!document.createElement("canvas").getContext("webgl"),
          h1: h1?.textContent ?? null, h1Visible: vis(h1),
          canvasCount: document.querySelectorAll("canvas").length,
          appError: /Application error|client-side exception/i.test(document.body.innerText),
          textLength: document.body.innerText.length,
          links: document.querySelectorAll("a[href]").length,
        }
      })
      const png = await shot(page, `nowebgl-${route === "/" ? "home" : route.slice(1)}-${vp}.png`)
      out.routes[`${route} ${vp}`] = { ...info, png, ...finish(rec) }
      log("nowebgl", route, vp, JSON.stringify(info), "pageErrors", rec.pageErrors.length)
      await ctx.close()
    }
    await nb.close()
  }

  if (suite === "closeups") {
    // Same ?cam= values as v1-p2 / v1-p3 (lon,lat,zoom[,heightM]): Midtown windows, FiDi,
    // ESB, One WTC, One Vanderbilt, Chrysler, 432 Park, 270 Park, Flatiron.
    const CAMS = [
      ["windows-midtown", "cam=-73.9800,40.7540,3"],
      ["windows-fidi", "cam=-74.0000,40.7060,2.5"],
      ["esb", "cam=-73.9856,40.7483,5,220"],
      ["owtc", "cam=-74.0133,40.7131,4.5,270"],
      ["vanderbilt", "cam=-73.9785,40.7530,6,213"],
      ["chrysler", "cam=-73.9753,40.7517,6,160"],
      ["432park", "cam=-73.9719,40.7617,6,213"],
      ["270park", "cam=-73.9760,40.7560,6,211"],
      ["flatiron", "cam=-73.9897,40.7411,6,47"],
    ]
    out.captures = {}
    for (const vp of ["desktop", "mobile"]) for (const [name, q] of CAMS) {
      const { ctx, page, rec } = await newPage(browser, vp)
      await page.goto(`${BASE}/?${q}`, { waitUntil: "commit", timeout: 60000 })
      await page.waitForTimeout(5500)
      const png = await shot(page, `closeup-${name}-${vp}.png`)
      const fr = await frames(page)
      out.captures[`${name} ${vp}`] = { q, png, ...stats(fr, fr[fr.length - 1][0] - 1000), ...finish(rec) }
      log("closeup", name, vp)
      await ctx.close()
    }
    // Reduced motion: two frames 2.5 s apart must be identical (no flicker, no trains/pulse).
    for (const [name, q] of [CAMS[0], CAMS[2]]) {
      const { ctx, page, rec } = await newPage(browser, "desktop", { reducedMotion: "reduce" })
      await page.goto(`${BASE}/?${q}`, { waitUntil: "commit", timeout: 60000 })
      await page.waitForTimeout(4000)
      const a = await shot(page, `closeup-${name}-rm-t4s.png`)
      await page.waitForTimeout(2500)
      const b = await shot(page, `closeup-${name}-rm-t6.5s.png`)
      out.captures[`${name} desktop rm`] = { q, pngs: [a, b], diff: await pixelDiff(browser, a, b), ...finish(rec) }
      log("closeup rm", name, JSON.stringify(out.captures[`${name} desktop rm`].diff))
      await ctx.close()
    }
  }

  if (suite === "zoomfps") {
    // Phone fps when zoomed into Midtown (part 6 stretch): the same close-ups at DPR 2 (the
    // canvas's cap) and DPR 1. If DPR 1 recovers 60 fps the cost is per pixel (fill rate).
    out.captures = {}
    for (const [name, q] of [["midtown-z3", "cam=-73.9800,40.7540,3"], ["esb-z5", "cam=-73.9856,40.7483,5,220"], ["default", ""]]) {
      for (const dsf of [2, 1]) {
        const { ctx, page, rec } = await newPage(browser, "mobile", { deviceScaleFactor: dsf })
        await page.goto(`${BASE}/${q ? "?" + q : ""}`, { waitUntil: "commit", timeout: 60000 })
        await page.waitForTimeout(6000)
        const fr = await frames(page)
        out.captures[`${name} dpr${dsf}`] = { ...stats(fr, fr[fr.length - 1][0] - 2000), ...finish(rec) }
        log("zoomfps", name, "dpr", dsf, out.captures[`${name} dpr${dsf}`].fps)
        await ctx.close()
      }
    }
  }

  if (suite === "longtasks") {
    // PERF-RUN item 5: every long task (> 50 ms) under a 4× CPU throttle (CDP, the same factor as
    // Lighthouse's mobile preset), "/" at 1440×900 and 390×844, 12 s from navigation, real GPU.
    // Each task is attributed with a CPU profile (100 µs samples): the samples inside the task's
    // window, grouped by the outermost function of ours (_next chunk + line:col) and by the
    // innermost one. TBT = Σ max(0, duration − 50) after FCP, as Lighthouse defines it.
    out.viewports = {}
    for (const vp of ["desktop", "mobile"]) {
      const { ctx, page, rec } = await newPage(browser, vp)
      const cdp = await ctx.newCDPSession(page)
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 })
      await cdp.send("Profiler.enable")
      await cdp.send("Profiler.setSamplingInterval", { interval: 100 })
      await cdp.send("Profiler.start")
      // Align the profile clock with performance.now(): stamp a marker function call.
      await page.goto(BASE + "/", { waitUntil: "commit", timeout: 60000 })
      await page.waitForTimeout(12000)
      const pageInfo = await page.evaluate(() => {
        // __p6mark runs for ~2 ms so it shows up in the profile at a known performance.now().
        window.__p6mark = () => { const t = performance.now(); while (performance.now() - t < 3) {} return t }
        return { mark: window.__p6mark(), fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0, longtasks: window.__p6.longtasks }
      })
      const { profile } = await cdp.send("Profiler.stop")
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 })
      const byId = new Map(profile.nodes.map(n => [n.id, n]))
      const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id)
      let ts = profile.startTime
      const samples = profile.samples.map((id, i) => { ts += profile.timeDeltas[i]; return [ts, id] })
      // performance.now() of a profile timestamp: the marker's samples sit at pageInfo.mark.
      const markSample = samples.find(([, id]) => byId.get(id).callFrame.functionName.includes("__p6mark")) // V8 names it "window.__p6mark"
      const offset = markSample ? pageInfo.mark - markSample[0] / 1000 : null
      const ours = cf => /\/_next\//.test(cf.url)
      const label = cf => `${cf.functionName || "(anon)"} ${cf.url.replace(/^.*\/chunks\//, "")}:${cf.lineNumber}:${cf.columnNumber}`
      const tasks = pageInfo.longtasks.map(([start, dur]) => {
        const inWin = offset === null ? [] : samples.filter(([t]) => t / 1000 + offset >= start && t / 1000 + offset <= start + dur)
        const outer = new Map(), inner = new Map(), cats = new Map()
        for (const [, id] of inWin) {
          let n = byId.get(id), top = null, leaf = null
          const leafName = n.callFrame.functionName
          for (let q = id; q !== undefined; q = parent.get(q)) {
            const m = byId.get(q)
            if (ours(m.callFrame)) { if (!leaf) leaf = m; top = m }
          }
          const ko = top ? label(top.callFrame) : leafName || "(native)"
          const ki = leaf ? label(leaf.callFrame) : leafName || "(native)"
          outer.set(ko, (outer.get(ko) || 0) + 0.1)
          inner.set(ki, (inner.get(ki) || 0) + 0.1)
          const cat = ["(idle)", "(program)", "(garbage collector)"].includes(leafName) ? leafName : n.callFrame.url ? "js" : `native:${leafName}`
          cats.set(cat, (cats.get(cat) || 0) + 0.1)
        }
        const top = (m, k = 6) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([name, ms]) => [name, Math.round(ms)])
        return { start, duration: dur, blocking: Math.max(0, dur - 50), samplesMs: Math.round(inWin.length / 10), outer: top(outer), inner: top(inner, 8), kinds: top(cats, 4) }
      })
      const afterFcp = tasks.filter(t => t.start >= pageInfo.fcp)
      // Raw profile + alignment for offline attribution (docs/screens/p6/attribute.mjs).
      await writeFile(path.join(OUT, `longtasks-${vp}.cpuprofile`), JSON.stringify({ ...profile, p6: { offsetMs: offset, longtasks: pageInfo.longtasks, fcp: pageInfo.fcp } }))
      out.viewports[vp] = {
        throttle: 4, fcp: Math.round(pageInfo.fcp), profileAligned: offset !== null,
        longTaskCount: tasks.length, tbt: afterFcp.reduce((s, t) => s + t.blocking, 0),
        tbtFirst3s: afterFcp.filter(t => t.start < 3000).reduce((s, t) => s + t.blocking, 0),
        tasks, ...finish(rec),
      }
      log("longtasks", vp, "count", tasks.length, "TBT", out.viewports[vp].tbt, "aligned", offset !== null)
      await ctx.close()
    }
  }

  out.seconds = Math.round((Date.now() - t0) / 100) / 10
  results[suite] = out
  await writeFile(path.join(OUT, `${suite}.json`), JSON.stringify(out, null, 1) + "\n")
  log(`${suite} done in ${out.seconds}s`)
}
await browser.close()
