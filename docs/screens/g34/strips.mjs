#!/usr/bin/env node
/**
 * strips.mjs: lane G3/G4 gate captures for the About globe (docs/GLOBE-RUN.md GATE).
 *
 *   node docs/screens/g34/strips.mjs --url http://localhost:<port>     (server already running)
 *
 * Writes into docs/screens/g34/:
 *   about-desktop.png / about-mobile.png   /about with the globe in view after the intro settles
 *   intro-<vp>.png                         frame strip of the first-view intro (draw + follow + settle)
 *   usa-<vp>.png                           frame strip of the USA fly-to
 *   stop-desktop.png                       after clicking strip stop 03 (Mumbai): line lit to it, card
 *   reduced-desktop.png                    prefers-reduced-motion: line fully drawn, no flights
 *   nowebgl-desktop.png                    WebGL unavailable: strip + card only (RULES 11)
 *   touch-mobile.json                      scroll-hijack check: vertical swipe on the globe scrolls the
 *                                          page; a sideways swipe turns the globe and doesn't scroll
 *   perf.json                              globe canvas only: draw calls per rendered frame, rendered
 *                                          frames/s while the idle spin runs, rAF fps, frames off-screen,
 *                                          and whether the canvas exists before the stage nears the viewport
 * GPU: Chromium new-headless with ANGLE/Metal (same as scripts/shots.mjs), SwiftShader fallback.
 */
import { chromium } from "playwright"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

const ROOT = new URL("../../../", import.meta.url).pathname
const OUT = path.join(ROOT, "docs/screens/g34")
const argv = process.argv.slice(2)
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : d }
const BASE = opt("url", "http://localhost:3240").replace(/\/$/, "")
const log = (...a) => console.log("[g34]", ...a)

const VPS = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}

// Draw calls on the globe canvas only (the city canvas behind the page is not counted).
const PERF_INIT = () => {
  const st = { calls: 0, frames: [], t: [] }
  window.__g34 = st
  const wrap = (proto) => {
    if (!proto) return
    for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
      const orig = proto[name]
      if (!orig) continue
      proto[name] = function (...a) {
        const c = this.canvas
        if (c && c.isConnected && c.closest && c.closest("[data-globe-stage]")) st.calls++
        return orig.apply(this, a)
      }
    }
  }
  wrap(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype)
  wrap(window.WebGLRenderingContext && WebGLRenderingContext.prototype)
  const loop = (now) => {
    st.frames.push(st.calls); st.t.push(now); st.calls = 0
    if (st.frames.length > 900) { st.frames.shift(); st.t.shift() }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
// "No WebGL" for the globe island only: its probe runs on a detached canvas. A real no-WebGL
// browser also takes down the root layout's city canvas (CityStage has no guard; it throws and the
// page unmounts), which is outside this lane: docs/handoffs/g34-to-i.md §1.
const NO_WEBGL = () => {
  const orig = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...a) {
    return /webgl/i.test(String(type)) && !this.isConnected ? null : orig.call(this, type, ...a)
  }
}

async function launch() {
  try {
    const b = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })
    return { browser: b, mode: "chromium new-headless (ANGLE/Metal GPU)" }
  } catch (e) {
    log("GPU headless unavailable, SwiftShader fallback:", String(e.message).split("\n")[0])
    return { browser: await chromium.launch(), mode: "headless shell (SwiftShader)" }
  }
}

async function open(browser, vp, { reducedMotion = false, noWebGL = false, noJS = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: VPS[vp].width, height: VPS[vp].height }, ...VPS[vp], reducedMotion: reducedMotion ? "reduce" : "no-preference", javaScriptEnabled: !noJS })
  await ctx.addInitScript(PERF_INIT)
  if (noWebGL) await ctx.addInitScript(NO_WEBGL)
  const page = await ctx.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e.message || e)))
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()) })
  await page.goto(`${BASE}/about`, { waitUntil: "load", timeout: 120000 })
  await page.waitForTimeout(600)
  return { ctx, page, errors }
}

