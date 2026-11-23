#!/usr/bin/env node
/**
 * poster.mjs — the no-WebGL poster (lane FB, RULES 11) and the checks that prove it.
 *
 *   node scripts/poster.mjs [--url http://localhost:3000] [--at 6]
 *       Opens "/" in Chromium with the GPU (ANGLE/Metal, like scripts/shots.mjs) and reduced
 *       motion (no intro, no drift: the frame is deterministic), waits until t ≈ --at seconds
 *       after navigation, hides everything but the map, and screenshots ONLY the canvas element:
 *         desktop 1440×900 @2×  →  apps/web/public/poster/desktop.webp  (2880×1800)
 *         phone    390×844 @2×  →  apps/web/public/poster/phone.webp    (780×1688)
 *       2× so lines and labels stay pixel-sharp on retina screens; 1× screens downscale. Both are
 *       WebP at the highest quality ladder step whose total fits the budget (~250 KB), with the
 *       phone one step sharper (it has fewer pixels). A PNG is used instead only if it is smaller
 *       (it never is for this scene; the CSS names .webp, so a PNG win is reported, not shipped).
 *
 *   node scripts/poster.mjs --check [--url ...] [--out docs/screens/fb]
 *       1. WebGL OFF (Chromium --disable-webgl, then --disable-3d-apis), desktop and phone:
 *          <html data-webgl="off">, no <canvas>, the poster is shown and was downloaded, no
 *          console errors, the desktop nav and the phone sheet still navigate to /about.
 *       2. WebGL ON (GPU Chromium): the canvas renders and NOTHING under /poster/ is requested,
 *          on "/" or after a client navigation.
 *       Screenshots and check.json go to --out.
 *
 * Needs a server for THIS checkout already running (next dev for the capture, either for the
 * check). Lanes share one server at a time: take the lock first (docs/handoffs/fb-to-i.md).
 * Uses only what is installed: playwright and sharp (Next's own image dependency). Localhost only.
 */
import { chromium } from "playwright"
import sharp from "sharp"
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"

const ROOT = new URL("../", import.meta.url).pathname
const argv = process.argv.slice(2)
const flag = (n) => argv.includes(`--${n}`)
const opt = (n, d) => {
  const i = argv.indexOf(`--${n}`)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d
}
const BASE = opt("url", "http://localhost:3000").replace(/\/$/, "")
const AT_S = Number(opt("at", "6"))
const POSTER_DIR = path.join(ROOT, "apps/web/public/poster")
const SHOTS_DIR = path.join(ROOT, opt("out", "docs/screens/fb"))
const BUDGET_KB = 250
const log = (...a) => console.log("[poster]", ...a)

// Only the map: every top-level block except the stage goes invisible (layout unchanged, so the
// canvas keeps its size), and the Next dev indicator goes away.
const ONLY_MAP_CSS = `
  body > *:not([data-city-stage]) { visibility: hidden !important; }
  nextjs-portal { display: none !important; }
`

async function launchGpu() {
  return chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })
}

// ── capture ────────────────────────────────────────────────────────────────────────────────
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
]

async function grabCanvas(browser, vp) {
  const ctx = await browser.newContext({ colorScheme: "dark", viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, reducedMotion: "reduce" })
  const page = await ctx.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e.message || e)))
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()) })
  const t0 = Date.now()
  await page.goto(`${BASE}/`, { waitUntil: "commit", timeout: 180000 })
  const canvas = page.locator("[data-city-stage] canvas").first()
  await canvas.waitFor({ state: "attached", timeout: 120000 })
  if (await page.evaluate(() => document.documentElement.getAttribute("data-webgl") === "off")) {
    throw new Error("this browser has no WebGL: the poster must come from a real render")
  }
  const wait = t0 + AT_S * 1000 - Date.now()
  if (wait > 0) await page.waitForTimeout(wait)
  await page.addStyleTag({ content: ONLY_MAP_CSS })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  let png
  for (let i = 0; ; i++) {
    try { png = await canvas.screenshot({ type: "png", animations: "disabled" }); break }
    catch (e) { if (i >= 3) throw e; await page.waitForTimeout(300) }
  }
  await ctx.close()
  if (errors.length) log(`${vp.name}: console errors during capture:\n  ${errors.join("\n  ")}`)
  return png
}

// Quality ladder: the first step whose two files fit BUDGET_KB together wins.
const LADDER = [84, 80, 76, 72, 68, 64, 60, 56, 52, 48]
const PHONE_BONUS = 8 // the phone file is a step or two sharper: it has a third of the pixels

const webp = (png, q) => sharp(png).webp({ quality: Math.min(q, 90), smartSubsample: true, effort: 6 }).toBuffer()

