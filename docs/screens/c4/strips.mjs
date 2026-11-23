#!/usr/bin/env node
/**
 * strips.mjs — lane C4 (travel choreography, docs/CITY-FINAL-RUN.md decision 4): frame strips of the
 * WHOLE trip through travelTo (apps/web/src/lib/travel.ts): SEPARATE (the street layer lifts off the
 * subway slab, the side view) → RIDE (the route draws itself, the lead light, the HUD) → REJOIN + SWOOP
 * (one bezier down to the close street view) → DIVE → FOLD. About → Experience (map → page) and
 * Interests → Life (page → page), desktop 1440×900 and phone 390×844 (DPR 2). Plus perf: draw calls and
 * fps at rest and while a trip plays in real time (?perf: window.__cityPerf, DOM canvases only).
 *
 *   node docs/screens/c4/strips.mjs --url http://localhost:<port> [--out docs/screens/c4] [--trips a,b] [--no-perf]
 *   trips: about-experience, interests-life, experience-back, project-faxtract (default: the first two)
 *
 * Needs a running server (it never starts one: take the shared dev-server lock first). Each trip is
 * built paused with window.__travel.start(path, { paused: true }) and scrubbed with
 * window.__travel.seek(t). Writes strip-<trip>-<viewport>.png, trips.json and perf.json.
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
if (!BASE) { console.error("usage: node docs/screens/c4/strips.mjs --url http://localhost:<port>"); process.exit(1) }
const OUT = path.resolve(opt("out", path.dirname(new URL(import.meta.url).pathname)))
const PERF = !argv.includes("--no-perf")
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, dsf: 1, cellH: 300 },
  { name: "phone", width: 390, height: 844, dsf: 2, cellH: 420 },
].filter((v) => (opt("viewports", "desktop,phone")).split(",").includes(v.name))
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
const log = (...a) => console.log("[c4 strips]", ...a)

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

/** The capture times for a trip, labelled. */
function plan(rec) {
  const out = [{ t: 0, label: "start" }]
  for (const s of rec.segments) {
    const d = s.end - s.start
    const at = (f, label) => out.push({ t: s.start + f * d, label })
    if (s.name === "separate") { at(0.5, "separate ½"); at(1, "split") }
    else if (s.name === "ride") { at(0.25, "ride 25%"); at(0.5, "ride 50% (mid-ride)"); at(0.75, "ride 75%"); at(1, "arrive") }
    else if (s.name === "rejoin") { at(0.25, "swoop ¼"); at(0.5, "swoop ½"); at(0.75, "swoop ¾"); at(1, "close street view") }
    else if (s.name === "fold") { at(0.5, "fold ½"); at(1, "end (page)") }
    else { at(0.5, `${s.name} ½`); at(1, `${s.name} end`) }
  }
  return out
}

async function openRoute(page, url) {
  await page.goto(`${BASE}${url}${url.includes("?") ? "&" : "?"}perf=1`, { waitUntil: "commit", timeout: 180000 })
  await page.waitForFunction(() => window.__travel?.ready() && !window.__travel.busy(), null, { timeout: 180000, polling: 250 })
  await page.waitForTimeout(3500) // the intro (planes, rise) has finished, the trains have started
}

async function captureTrip(page, vp, trip) {
  await openRoute(page, trip.open)
  const rec = await page.evaluate((to) => window.__travel.start(to, { paused: true, source: "strip" }), trip.to)
  if (!rec) throw new Error(`no trip ${trip.id}`)
  const shots = []
  const fold = rec.segments.find((s) => s.name === "fold")
  for (const [k, f] of plan(rec).entries()) {
    await page.evaluate((t) => window.__travel.seek(t), f.t)
    if (fold && f.t > fold.start + 0.005) {
      await page.waitForFunction((u) => location.pathname === u && !!document.querySelector('[data-shell="panel"]'), trip.to, { timeout: 60000 })
      await page.evaluate((t) => window.__travel.seek(t), f.t)
    }
    await frames(page)
    const file = path.join(OUT, "frames", `${trip.id}-${vp.name}-${String(k).padStart(2, "0")}.jpg`)
    await page.screenshot({ path: file, type: "jpeg", quality: 84 })
    const meta = await page.evaluate((to) => {
      const id = to === "/" ? null : to.split("/")[1]
      const st = id ? window.__travel.probe(id).stationRect : null
      return {
        phase: document.documentElement.getAttribute("data-station-phase") ?? "—",
        hud: document.querySelector("[data-ride-hud] [role=status]")?.textContent ?? "",
        url: location.pathname,
        station: st ? `${Math.round(st.x + st.width / 2)},${Math.round(st.y + st.height / 2)}` : "",
        calls: window.__cityPerf?.calls ?? null,
      }
    }, trip.to)
    shots.push({ ...f, file, ...meta })
  }
  await page.evaluate(() => window.__travel.play())
  await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
  const done = await page.evaluate(() => window.__travel.last())
  return { trip: trip.id, viewport: vp.name, record: done, shots }
}

