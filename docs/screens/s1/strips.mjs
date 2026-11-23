#!/usr/bin/env node
/**
 * strips.mjs — lane S1 station dive frame strips (desktop 1440×900 and phone 390×844) + perf.
 *
 *   node docs/screens/s1/strips.mjs --url http://localhost:3141 [--out docs/screens/s1] [--trip about>experience]
 *
 * Needs a running `next dev` (it never starts one: take the shared dev-server lock first, decision
 * #20). Opens /dev/dive, which plays ONE gsap timeline on a live map: T2's ride → S2's DIVE + FOLD
 * (setDivePose with the eased numbers S2 writes to the DOM), then BACK (unfold → undive). Per viewport:
 * 10 frames (map, arrival, dive ¼ ½ ¾, dived, fold ½, folded, undive ½, back at the map) + the
 * deep-link end state, one strip PNG with the readout under each frame.
 * Also writes dive-perf.json:
 *   - draw calls per frame (counted like scripts/shots.mjs: DOM canvases only) at every frame;
 *   - at the folded pose: rendered frames per second and calls per rendered frame with the band
 *     region (scissor + 30 fps) vs the full canvas, GPU ms per frame when the browser exposes
 *     EXT_disjoint_timer_query_webgl2, and rendered fps with the band scrolled off-screen (paused);
 *   - one real-time playback of ride → dive → fold (fps, worst frame's calls).
 */
import { chromium } from "playwright"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

const argv = process.argv.slice(2)
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def
}
const BASE = opt("url")
if (!BASE) { console.error("usage: node docs/screens/s1/strips.mjs --url http://localhost:<port>"); process.exit(1) }
const OUT = path.resolve(opt("out", path.dirname(new URL(import.meta.url).pathname)))
const TRIP = opt("trip", "about>experience")
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, dsf: 1, cellH: 300 },
  { name: "phone", width: 390, height: 844, dsf: 2, cellH: 420 },
]
const log = (...a) => console.log("[s1 strips]", ...a)

// Draw calls per animation frame (on-page canvases only), and GPU time per rendered frame where the
// browser has EXT_disjoint_timer_query_webgl2: a TIME_ELAPSED query opens at a frame's first clear and
// closes in a microtask (after r3f's synchronous render loop for that frame).
const PERF_INIT = () => {
  const st = { calls: 0, frames: [], t: [], gpu: [], gpuAvailable: null, pending: [] }
  window.__s1Perf = st
  const wrap = (proto) => {
    if (!proto) return
    for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
      const orig = proto[name]
      if (!orig) continue
      proto[name] = function (...a) { if (this.canvas && this.canvas.isConnected) st.calls++; return orig.apply(this, a) }
    }
  }
  wrap(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype)
  wrap(window.WebGLRenderingContext && WebGLRenderingContext.prototype)
  const P = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype
  if (P) {
    const clear = P.clear
    let open = false
    P.clear = function (...a) {
      if (!open && this.canvas && this.canvas.isConnected) {
        const ext = this.__s1Timer ?? (this.__s1Timer = this.getExtension("EXT_disjoint_timer_query_webgl2") || false)
        if (st.gpuAvailable === null) st.gpuAvailable = !!ext
        if (ext) {
          const q = this.createQuery()
          this.beginQuery(ext.TIME_ELAPSED_EXT, q)
          open = true
          const gl = this
          queueMicrotask(() => { gl.endQuery(ext.TIME_ELAPSED_EXT); open = false; st.pending.push({ gl, ext, q }) })
        }
      }
      return clear.apply(this, a)
    }
  }
  const poll = () => {
    st.pending = st.pending.filter(({ gl, ext, q }) => {
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) st.gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6)
      gl.deleteQuery(q)
      return false
    })
  }
  const loop = (now) => {
    poll()
    st.frames.push(st.calls); st.t.push(now) // unbounded: callers slice from an index (a few k numbers per run)
    st.calls = 0
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}

