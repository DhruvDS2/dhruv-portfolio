#!/usr/bin/env node
// Lane S5 phone strips + gesture checks + fps (docs/TRANSITIONS-RUN.md §B).
//   node docs/screens/s5/strips.mjs [--url http://localhost:3607]
// Needs a running `next dev` for this checkout with <PhoneNav /> mounted in the root layout and the
// section routes in place. On lane/s5-phone neither was merged yet, so S5 ran it with an uncommitted
// scaffold (PhoneNav in layout.tsx, top Nav max-md:hidden, a stub app/[section]/page.tsx whose 30vh
// band uses useSwipeBack); docs/handoffs/s5-to-i.md #2. Touch is real Chromium touch input (CDP
// Input.dispatchTouchEvent), not synthetic DOM events. Every request that isn't the dev server is
// aborted (builds and checks stay on localhost; the Google Fonts link falls back to system fonts).
import { chromium } from "playwright"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

const argv = process.argv.slice(2)
const BASE = argv.includes("--url") ? argv[argv.indexOf("--url") + 1] : "http://localhost:3607"
const OUT = path.dirname(new URL(import.meta.url).pathname)
const SIZES = [
  { name: "390x844", width: 390, height: 844, tapChip: "Experience" },
  { name: "430x932", width: 430, height: 932, tapChip: "About" },
]
const log = (...a) => console.log("[s5]", ...a)

// Draw calls per frame + FPS (same counter as scripts/shots.mjs).
const PERF_INIT = () => {
  const st = { calls: 0, frames: [], t: [] }
  window.__s5Perf = st
  const wrap = (proto) => {
    if (!proto) return
    for (const name of ["drawArrays", "drawElements", "drawArraysInstanced", "drawElementsInstanced"]) {
      const orig = proto[name]; if (!orig) continue
      proto[name] = function (...a) { st.calls++; return orig.apply(this, a) }
    }
  }
  wrap(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype)
  wrap(window.WebGLRenderingContext && WebGLRenderingContext.prototype)
  const loop = (now) => { st.frames.push(st.calls); st.t.push(now); if (st.frames.length > 900) { st.frames.shift(); st.t.shift() } st.calls = 0; requestAnimationFrame(loop) }
  requestAnimationFrame(loop)
}

const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })
async function newPhone(vp, dsf = 3) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: dsf, isMobile: true, hasTouch: true })
  await ctx.route(u => !u.href.startsWith(BASE), r => r.abort())
  await ctx.addInitScript(PERF_INIT)
  // Hide the Next.js dev-tools badge (dev only): it sits on top of the "About" chip.
  await ctx.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const s = document.createElement("style"); s.textContent = "nextjs-portal{display:none!important}"; document.head.appendChild(s)
  }))
  const page = await ctx.newPage()
  const errors = []
  page.on("pageerror", e => errors.push(String(e.message || e)))
  page.on("console", m => { if (m.type() === "error" && !/ERR_FAILED/.test(m.text())) errors.push(m.text()) })
  const cdp = await ctx.newCDPSession(page)
  const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
  return { ctx, page, errors, touch }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