async function capture() {
  await mkdir(POSTER_DIR, { recursive: true })
  const browser = await launchGpu()
  let desk, phone
  try {
    desk = await grabCanvas(browser, VIEWPORTS[0])
    phone = await grabCanvas(browser, VIEWPORTS[1])
  } finally {
    await browser.close()
  }
  let pick
  for (const q of LADDER) {
    const d = await webp(desk, q)
    const p = await webp(phone, q + PHONE_BONUS)
    pick = { q, d, p }
    if (d.length + p.length <= BUDGET_KB * 1024) break
  }
  const files = [["desktop.webp", desk, pick.d, pick.q], ["phone.webp", phone, pick.p, Math.min(pick.q + PHONE_BONUS, 90)]]
  let total = 0
  for (const [name, raw, buf, q] of files) {
    const png = await sharp(raw).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer()
    if (png.length < buf.length) log(`${name}: PNG would be smaller (${(png.length / 1024).toFixed(1)} KB): switch the CSS to .png`)
    await writeFile(path.join(POSTER_DIR, name), buf)
    const { width, height } = await sharp(buf).metadata()
    total += buf.length
    log(`apps/web/public/poster/${name}  ${width}×${height}  WebP q${q}  ${(buf.length / 1024).toFixed(1)} KB  (PNG ${(png.length / 1024).toFixed(1)} KB)`)
  }
  log(`total ${(total / 1024).toFixed(1)} KB (budget ~${BUDGET_KB} KB)${total > BUDGET_KB * 1024 ? "  OVER BUDGET" : ""}`)
}

// ── check ──────────────────────────────────────────────────────────────────────────────────
const isPoster = (u) => new URL(u).pathname.startsWith("/poster/")

// next dev only: the dev-indicator portal sits over the phone sheet's first link. Errors still
// reach the console listener below, so hiding it hides nothing the check relies on.
const HIDE_DEV_PORTAL = () => {
  const add = () => { const st = document.createElement("style"); st.textContent = "nextjs-portal{display:none!important}"; document.head.append(st) }
  if (document.head) add(); else document.addEventListener("DOMContentLoaded", add)
}

function watch(page) {
  const w = { errors: [], posterRequests: [], posterOk: [], sceneRequests: [] }
  page.on("pageerror", (e) => w.errors.push(`pageerror: ${String(e.message || e)}`))
  page.on("console", (m) => { if (m.type() === "error") w.errors.push(`console: ${m.text()}`) })
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname
    if (isPoster(r.url())) w.posterRequests.push(p)
    if (p.startsWith("/data/")) w.sceneRequests.push(p)
  })
  page.on("response", (r) => { if (isPoster(r.url()) && r.ok()) w.posterOk.push(new URL(r.url()).pathname) })
  return w
}

async function settle(page, ms = 1200) {
  await page.waitForLoadState("load")
  await page.waitForTimeout(ms)
}

async function noWebgl(flagName, shots) {
  const browser = await chromium.launch({ args: [flagName] })
  const results = []
  try {
    for (const vp of VIEWPORTS) {
      const dsf = vp.name === "phone" ? 2 : 1
      const ctx = await browser.newContext({ colorScheme: "dark", viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: dsf, hasTouch: vp.name === "phone", isMobile: vp.name === "phone" })
      await ctx.addInitScript(HIDE_DEV_PORTAL)
      const page = await ctx.newPage()
      const w = watch(page)
      await page.goto(`${BASE}/`, { waitUntil: "commit", timeout: 180000 })
      await settle(page, 2000)
      const state = await page.evaluate(() => {
        const el = document.querySelector('[data-poster="home"]')
        const cs = el && getComputedStyle(el)
        return {
          attr: document.documentElement.getAttribute("data-webgl"),
          canvases: document.querySelectorAll("canvas").length,
          stage: !!document.querySelector("[data-city-stage]"),
          posterDisplay: cs?.display ?? null,
          posterImage: cs?.backgroundImage ?? null,
          posterBox: el ? el.getBoundingClientRect().toJSON() : null,
          h1: document.querySelector("h1")?.textContent ?? null,
        }
      })
      if (shots) await page.screenshot({ path: path.join(SHOTS_DIR, `nowebgl-${vp.name}.png`) })

      // Navigation without the map: the desktop nav, or the phone sheet (collapsed row, then the
      // expanded list on the way back).
      let nav
      if (vp.name === "desktop") {
        await page.locator('nav[aria-label="Sections"] a[href="/about"]').click()
      } else {
        await page.locator('nav[aria-label="Stations"] a[href="/about"]').first().click()
      }
      await page.waitForURL("**/about", { timeout: 15000 })
      await page.locator("#station-h1").waitFor({ state: "visible", timeout: 15000 })
      await page.waitForTimeout(800)
      const section = await page.evaluate(() => {
        const el = document.querySelector('[data-poster="section"]')
        return { h1: document.querySelector("#station-h1")?.textContent ?? null, posterDisplay: el ? getComputedStyle(el).display : null, canvases: document.querySelectorAll("canvas").length }
      })
      if (shots) await page.screenshot({ path: path.join(SHOTS_DIR, `nowebgl-about-${vp.name}.png`) })
      if (vp.name === "phone") {
        await page.locator('button[aria-controls="phone-stations"]').click()
        await page.locator("#phone-stations a[href='/experience']").waitFor({ state: "visible", timeout: 5000 })
        await page.waitForTimeout(500)
        if (shots) await page.screenshot({ path: path.join(SHOTS_DIR, "nowebgl-sheet-phone.png") })
        await page.locator("#phone-stations a[href='/experience']").click()
        await page.waitForURL("**/experience", { timeout: 15000 })
        nav = "phone sheet: row → /about, expanded list → /experience"
      } else {
        await page.locator('nav[aria-label="Sections"] a[href="/projects"]').click()
        await page.waitForURL("**/projects", { timeout: 15000 })
        nav = "desktop nav: / → /about → /projects"
      }
      await page.waitForTimeout(500)
      const ok =
        state.attr === "off" && state.canvases === 0 && !state.stage && state.posterDisplay === "block" &&
        /\/poster\//.test(state.posterImage ?? "") && w.posterOk.length > 0 && w.errors.length === 0 &&
        section.posterDisplay === "block" && section.canvases === 0 && w.sceneRequests.length === 0
      results.push({ flag: flagName, viewport: vp.name, ok, state, section, nav, posterDownloaded: [...new Set(w.posterOk)], sceneDataRequests: w.sceneRequests, errors: w.errors })
      await ctx.close()
    }
  } finally {
    await browser.close()
  }
  return results
}