async function launch() {
  try {
    return { browser: await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] }), mode: "chromium new-headless (ANGLE/Metal GPU)" }
  } catch (e) {
    log("GPU headless unavailable, falling back to SwiftShader:", String(e.message).split("\n")[0])
    return { browser: await chromium.launch(), mode: "headless shell (SwiftShader, FPS not representative)" }
  }
}

// Hold the pose for `frames` animation frames; the median draw calls over the frames that rendered.
async function settle(page, frames = 14) {
  return page.evaluate(async (n) => {
    const st = window.__s1Perf
    const raf = () => new Promise(r => requestAnimationFrame(r))
    for (let i = 0; i < 3; i++) await raf()
    const start = st.frames.length
    for (let i = 0; i < n; i++) await raf()
    const got = st.frames.slice(start).filter(c => c > 0).sort((a, b) => a - b)
    return got.length ? got[Math.floor(got.length / 2)] : 0
  }, frames)
}

// Rendered frames per second, calls per rendered frame, GPU ms (if any) over `ms` of wall time.
async function measure(page, ms = 2000) {
  return page.evaluate(async (dur) => {
    const st = window.__s1Perf
    const raf = () => new Promise(r => requestAnimationFrame(r))
    await raf(); await raf()
    const f0 = st.frames.length, g0 = st.gpu.length, t0 = performance.now()
    await new Promise(r => setTimeout(r, dur))
    await raf(); await raf()
    const secs = (performance.now() - t0) / 1000
    const fr = st.frames.slice(f0)
    const rendered = fr.filter(c => c > 0).sort((a, b) => a - b)
    const gpu = st.gpu.slice(g0).sort((a, b) => a - b)
    const med = (a) => (a.length ? a[Math.floor(a.length / 2)] : null)
    return {
      rafFps: Math.round((fr.length / secs) * 10) / 10,
      renderedFps: Math.round((rendered.length / secs) * 10) / 10,
      callsPerFrame: med(rendered),
      callsPerSecond: Math.round(rendered.reduce((s, c) => s + c, 0) / secs),
      gpuMsPerFrame: gpu.length ? Math.round(med(gpu) * 1000) / 1000 : null,
      gpuMsPerSecond: gpu.length ? Math.round(gpu.reduce((s, x) => s + x, 0) / secs * 100) / 100 : null,
      gpuAvailable: st.gpuAvailable,
    }
  }, ms)
}

async function shot(page, vp, key, label) {
  const calls = await settle(page)
  const file = path.join(OUT, "frames", `${TRIP.replace(/[>:]/g, "-")}-${vp.name}-${key}.jpg`)
  await page.screenshot({ path: file, type: "jpeg", quality: 84 })
  const readout = await page.evaluate(() => document.querySelector("[data-dive-controls] pre")?.textContent ?? "")
  const pose = await page.evaluate(() => window.__diveDemo.pose())
  log(`${vp.name} ${key}: ${calls} calls · ${readout}`)
  return { key, label, calls, file, readout, pose }
}