async function drag(touch, from, to, steps = 12, stepMs = 16, mid) {
  await touch("touchStart", [from])
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    await touch("touchMove", [[from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]])
    if (mid && i === Math.round(steps * 0.7)) await mid()
    await sleep(stepMs)
  }
  await touch("touchEnd", [])
}
async function pinch(touch, c, d0, d1, steps = 14) {
  const pts = d => [[c[0], c[1] - d / 2], [c[0], c[1] + d / 2]]
  await touch("touchStart", pts(d0))
  for (let i = 1; i <= steps; i++) { await touch("touchMove", pts(d0 + (d1 - d0) * (i / steps))); await sleep(16) }
  await touch("touchEnd", [])
}
async function tapAt(touch, p) { await touch("touchStart", [p]); await sleep(40); await touch("touchEnd", []) }
const camState = (page) => page.evaluate(() => {
  const c = document.querySelector("canvas")
  return {
    path: location.pathname, scrollY: Math.round(scrollY),
    touchAction: c ? getComputedStyle(c).touchAction : null,
    canvasDpr: c ? +(c.width / c.clientWidth).toFixed(2) : null,
    gestures: document.documentElement.dataset.cityGestures ?? "on",
    sheet: document.querySelector("[data-phone-sheet]")?.getAttribute("data-phone-sheet") ?? null,
  }
})
async function perf(page, ms = 3000) {
  await page.evaluate(() => { const s = window.__s5Perf; s.frames = []; s.t = [] })
  await page.waitForTimeout(ms)
  return page.evaluate(() => {
    const s = window.__s5Perf, fr = s.frames.slice(1).filter(c => c > 0).sort((a, b) => a - b)
    return { fps: Math.round(((s.frames.length - 1) / ((s.t.at(-1) - s.t[0]) / 1000)) * 10) / 10, drawCallsMedian: fr[Math.floor(fr.length / 2)] ?? 0, frames: s.frames.length }
  })
}
async function montage(cells, file, title) {
  const imgs = await Promise.all(cells.map(async c => `<figure><img src="data:image/png;base64,${(await readFile(c.file)).toString("base64")}" style="height:560px"/><figcaption>${c.label}</figcaption></figure>`))
  const html = `<html><body style="margin:0;background:#111;color:#ddd;font:12px ui-monospace,Menlo,monospace"><style>figure{margin:0 10px 10px 0;display:inline-block;vertical-align:top;width:min-content}figcaption{padding:5px 0;white-space:normal}</style><h1 style="font-size:14px;margin:0;padding:10px 10px 6px">${title}</h1><div style="white-space:nowrap;padding:0 10px">${imgs.join("")}</div></body></html>`
  const ctx = await browser.newContext({ viewport: { width: 900, height: 600 } }); const p = await ctx.newPage()
  await p.setContent(html, { waitUntil: "load" }); await p.screenshot({ path: file, fullPage: true }); await ctx.close()
}

await mkdir(OUT, { recursive: true })
// Warm-up (compile routes, fetch data).
{ const { ctx, page } = await newPhone(SIZES[0]); await page.goto(BASE + "/", { waitUntil: "load", timeout: 180000 }); await page.goto(BASE + "/about", { waitUntil: "load", timeout: 180000 }); await page.waitForTimeout(3000); await ctx.close() }