async function webglOn(shots) {
  const browser = await launchGpu()
  const results = []
  try {
    for (const vp of VIEWPORTS) {
      const dsf = vp.name === "phone" ? 2 : 1
      const ctx = await browser.newContext({ colorScheme: "dark", viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: dsf, hasTouch: vp.name === "phone", isMobile: vp.name === "phone" })
      await ctx.addInitScript(HIDE_DEV_PORTAL)
      const page = await ctx.newPage()
      const w = watch(page)
      const t0 = Date.now()
      await page.goto(`${BASE}/`, { waitUntil: "commit", timeout: 180000 })
      await page.locator("[data-city-stage] canvas").first().waitFor({ state: "attached", timeout: 120000 })
      const wait = t0 + 6000 - Date.now()
      if (wait > 0) await page.waitForTimeout(wait)
      const state = await page.evaluate(() => ({
        attr: document.documentElement.getAttribute("data-webgl"),
        canvases: document.querySelectorAll("canvas").length,
        posterDisplay: (() => { const el = document.querySelector("[data-poster]"); return el ? getComputedStyle(el).display : null })(),
        posterHidden: (() => { const el = document.querySelector("[data-poster]"); if (!el) return true; const cs = getComputedStyle(el); return cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0 })(),
        drawn: document.documentElement.getAttribute("data-city"),
      }))
      if (shots) await page.screenshot({ path: path.join(SHOTS_DIR, `webgl-${vp.name}.png`) })
      if (vp.name === "desktop") await page.locator('nav[aria-label="Sections"] a[href="/about"]').click()
      else await page.locator('nav[aria-label="Stations"] a[href="/about"]').first().click()
      await page.waitForURL("**/about", { timeout: 15000 })
      await page.waitForTimeout(2500)
      // Since PERF-RUN item 3 the poster is the loading state with WebGL on too: it may be fetched, but
      // must be hidden once the scene has drawn (html[data-city="drawn"], set by @dhruv/city).
      const ok = state.attr === null && state.canvases > 0 && state.drawn === "drawn" && state.posterHidden
      results.push({ viewport: vp.name, ok, state, posterRequests: w.posterRequests, errors: w.errors })
      await ctx.close()
    }
  } finally {
    await browser.close()
  }
  return results
}

async function check() {
  await mkdir(SHOTS_DIR, { recursive: true })
  const off = [...(await noWebgl("--disable-webgl", true)), ...(await noWebgl("--disable-3d-apis", false))]
  const on = await webglOn(true)
  const report = { base: BASE, at: new Date().toISOString(), webglOff: off, webglOn: on }
  await writeFile(path.join(SHOTS_DIR, "check.json"), JSON.stringify(report, null, 2) + "\n")
  for (const r of off) log(`WebGL off ${r.flag} ${r.viewport}: ${r.ok ? "PASS" : "FAIL"}  poster=${r.posterDownloaded.join(",")}  errors=${r.errors.length}  ${r.nav}`)
  for (const r of on) log(`WebGL on  ${r.viewport}: ${r.ok ? "PASS" : "FAIL"}  canvases=${r.state.canvases}  poster requests=${r.posterRequests.length}  errors=${r.errors.length}`)
  const failed = [...off, ...on].filter((r) => !r.ok)
  if (failed.length) {
    console.error(JSON.stringify(failed, null, 2))
    process.exitCode = 1
  }
}

await mkdir(SHOTS_DIR, { recursive: true })
if (flag("check")) await check()
else await capture()