async function captureViewport(browser, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dsf })
  await ctx.addInitScript(PERF_INIT)
  const page = await ctx.newPage()
  const errors = []
  page.on("pageerror", e => errors.push(String(e.message || e)))
  page.on("console", m => { if (m.type() === "error") errors.push(`${m.type()}: ${m.text()}`) })
  await page.goto(`${BASE}/dev/dive`, { waitUntil: "commit", timeout: 180000 })
  await page.waitForFunction(() => window.__diveDemo?.ready(), null, { timeout: 180000, polling: 250 })
  await page.waitForTimeout(3000) // the intro (planes, lines, rise) has finished
  // Hide the dev controls in the captures (the readout still goes under each frame).
  await page.addStyleTag({ content: "[data-dive-controls]{visibility:hidden!important}" })

  const built = await page.evaluate((id) => window.__diveDemo.select(id), TRIP)
  if (!built) throw new Error(`no trip ${TRIP}`)
  await page.waitForFunction(() => window.__diveDemo?.ready())
  const L = built.labels
  const out = { viewport: vp.name, trip: TRIP, timeline: { duration: built.duration, labels: L, ride: built.ride }, frames: [], errors }
  const seek = (t) => page.evaluate((x) => window.__diveDemo.seek(x), t)

  // Map view (perf baseline: must stay at the default view's draw calls).
  await seek(0)
  out.frames.push(await shot(page, vp, "0-map", "map (pose 0/0)"))
  out.mapPerf = await measure(page, 1500)
  // Through the ride to the arrival (sequential seeks: the dive measures its origin after the ride).
  // The last rendered frame before the dive must be the arrival: the DIVE clip grows from
  // getStationRect, which projects with the camera of the last rendered frame (≤ 1 frame old in play).
  for (const f of [0.35, 0.7]) { await seek(L.ride + f * (L["ride:end"] - L.ride)); await settle(page, 4) }
  await seek(L["ride:end"] - 0.0005); await settle(page, 4)
  await seek(L["ride:end"])
  out.frames.push(await shot(page, vp, "1-arrive", "arrival (ride 1, dive 0)"))
  const dive = (f) => L.dive + f * (L["dive:end"] - L.dive)
  for (const [k, f] of [["2-dive25", 0.25], ["3-dive50", 0.5], ["4-dive75", 0.75]]) { await seek(dive(f)); out.frames.push(await shot(page, vp, k, `dive ${f * 100}%`)) }
  await seek(L["dive:end"])
  out.frames.push(await shot(page, vp, "5-dived", "dived (dive 1, band 0)"))
  await seek(L.fold + 0.5 * (L["fold:end"] - L.fold))
  out.frames.push(await shot(page, vp, "6-fold50", "fold ½"))
  await seek(built.duration)
  out.frames.push(await shot(page, vp, "7-folded", "folded (band 1, region on)"))

  // Perf at the folded pose: band region (scissor + 30 fps) vs full canvas, and the band off-screen.
  out.foldedPerf = { region: await measure(page) }
  await page.evaluate(() => window.__diveDemo.setRegion(false))
  out.foldedPerf.fullCanvas = await measure(page)
  await page.evaluate(() => window.__diveDemo.setRegion(true))
  const bandH = await page.evaluate(() => document.querySelector("[data-station-window]")?.offsetHeight ?? 0)
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), bandH + 40)
  out.foldedPerf.bandOffScreen = await measure(page, 1500)
  await page.evaluate(() => window.scrollTo({ top: Math.round(window.innerHeight * 0.1), behavior: "instant" }))
  out.foldedPerf.bandHalfScrolled = await measure(page, 1500)
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }))
  await settle(page, 6)

  // BACK: unfold → undive (the ride is reset at its start, invisibly).
  const back = await page.evaluate(() => window.__diveDemo.back())
  const seekBack = (t) => page.evaluate((x) => window.__diveDemo.seekBack(x), t)
  await seekBack(back.labels["unfold:end"])
  await settle(page, 4)
  await seekBack(back.labels.undive + 0.5 * (back.labels["undive:end"] - back.labels.undive))
  out.frames.push(await shot(page, vp, "8-undive50", "back: undive ½"))
  await seekBack(back.duration)
  out.frames.push(await shot(page, vp, "9-map", "back at the map"))
  await page.evaluate(() => { const s = window.__s1Perf; s.frames.length = 0; s.t.length = 0; s.gpu.length = 0 })
  out.backPerf = await measure(page, 1500)

  // Deep link: the end state, no animation.
  await page.evaluate(() => window.__diveDemo.deepLink())
  out.frames.push(await shot(page, vp, "10-deeplink", "deep link (no animation)"))

  // Real-time playback of ride → dive → fold.
  await page.evaluate((id) => window.__diveDemo.select(id), TRIP)
  await page.waitForFunction(() => window.__diveDemo?.ready())
  await settle(page, 4)
  await page.evaluate(() => { const s = window.__s1Perf; s.frames = []; s.t = []; s.gpu = [] })
  await page.evaluate(() => { const b = [...document.querySelectorAll("[data-dive-controls] button")].find(x => x.textContent === "Play"); b?.click() })
  await page.waitForTimeout(Math.ceil(built.duration * 1000) + 200)
  out.play = await page.evaluate((divAt) => {
    const s = window.__s1Perf
    const dur = (s.t[s.t.length - 1] - s.t[0]) / 1000
    const fr = s.frames.slice(1).filter(c => c > 0)
    // Frames from the dive's start on (ride frames are T2's): the calls during the dive + fold.
    const t0 = s.t[0]
    const late = s.frames.filter((c, i) => c > 0 && (s.t[i] - t0) / 1000 >= divAt)
    return {
      fps: dur > 0 ? Math.round(((s.frames.length - 1) / dur) * 10) / 10 : 0,
      callsMax: Math.max(0, ...fr), callsMin: Math.min(...fr),
      diveFoldCallsMax: Math.max(0, ...late),
    }
  }, L.dive)
  log(`${vp.name}: playback ${out.play.fps} fps, ≤ ${out.play.callsMax} calls (dive + fold ≤ ${out.play.diveFoldCallsMax})`)
  await ctx.close()
  return out
}