const report = { when: new Date().toISOString(), base: BASE, sizes: {} }
for (const vp of SIZES) {
  const r = report.sizes[vp.name] = { steps: [] }
  const { ctx, page, errors, touch } = await newPhone(vp)
  const shot = async (key, label) => { const file = path.join(OUT, `${vp.name}-${key}.png`); await page.screenshot({ path: file }); r.steps.push({ key, label, file: path.relative(OUT, file), state: await camState(page) }); log(vp.name, key, JSON.stringify(r.steps.at(-1).state)) }

  // ── Strip: tap → page → swipe back ──
  await page.goto(BASE + "/", { waitUntil: "load", timeout: 180000 })
  await page.waitForTimeout(5000)
  r.perfMap = await perf(page)
  await shot("1-map", "1 · map: portrait framing, collapsed sheet")
  const grab = await page.locator("[data-phone-sheet] button[aria-expanded]").boundingBox()
  await tapAt(touch, [grab.x + grab.width / 2, grab.y + grab.height / 2])
  await page.waitForTimeout(600)
  await shot("2-sheet-open", "2 · tap the grabber: sheet expanded")
  await drag(touch, [vp.width / 2, vp.height - 300], [vp.width / 2, vp.height - 120], 10)
  await page.waitForTimeout(500)
  const chip = await page.locator("[data-phone-sheet] a", { hasText: vp.tapChip }).boundingBox()
  await shot("3-sheet-closed", `3 · drag down: collapsed; tap “${vp.tapChip}”`)
  await tapAt(touch, [chip.x + chip.width / 2, chip.y + chip.height / 2])
  await page.waitForURL(u => u.pathname !== "/", { timeout: 20000 })
  await page.waitForTimeout(1200)
  await shot("4-page", "4 · page (stub shell): Back to map pill, active chip")
  // Scroll the page with a one-finger swipe up on the panel: never hijacked.
  await drag(touch, [vp.width / 2, vp.height * 0.7], [vp.width / 2, vp.height * 0.35], 10)
  await page.waitForTimeout(700)
  r.pageScrollAfterSwipeUp = (await camState(page)).scrollY
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300)
  await drag(touch, [vp.width / 2, 40], [vp.width / 2, 200], 14, 18, () => shot("5-swipe", "5 · swipe down on the band (mid-pull)"))
  await page.waitForURL(u => u.pathname === "/", { timeout: 20000 })
  await page.waitForTimeout(3500)
  await shot("6-back", "6 · back on the map (history.back)")
  r.errors = [...new Set(errors)]
  await montage(r.steps.map(s => ({ file: path.join(OUT, s.file), label: s.label })), path.join(OUT, `strip-${vp.name}.png`), `S5 phone strip · ${vp.width}×${vp.height} @3x · tap → page → swipe back`)
  await ctx.close()

  // ── Gestures on the map ──
  const g = r.gestures = []
  const G = await newPhone(vp)
  const gshot = async (key, label) => { const file = path.join(OUT, `${vp.name}-g${key}.png`); await G.page.screenshot({ path: file }); const st = await camState(G.page); g.push({ key, label, file: path.relative(OUT, file), state: st }); log(vp.name, "g" + key, JSON.stringify(st)) }
  await G.page.goto(BASE + "/", { waitUntil: "load", timeout: 180000 })
  await G.page.waitForTimeout(5000)
  await gshot("1-default", "default view (touch-action pan-y)")
  await drag(G.touch, [vp.width / 2, vp.height * 0.75], [vp.width / 2, vp.height * 0.55], 8)
  await G.page.waitForTimeout(500)
  await gshot("2-scroll", "one finger at the default view: the page scrolls")
  await G.page.evaluate(() => window.scrollTo(0, 0)); await G.page.waitForTimeout(400)
  const ts = [vp.width * 0.45, vp.height * 0.62]
  await tapAt(G.touch, ts); await sleep(90); await tapAt(G.touch, ts)
  await G.page.waitForTimeout(500)
  await gshot("3-doubletap", "double tap: 2× at the tap (touch-action none)")
  await drag(G.touch, [vp.width * 0.5, vp.height * 0.7], [vp.width * 0.3, vp.height * 0.5], 12)
  await G.page.waitForTimeout(400)
  await gshot("4-pan", "one finger once zoomed: pan")
  await pinch(G.touch, [vp.width / 2, vp.height * 0.55], 260, 90)
  await G.page.waitForTimeout(500)
  await gshot("5-pinch-out", "pinch in (fingers together): zoom out toward the midpoint")
  await pinch(G.touch, [vp.width * 0.55, vp.height * 0.6], 80, 240)
  await G.page.waitForTimeout(500)
  await gshot("6-pinch-in", "pinch out (fingers apart): zoom in toward the midpoint")
  g.errors = [...new Set(G.errors)]
  await montage(g.map(s => ({ file: path.join(OUT, s.file), label: s.label })), path.join(OUT, `gestures-${vp.name}.png`), `S5 map gestures · ${vp.width}×${vp.height} @3x`)
  await G.ctx.close()

  // ── fps at 2× (harness DPR) as well ──
  const P = await newPhone(vp, 2)
  await P.page.goto(BASE + "/", { waitUntil: "load", timeout: 180000 })
  await P.page.waitForTimeout(5000)
  r.perfMapDsf2 = await perf(P.page)
  r.perfMapDsf2.canvasDpr = (await camState(P.page)).canvasDpr
  await P.ctx.close()
  log(vp.name, "fps @3x", JSON.stringify(r.perfMap), "@2x", JSON.stringify(r.perfMapDsf2))
}
await browser.close()
await writeFile(path.join(OUT, "report.json"), JSON.stringify(report, null, 2) + "\n")
log("done →", path.relative(process.cwd(), OUT))