const canvasCount = (page) => page.evaluate(() => document.querySelectorAll("[data-globe-stage] canvas").length)

async function toStage(page, offset = 72) {
  await page.evaluate((off) => {
    const el = document.querySelector("[data-globe-stage]") ?? document.querySelector("[data-about-globe]")
    const r = el.getBoundingClientRect()
    window.scrollTo({ top: window.scrollY + r.top - off, behavior: "instant" })
  }, offset)
}

async function waitReady(page) {
  await page.waitForSelector("[data-globe-ready]", { timeout: 30000 })
  return Date.now()
}

async function shot(page, file, clipSel) {
  for (let i = 0; ; i++) {
    try {
      if (clipSel) {
        const box = await page.evaluate((sel) => {
          const r = document.querySelector(sel).getBoundingClientRect()
          return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: r.width, height: Math.min(r.height, window.innerHeight - Math.max(0, r.top)) }
        }, clipSel)
        await page.screenshot({ path: file, clip: box })
      } else await page.screenshot({ path: file })
      return
    } catch (e) {
      if (i >= 3) throw e
      await page.waitForTimeout(250)
    }
  }
}

/** Frames of a region at the given times (s) after t0 (ms). Returns [{t, file}]. */
async function frames(page, prefix, t0, times, clipSel) {
  const out = []
  for (const t of times) {
    const wait = t0 + t * 1000 - Date.now()
    if (wait > 0) await page.waitForTimeout(wait)
    const file = path.join(OUT, `${prefix}-${String(Math.round(t * 1000)).padStart(4, "0")}.png`)
    const at = (Date.now() - t0) / 1000
    await shot(page, file, clipSel)
    out.push({ t: at, file })
  }
  return out
}

async function sample(page, ms) {
  await page.evaluate(() => { const s = window.__g34; s.frames = []; s.t = [] })
  await page.waitForTimeout(ms)
  return page.evaluate(() => {
    const s = window.__g34
    const dur = (s.t[s.t.length - 1] - s.t[0]) / 1000
    const rendered = s.frames.filter((c) => c > 0)
    const sorted = [...rendered].sort((a, b) => a - b)
    return {
      rafFps: Math.round(((s.frames.length - 1) / dur) * 10) / 10,
      globeFramesPerS: Math.round((rendered.length / dur) * 10) / 10,
      drawCallsMedian: sorted[Math.floor(sorted.length / 2)] ?? 0,
      drawCallsMax: sorted[sorted.length - 1] ?? 0,
    }
  })
}

async function compose(browser, title, items, file, cellW) {
  const cells = await Promise.all(items.map(async (it) => ({
    label: it.label, src: `data:image/png;base64,${(await readFile(it.file)).toString("base64")}`,
  })))
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 600 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  await page.setContent(`<!doctype html><html><body style="margin:0;background:#050607;color:#EDEDED;font:12px ui-monospace,monospace">
    <div style="padding:12px 12px 4px">${title}</div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;padding:8px 12px 12px;width:${Math.min(items.length, 6) * (cellW + 8) + 16}px">
    ${cells.map((c) => `<figure style="margin:0;width:${cellW}px"><img src="${c.src}" style="display:block;width:${cellW}px;border:1px solid #2A2F36"><figcaption style="padding-top:4px;color:#7C828C">${c.label}</figcaption></figure>`).join("")}
    </div></body></html>`)
  await page.screenshot({ path: file, fullPage: true })
  await ctx.close()
}

