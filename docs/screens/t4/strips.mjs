#!/usr/bin/env node
/**
 * strips.mjs — lane T4 frame strips of the WHOLE trip through travelTo (lib/travel.ts): the real
 * master timeline (descend → ride → DIVE → FOLD, page → page with UNFOLD first), the ride HUD and the
 * station layer, on the live persistent map. docs/RIDE-RUN.md QA: About → Experience (from the map)
 * and Interests → Life (page → page, two transfers), desktop 1440×900 and phone 390×844.
 *
 *   node docs/screens/t4/strips.mjs --url http://localhost:3117 [--out docs/screens/t4] [--trips a,b,…]
 *   trips: about-experience (map → page), interests-life (page → page), experience-back (page → map),
 *          project-faxtract (map → a project station); default: the first two.
 *
 * Needs a running server (it never starts one: take the shared dev-server lock first). Each trip is
 * built paused with window.__travel.start(path, { paused: true }) and scrubbed with
 * window.__travel.seek(t); every frame is held a few animation frames before the capture. Writes
 * strip-<trip>-<viewport>.png and trips.json (the trip records: path, segments, planned duration).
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
if (!BASE) { console.error("usage: node docs/screens/t4/strips.mjs --url http://localhost:<port>"); process.exit(1) }
const OUT = path.resolve(opt("out", path.dirname(new URL(import.meta.url).pathname)))
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, dsf: 1, cellH: 300 },
  { name: "phone", width: 390, height: 844, dsf: 2, cellH: 420 },
]
const ALL_TRIPS = [
  { id: "about-experience", open: "/", to: "/experience" },
  { id: "interests-life", open: "/interests", to: "/life" },
  { id: "experience-back", open: "/experience", to: "/" },
  { id: "project-faxtract", open: "/", to: "/projects/faxtract" },
]
const TRIPS = opt("trips", "about-experience,interests-life").split(",").map((id) => {
  const t = ALL_TRIPS.find((x) => x.id === id)
  if (!t) throw new Error(`unknown trip ${id}`)
  return t
})
const log = (...a) => console.log("[t4 strips]", ...a)

async function launch() {
  try {
    return { browser: await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] }), mode: "chromium new-headless (ANGLE/Metal GPU)" }
  } catch (e) {
    log("GPU headless unavailable, falling back to SwiftShader:", String(e.message).split("\n")[0])
    return { browser: await chromium.launch(), mode: "headless shell (SwiftShader)" }
  }
}

const frames = (page, n = 8) => page.evaluate(async (k) => {
  for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(r))
}, n)

/** The capture times for a trip: a few per segment, labelled. */
function plan(rec) {
  const out = [{ t: 0, label: "start" }]
  for (const s of rec.segments) {
    const d = s.end - s.start
    const at = (f, label) => out.push({ t: s.start + f * d, label })
    if (s.name === "ride") { at(0.2, "ride 20%"); at(0.4, "ride 40%"); at(0.6, "ride 60%"); at(0.8, "ride 80%"); at(1, "arrive") }
    else if (s.name === "fold") { at(0.35, "fold 35%"); at(0.6, "fold 60%"); at(1, "end (page)") }
    else { at(0.5, `${s.name} ½`); at(1, `${s.name} end`) }
  }
  return out
}

async function captureTrip(page, vp, trip) {
  await page.goto(`${BASE}${trip.open}`, { waitUntil: "commit", timeout: 180000 })
  await page.waitForFunction(() => window.__travel?.ready() && !window.__travel.busy(), null, { timeout: 180000, polling: 250 })
  await page.waitForTimeout(3000) // the intro (planes, lines, rise) has finished
  const rec = await page.evaluate((to) => window.__travel.start(to, { paused: true, source: "strip" }), trip.to)
  if (!rec) throw new Error(`no trip ${trip.id}`)
  const shots = []
  for (const [k, f] of plan(rec).entries()) {
    await page.evaluate((t) => window.__travel.seek(t), f.t)
    const fold = rec.segments.find((s) => s.name === "fold")
    if (fold && f.t > fold.start + 0.005) { // (segment times are rounded to ms: "dive end" is not past FOLD start)
      // The URL moment has passed: wait for the page to render, then re-seek so FOLD places it.
      await page.waitForFunction((u) => location.pathname === u && !!document.querySelector('[data-shell="panel"]'), trip.to, { timeout: 60000 })
      await page.evaluate((t) => window.__travel.seek(t), f.t)
    }
    await frames(page)
    const file = path.join(OUT, "frames", `${trip.id}-${vp.name}-${String(k).padStart(2, "0")}.jpg`)
    await page.screenshot({ path: file, type: "jpeg", quality: 82 })
    const meta = await page.evaluate((to) => {
      const id = to === "/" ? null : to.split("/")[1]
      const st = id ? window.__travel.probe(id).stationRect : null
      return {
        phase: document.documentElement.getAttribute("data-station-phase") ?? "—",
        hud: document.querySelector("[data-ride-hud] [role=status]")?.textContent ?? "",
        url: location.pathname,
        station: st ? `${Math.round(st.x + st.width / 2)},${Math.round(st.y + st.height / 2)}` : "",
      }
    }, trip.to)
    shots.push({ ...f, file, ...meta })
  }
  await page.evaluate(() => window.__travel.play()) // let it complete (records the end)
  await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
  const done = await page.evaluate(() => window.__travel.last())
  return { trip: trip.id, viewport: vp.name, record: done, shots }
}

