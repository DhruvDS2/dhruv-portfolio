#!/usr/bin/env node
/**
 * strips.mjs — lane T2 ride frame strips (docs/RIDE-RUN.md QA: About→Experience, Interests→Life,
 * desktop 1440×900 and phone 390×844).
 *
 *   node docs/screens/t2/strips.mjs --url http://localhost:3101 [--out docs/screens/t2] [--trips a>b,c>d]
 *
 * Needs a running `next dev` (it never starts one: take the shared dev-server lock first,
 * decision #20). Opens /dev/ride, which drives the live map through useCityApi() with a gsap
 * timeline built from rideSchedule(); window.__rideDemo.seek(t) scrubs it. Per trip and viewport:
 * 8 frames (map, mid-descend, platform, 5 across the ride), each held a few frames before the
 * capture, then one strip PNG with the timeline readout under each frame.
 * Also writes ride-perf.json: WebGL draw calls per frame (counted like scripts/shots.mjs) at the map
 * view and at every captured pose, and the FPS of one real-time playback per trip.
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
if (!BASE) { console.error("usage: node docs/screens/t2/strips.mjs --url http://localhost:<port>"); process.exit(1) }
const OUT = path.resolve(opt("out", path.dirname(new URL(import.meta.url).pathname)))
const TRIPS = opt("trips", "about>experience,interests>life").split(",")
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, dsf: 1, cellH: 300 },
  { name: "phone", width: 390, height: 844, dsf: 2, cellH: 420 },
]
const log = (...a) => console.log("[t2 strips]", ...a)

// WebGL draw calls per animation frame, on-page canvases only (same counter as scripts/shots.mjs).
const PERF_INIT = () => {
  const st = { calls: 0, frames: [], t: [] }
  window.__t2Perf = st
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
  const loop = (now) => {
    st.frames.push(st.calls); st.t.push(now)
    if (st.frames.length > 600) { st.frames.shift(); st.t.shift() }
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

// Hold the pose for `frames` animation frames; return the median draw calls over them.
async function settle(page, frames = 12) {
  return page.evaluate(async (n) => {
    const st = window.__t2Perf
    const raf = () => new Promise(r => requestAnimationFrame(r))
    for (let i = 0; i < 3; i++) await raf()
    const start = st.frames.length
    for (let i = 0; i < n; i++) await raf()
    const got = st.frames.slice(start).filter(c => c > 0).sort((a, b) => a - b)
    return got.length ? got[Math.floor(got.length / 2)] : 0
  }, frames)
}

async function captureViewport(browser, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dsf })
  await ctx.addInitScript(PERF_INIT)
  const page = await ctx.newPage()
  const errors = []
  page.on("pageerror", e => errors.push(String(e.message || e)))
  page.on("console", m => { if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`) })
  await page.goto(`${BASE}/dev/ride`, { waitUntil: "commit", timeout: 180000 })
  await page.waitForFunction(() => window.__rideDemo?.ready(), null, { timeout: 180000, polling: 250 })
  await page.waitForTimeout(2500) // the intro (planes, lines, rise) has finished
  const out = { viewport: vp.name, trips: [], errors }
  for (const trip of TRIPS) {
    const sel = await page.evaluate((id) => window.__rideDemo.select(id), trip)
    if (!sel) { log(`no trip ${trip}`); continue }
    await page.waitForFunction((id) => window.__rideDemo?.ready(), trip)
    const s = sel.schedule
    const times = [0, s.descend * 0.5, s.descend, ...[0.15, 0.35, 0.55, 0.75, 1].map(f => s.descend + f * s.ride)]
    const frames = []
    for (let k = 0; k < times.length; k++) {
      await page.evaluate((t) => window.__rideDemo.seek(t), times[k])
      const calls = await settle(page)
      const file = path.join(OUT, "frames", `${trip.replace(/[>:]/g, "-")}-${vp.name}-${k}.jpg`)
      await page.screenshot({ path: file, type: "jpeg", quality: 82 })
      const readout = await page.evaluate(() => document.querySelector("pre")?.textContent ?? "")
      frames.push({ t: Math.round(times[k] * 1000) / 1000, calls, file, readout })
    }
    // Real-time playback: FPS and the worst frame's draw calls.
    await page.evaluate(() => { window.__rideDemo.seek(0); const s = window.__t2Perf; s.frames = []; s.t = [] })
    const playMs = Math.ceil(sel.duration * 1000) + 300
    await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find(x => x.textContent === "Play"); b?.click() })
    await page.waitForTimeout(playMs)
    const play = await page.evaluate(() => {
      const s = window.__t2Perf
      const dur = (s.t[s.t.length - 1] - s.t[0]) / 1000
      const fr = s.frames.slice(1).filter(c => c > 0)
      return { fps: dur > 0 ? Math.round(((s.frames.length - 1) / dur) * 10) / 10 : 0, callsMax: Math.max(0, ...fr), callsMin: Math.min(...fr) }
    })
    await page.evaluate(() => window.__rideDemo.seek(0))
    out.trips.push({ trip, legs: sel.legs, schedule: { descend: s.descend, ride: s.ride, moving: s.moving, total: s.total, transfers: s.transfers, phone: s.phone }, frames, play })
    log(`${vp.name} ${trip}: ${frames.map(f => f.calls).join("/")} calls, playback ${play.fps} fps (max ${play.callsMax} calls)`)
  }
  await ctx.close()
  return out
}

async function strip(browser, vpRes, vp, trip, file) {
  const cells = await Promise.all(trip.frames.map(async (f, k) => {
    const uri = `data:image/jpeg;base64,${(await readFile(f.file)).toString("base64")}`
    const label = ["map (pose 0/0)", "descend ½", "platform (descend 1)", "ride 15%", "ride 35%", "ride 55%", "ride 75%", "arrive (ride 1)"][k] ?? `#${k}`
    return `<figure><img src="${uri}" style="height:${vp.cellH}px"/><figcaption><b>${label}</b> · t ${f.t.toFixed(2)} s · ${f.calls} calls<br/>${f.readout.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</figcaption></figure>`
  }))
  const s = trip.schedule
  const html = `<html><body style="margin:0;background:#111;color:#ddd;font:11px ui-monospace,Menlo,monospace">
    <style>figure{margin:0 6px 8px 0;display:inline-block;vertical-align:top;max-width:${Math.round(vp.cellH * vp.width / vp.height)}px}
    figcaption{padding:4px 0;white-space:normal;line-height:1.4}h1{font-size:13px;margin:0;padding:8px}.row{padding:0 8px;white-space:normal}</style>
    <h1>T2 ride · ${trip.trip} · ${vp.name} ${vp.width}×${vp.height} · descend ${s.descend.toFixed(2)} s + ride ${s.ride.toFixed(2)} s = ${s.total.toFixed(2)} s · ${s.transfers} transfer(s) · playback ${trip.play.fps} fps, ≤ ${trip.play.callsMax} calls<br/>${trip.legs.join(" · ")}</h1>
    <div class="row">${cells.join("")}</div></body></html>`
  const ctx = await browser.newContext({ viewport: { width: vp.name === "phone" ? 1100 : 1520, height: 600 } })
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
    for (const t of r.trips) {
      const file = path.join(OUT, `strip-${t.trip.replace(/[>:]/g, "-")}-${vp.name}.png`)
      await strip(browser, r, vp, t, file)
      log(`strip → ${path.relative(process.cwd(), file)}`)
    }
  }
} finally {
  await browser.close()
}
for (const v of results.viewports) for (const t of v.trips) for (const f of t.frames) f.file = path.relative(OUT, f.file)
await writeFile(path.join(OUT, "ride-perf.json"), JSON.stringify(results, null, 2) + "\n")
log(`perf → ${path.relative(process.cwd(), path.join(OUT, "ride-perf.json"))}`)