async function strip(browser, r, vp, file) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;")
  const cells = await Promise.all(r.frames.map(async (f) => {
    const uri = `data:image/jpeg;base64,${(await readFile(f.file)).toString("base64")}`
    return `<figure><img src="${uri}" style="height:${vp.cellH}px"/><figcaption><b>${esc(f.label)}</b> · ${f.calls} calls<br/>${esc(f.readout)}</figcaption></figure>`
  }))
  const p = r.foldedPerf
  const perf = (m) => `${m.renderedFps} fps rendered, ${m.callsPerFrame ?? 0} calls/frame, ${m.callsPerSecond} calls/s${m.gpuMsPerFrame != null ? `, GPU ${m.gpuMsPerFrame} ms/frame (${m.gpuMsPerSecond} ms/s)` : ""}`
  const html = `<html><body style="margin:0;background:#111;color:#ddd;font:11px ui-monospace,Menlo,monospace">
    <style>figure{margin:0 6px 8px 0;display:inline-block;vertical-align:top;max-width:${Math.round(vp.cellH * vp.width / vp.height)}px}
    figcaption{padding:4px 0;white-space:normal;line-height:1.4}h1{font-size:13px;margin:0;padding:8px;line-height:1.5}.row{padding:0 8px;white-space:normal}</style>
    <h1>S1 station dive · ${esc(r.trip)} · ${vp.name} ${vp.width}×${vp.height} · ride ${r.timeline.ride.total.toFixed(2)} s → dive 0.95 s → fold 0.8 s (+ rows) = ${r.timeline.duration.toFixed(2)} s · playback ${r.play.fps} fps, ≤ ${r.play.callsMax} calls<br/>
    map view: ${perf(r.mapPerf)} · folded, band region: ${perf(p.region)} · folded, full canvas: ${perf(p.fullCanvas)} · band off-screen: ${p.bandOffScreen.renderedFps} fps</h1>
    <div class="row">${cells.join("")}</div></body></html>`
  const ctx = await browser.newContext({ viewport: { width: vp.name === "phone" ? 1240 : 1560, height: 600 } })
  const page = await ctx.newPage()
  await page.setContent(html, { waitUntil: "load" })
  await page.screenshot({ path: file, fullPage: true })
  await ctx.close()
}

await mkdir(path.join(OUT, "frames"), { recursive: true })
const { browser, mode } = await launch()
log(mode)
const results = { when: new Date().toISOString(), base: BASE, mode, viewports: [] }
try {
  for (const vp of VIEWPORTS) {
    const r = await captureViewport(browser, vp)
    results.viewports.push(r)
    const file = path.join(OUT, `strip-${TRIP.replace(/[>:]/g, "-")}-${vp.name}.png`)
    await strip(browser, r, vp, file)
    log(`strip → ${path.relative(process.cwd(), file)}`)
  }
} finally {
  await browser.close()
}
for (const v of results.viewports) for (const f of v.frames) f.file = path.relative(OUT, f.file)
await writeFile(path.join(OUT, "dive-perf.json"), JSON.stringify(results, null, 2) + "\n")
log(`perf → ${path.relative(process.cwd(), path.join(OUT, "dive-perf.json"))}`)