async function strip(browser, vp, res, file) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
  const cells = await Promise.all(res.shots.map(async (f) => {
    const uri = `data:image/jpeg;base64,${(await readFile(f.file)).toString("base64")}`
    return `<figure><img src="${uri}" style="height:${vp.cellH}px"/><figcaption><b>${esc(f.label)}</b> · t ${f.t.toFixed(2)} s · ${esc(f.phase)} · ${esc(f.url)}${f.station ? ` · station@${esc(f.station)}` : ""}${f.hud ? `<br/>${esc(f.hud)}` : ""}</figcaption></figure>`
  }))
  const r = res.record
  const segs = r.segments.map((s) => `${s.name} ${s.start.toFixed(2)}–${s.end.toFixed(2)}`).join(" · ")
  const html = `<html><body style="margin:0;background:#111;color:#ddd;font:11px ui-monospace,Menlo,monospace">
    <style>figure{margin:0 6px 8px 0;display:inline-block;vertical-align:top;max-width:${Math.round(vp.cellH * vp.width / vp.height)}px}
    figcaption{padding:4px 0;white-space:normal;line-height:1.4}h1{font-size:13px;margin:0;padding:8px}.row{padding:0 8px;white-space:normal}</style>
    <h1>T4 travelTo · ${esc(res.trip)} · ${vp.name} ${vp.width}×${vp.height} · ${esc(r.from)} → ${esc(r.to)} · ${r.duration.toFixed(2)} s planned${r.phone ? " (phone ×0.7 ride)" : ""}${r.diveFrom ? ` · DIVE from ${esc(r.diveFrom)}` : ""}<br/>${esc(segs)}<br/>${esc((r.path?.legs ?? ["no ride"]).join(" · "))}</h1>
    <div class="row">${cells.join("")}</div></body></html>`
  const ctx = await browser.newContext({ viewport: { width: vp.name === "phone" ? 1300 : 1520, height: 600 } })
  const page = await ctx.newPage()
  await page.setContent(html, { waitUntil: "load" })
  await page.screenshot({ path: file, fullPage: true })
  await ctx.close()
}

await mkdir(path.join(OUT, "frames"), { recursive: true })
const { browser, mode } = await launch()
log(mode)
const results = { when: new Date().toISOString(), base: BASE, mode, trips: [] }
try {
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dsf })
    const page = await ctx.newPage()
    const errors = []
    page.on("pageerror", (e) => errors.push(String(e.message || e)))
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()) })
    for (const t of TRIPS) await page.request.get(`${BASE}${t.to}`).catch(() => {}) // warm the dev compile
    for (const t of TRIPS) {
      const res = await captureTrip(page, vp, t)
      const file = path.join(OUT, `strip-${t.id}-${vp.name}.png`)
      await strip(browser, vp, res, file)
      log(`strip → ${path.relative(process.cwd(), file)} (${res.record.duration} s, ${res.record.segments.map((s) => s.name).join(" → ")})`)
      results.trips.push({ trip: t.id, viewport: vp.name, record: res.record, frames: res.shots.map((s) => ({ t: s.t, label: s.label, phase: s.phase, url: s.url, hud: s.hud, station: s.station })) })
    }
    results.trips.push({ viewport: vp.name, errors })
    await ctx.close()
  }
} finally {
  await browser.close()
}
await writeFile(path.join(OUT, "trips.json"), JSON.stringify(results, null, 2) + "\n")
log(`records → ${path.relative(process.cwd(), path.join(OUT, "trips.json"))}`)