/** Perf: __cityPerf (500 ms windows) at rest for 3 s, then while the trip plays in real time. */
async function measure(page, trip) {
  await openRoute(page, trip.open)
  const sample = (ms) => page.evaluate(async (dur) => {
    const out = []
    const t0 = performance.now()
    let last = null
    while (performance.now() - t0 < dur) {
      await new Promise((r) => setTimeout(r, 100))
      const p = window.__cityPerf
      const phase = document.documentElement.getAttribute("data-station-phase") ?? "rest"
      if (p && p !== last) { out.push({ t: Math.round(performance.now() - t0), phase, calls: p.calls, fps: p.fps }); last = p }
    }
    return out
  }, ms)
  const rest = await sample(3000)
  const started = page.evaluate((to) => window.__travel.start(to, { source: "perf" }), trip.to)
  const during = await sample(9000)
  await started
  await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
  const trip_ = during.filter((s) => s.phase === "ride")
  const sum = (xs) => xs.length ? { calls: [Math.min(...xs.map((s) => s.calls)), Math.max(...xs.map((s) => s.calls))], fps: [Math.min(...xs.map((s) => s.fps)), Math.max(...xs.map((s) => s.fps))] } : null
  return { id: trip.id, rest: sum(rest), trip: sum(trip_), all: sum(during), samples: { rest, during } }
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
    <h1>C4 layer-split trip · ${esc(res.trip)} · ${vp.name} ${vp.width}×${vp.height} · ${esc(r.from)} → ${esc(r.to)} · ${r.duration.toFixed(2)} s planned${r.phone ? " (phone: ride ×0.7)" : ""}${r.diveFrom ? ` · DIVE from ${esc(r.diveFrom)}` : ""}<br/>${esc(segs)}<br/>${esc((r.path?.legs ?? ["no trip"]).join(" · "))}</h1>
    <div class="row">${cells.join("")}</div></body></html>`
  const ctx = await browser.newContext({ viewport: { width: vp.name === "phone" ? 1300 : 1560, height: 600 } })
  const page = await ctx.newPage()
  await page.setContent(html, { waitUntil: "load" })
  await page.screenshot({ path: file, fullPage: true })
  await ctx.close()
}

await mkdir(path.join(OUT, "frames"), { recursive: true })
const { browser, mode } = await launch()
log(mode)
const results = { when: new Date().toISOString(), base: BASE, mode, trips: [] }
const perf = { when: results.when, base: BASE, mode, note: "window.__cityPerf: draw calls of the DOM canvas (previous frame), fps over 500 ms windows; trip = samples while <html data-station-phase=ride> (separate, ride, rejoin)", runs: [] }
try {
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dsf, hasTouch: vp.name === "phone" })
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
      results.trips.push({ trip: t.id, viewport: vp.name, record: res.record, frames: res.shots.map((s) => ({ t: s.t, label: s.label, phase: s.phase, url: s.url, hud: s.hud, station: s.station, calls: s.calls })) })
      if (PERF) {
        const m = await measure(page, t)
        perf.runs.push({ viewport: vp.name, ...m })
        log(`perf ${vp.name} ${t.id}: rest ${JSON.stringify(m.rest)} · trip ${JSON.stringify(m.trip)}`)
      }
    }
    results.trips.push({ viewport: vp.name, errors })
    await ctx.close()
  }
} finally {
  await browser.close()
}
await writeFile(path.join(OUT, "trips.json"), JSON.stringify(results, null, 2) + "\n")
if (PERF) await writeFile(path.join(OUT, "perf.json"), JSON.stringify(perf, null, 2) + "\n")
log(`records → ${path.relative(process.cwd(), path.join(OUT, "trips.json"))}`)