async function main() {
  await mkdir(OUT, { recursive: true })
  const { browser, mode } = await launch()
  log(mode, BASE)
  const perf = { mode, base: BASE, when: new Date().toISOString(), viewports: {} }
  const frameFiles = []

  const only = opt("only", "")
  for (const vp of only ? [] : ["desktop", "mobile"]) {
    const { ctx, page, errors } = await open(browser, vp)
    const before = await canvasCount(page) // lazy: no canvas while the stage is far below
    await toStage(page, vp === "desktop" ? 72 : 64)
    const t0 = await waitReady(page)
    // Intro: 9 legs × 0.25 s, then a 1.1 s settle on "now".
    const clip = "[data-about-globe]"
    const intro = await frames(page, `f-intro-${vp}`, t0, [0.1, 0.5, 0.9, 1.3, 1.7, 2.1, 2.5, 3.0, 3.6, 4.2], clip)
    frameFiles.push(...intro.map((f) => f.file))
    await compose(browser, `/about ${vp} · intro: the line draws leg by leg (0.25 s each) with a camera follow, then settles on "now" (t from data-globe-ready, + ~0.2 s screenshot latency)`,
      intro.map((f) => ({ file: f.file, label: `t = ${f.t.toFixed(2)} s` })), path.join(OUT, `intro-${vp}.png`), vp === "desktop" ? 360 : 180)
    await page.waitForTimeout(1200)
    await shot(page, path.join(OUT, `about-${vp}.png`))
    const spin = await sample(page, 2000) // the idle spin renders every frame: worst case
    // USA fly-to, from the World view.
    await page.getByRole("button", { name: "World" }).click()
    await page.waitForTimeout(1500)
    await page.getByRole("button", { name: "USA" }).click()
    const t1 = Date.now()
    const usa = await frames(page, `f-usa-${vp}`, t1, [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.05, 1.3], clip)
    frameFiles.push(...usa.map((f) => f.file))
    await compose(browser, `/about ${vp} · World → USA fly-to (1.1 s, ease [.76,0,.24,1]); the idle spin stopped on the first chip click`,
      usa.map((f) => ({ file: f.file, label: `t = ${f.t.toFixed(2)} s` })), path.join(OUT, `usa-${vp}.png`), vp === "desktop" ? 360 : 180)
    const idle = await sample(page, 1000) // nothing moves after the flight: on-demand frames only
    if (vp === "desktop") {
      // A stop from the strip: Mumbai (03). Line lit up to it, legs after at 30%, card slides in.
      await page.locator('[data-about-globe] ol a[href="#chapter-mumbai"]').click()
      await page.waitForTimeout(1400)
      await shot(page, path.join(OUT, "stop-desktop.png"))
      // Keyboard: → from the focused strip link steps to 04.
      await page.keyboard.press("ArrowRight")
      await page.waitForTimeout(300)
      perf.keyboard = await page.evaluate(() => ({
        current: document.querySelector('[data-about-globe] ol a[aria-current="step"]')?.textContent,
        live: document.querySelector('[data-about-globe] [aria-live]')?.textContent,
        focused: document.activeElement?.getAttribute("href"),
        chapterActive: document.querySelector("[data-chapter][data-active]")?.id,
      }))
      await page.waitForTimeout(1300)
    }
    if (vp === "mobile") {
      // Scroll-hijack check with real touch gestures (CDP synthesizeScrollGesture, touch source).
      const cdp = await ctx.newCDPSession(page)
      const center = await page.evaluate(() => {
        const r = document.querySelector("[data-globe-stage] canvas").getBoundingClientRect()
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }
      })
      const y0 = await page.evaluate(() => window.scrollY)
      await cdp.send("Input.synthesizeScrollGesture", { x: center.x, y: center.y, yDistance: -240, xDistance: 0, gestureSourceType: "touch", speed: 800 })
      await page.waitForTimeout(500)
      const y1 = await page.evaluate(() => window.scrollY)
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), y0)
      await page.waitForTimeout(400)
      const a = path.join(OUT, "f-touch-before.png")
      await shot(page, a, "[data-globe-stage]")
      const y2 = await page.evaluate(() => window.scrollY)
      await cdp.send("Input.synthesizeScrollGesture", { x: center.x, y: center.y, xDistance: -160, yDistance: 0, gestureSourceType: "touch", speed: 600 })
      await page.waitForTimeout(900)
      const y3 = await page.evaluate(() => window.scrollY)
      const b = path.join(OUT, "f-touch-after.png")
      await shot(page, b, "[data-globe-stage]")
      const changed = await diff(browser, a, b)
      const touch = {
        verticalSwipeOnGlobe: { scrollYBefore: y0, scrollYAfter: y1, pageScrolled: y1 - y0 > 100 },
        sidewaysSwipeOnGlobe: { scrollYBefore: y2, scrollYAfter: y3, pageScrolled: Math.abs(y3 - y2) > 2, globePixelsChanged: changed },
      }
      await writeFile(path.join(OUT, "touch-mobile.json"), JSON.stringify(touch, null, 2) + "\n")
      log("touch", JSON.stringify(touch))
    }
    // Off-screen: back to the top, the globe should draw nothing.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }))
    await page.waitForTimeout(400)
    const off = await sample(page, 1000)
    perf.viewports[vp] = { canvasBeforeScroll: before, spin, afterFlightIdle: idle, offscreen: off, errors: [...new Set(errors)].slice(0, 10) }
    log(vp, JSON.stringify(perf.viewports[vp]))
    await ctx.close()
  }

  // Reduced motion: fully drawn, "now" active, no flights.
  if (!only) {
    const { ctx, page, errors } = await open(browser, "desktop", { reducedMotion: true })
    await toStage(page)
    await waitReady(page)
    await page.waitForTimeout(800)
    await shot(page, path.join(OUT, "reduced-desktop.png"))
    await page.getByRole("button", { name: "USA" }).click()
    await page.waitForTimeout(150)
    await shot(page, path.join(OUT, "reduced-usa-150ms.png"))
    perf.reducedMotion = { errors: [...new Set(errors)] }
    await ctx.close()
  }
  // No WebGL: the strip and the card are the content.
  {
    const { ctx, page, errors } = await open(browser, "desktop", { noWebGL: true })
    await toStage(page)
    await page.waitForTimeout(800)
    await shot(page, path.join(OUT, "nowebgl-desktop.png"))
    perf.noWebGL = await page.evaluate(() => ({
      stage: !!document.querySelector("[data-globe-stage]"),
      stripLinks: document.querySelectorAll("[data-about-globe] ol a[href^='#chapter-']").length,
      card: !!document.querySelector("[data-globe-card]"),
    }))
    perf.noWebGL.errors = [...new Set(errors)]
    await ctx.close()
  }
  // No JS at all: the server HTML (strip of links + the "now" card; the empty stage is hidden).
  {
    const { ctx, page } = await open(browser, "desktop", { noJS: true })
    await page.locator("[data-about-globe]").scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    await shot(page, path.join(OUT, "nojs-desktop.png"))
    perf.noJS = {
      stageVisible: await page.locator("[data-globe-stage]").isVisible(),
      stripLinks: await page.locator("[data-about-globe] ol a[href^='#chapter-']").count(),
      card: await page.locator("[data-globe-card]").count(),
    }
    await ctx.close()
  }
  const perfFile = path.join(OUT, "perf.g34.json")
  if (only) {
    try { Object.assign(perf, { ...JSON.parse(await readFile(perfFile, "utf8")), noWebGL: perf.noWebGL, noJS: perf.noJS }) } catch { /* first run */ }
  }
  await writeFile(perfFile, JSON.stringify(perf, null, 2) + "\n")
  log("frames:", frameFiles.length, "→ composed into intro-*.png / usa-*.png")
  await browser.close()
}

/** Pixels that differ between two same-size PNGs (decoded in a page canvas). */
async function diff(browser, a, b) {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const [da, db] = await Promise.all([a, b].map(async (f) => `data:image/png;base64,${(await readFile(f)).toString("base64")}`))
  const n = await page.evaluate(async ([sa, sb]) => {
    const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = s })
    const [ia, ib] = await Promise.all([load(sa), load(sb)])
    const w = Math.min(ia.width, ib.width), h = Math.min(ia.height, ib.height)
    const px = (img) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.drawImage(img, 0, 0); return g.getImageData(0, 0, w, h).data }
    const pa = px(ia), pb = px(ib)
    let k = 0
    for (let i = 0; i < pa.length; i += 4) if (Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2]) > 24) k++
    return k
  }, [da, db])
  await ctx.close()
  return n
}

main().catch((e) => { console.error(e); process.exit(1) })
