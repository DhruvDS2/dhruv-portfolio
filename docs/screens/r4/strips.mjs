#!/usr/bin/env node
/**
 * strips.mjs (lane R4, REALISM RUN decision 68): frame strips of the platform navigation through travelTo
 * (apps/web/src/lib/travel.ts), one journey per theme and viewport:
 *
 *   home → About's platform (DIVE → STAIRS → REVEAL)
 *        → the train to Projects (ARRIVE → DOORS → DOORCLIP)
 *        → Exit (CONCEAL → EXIT-STAIRS → PULLOUT)
 *
 * night (?theme=dark) and day (?theme=light), desktop 1440×900 and phone 390×844 (DPR 2). Each leg is built
 * paused (window.__travel.start(path, { paused: true, mode: "platform" })) and scrubbed (seek), then played.
 * Then the same journey in REAL TIME with a requestAnimationFrame recorder: fps per phase, the longest frames
 * (stutter), and draw calls (?perf: window.__cityPerf). Plus the train's own draw calls (train shown − hidden,
 * same camera) and the doorway's (two passes).
 *
 *   node docs/screens/r4/strips.mjs --url http://localhost:<port> [--out docs/screens/r4] [--themes dark,light]
 *        [--viewports desktop,phone] [--no-perf] [--no-strips]
 *
 * Needs a running server (it never starts one: take the shared dev-server lock first). Writes
 * strip-<theme>-<viewport>.png, journey.json (the trip records + frame captions) and perf.json; raw frames go to
 * frames/ (git-ignored).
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
if (!BASE) { console.error("usage: node docs/screens/r4/strips.mjs --url http://localhost:<port>"); process.exit(1) }
const OUT = path.resolve(opt("out", path.dirname(new URL(import.meta.url).pathname)))
const PERF = !argv.includes("--no-perf")
const STRIPS = !argv.includes("--no-strips")
const THEMES = opt("themes", "dark,light").split(",")
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, dsf: 1, cellH: 250 },
  { name: "phone", width: 390, height: 844, dsf: 2, cellH: 380 },
].filter((v) => opt("viewports", "desktop,phone").split(",").includes(v.name))
const LEGS = [
  { id: "home-about", to: "/about", title: "home → About's platform (Times Sq-42 St)" },
  { id: "about-projects", to: "/projects", title: "the train: About → Projects (14 St-Union Sq)" },
  { id: "projects-exit", to: "/", title: "Exit: up the stairs, out to the map" },
]
const log = (...a) => console.log("[r4 strips]", ...a)

async function launch() {
  try {
    return { browser: await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] }), mode: "chromium new-headless (ANGLE/Metal GPU)" }
  } catch (e) {
    log("GPU headless unavailable, falling back to SwiftShader:", String(e.message).split("\n")[0])
    return { browser: await chromium.launch(), mode: "headless shell (SwiftShader)" }
  }
}

const frames = (page, n = 6) => page.evaluate(async (k) => {
  for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(r))
}, n)

/** Capture times per segment (fractions of it). */
const AT = {
  dive: [0.25, 0.5, 0.75, 1], stairs: [0.35, 0.7, 1], reveal: [1],
  arrive: [0.15, 0.4, 0.7, 1], doors: [0.5, 1], doorclip: [0.3, 0.6, 1],
  conceal: [1], "exit-stairs": [0.5, 1], pullout: [0.35, 0.7, 1],
}

async function openHome(page, theme) {
  await page.goto(`${BASE}/?theme=${theme}&perf=1`, { waitUntil: "commit", timeout: 180000 })
  await page.waitForFunction(() => window.__travel?.ready() && !window.__travel.busy(), null, { timeout: 180000, polling: 250 })
  await page.waitForFunction(() => document.documentElement.getAttribute("data-city") === "drawn", null, { timeout: 180000, polling: 250 })
  await page.waitForTimeout(3500) // the intro (rise) has finished
}

async function captureLeg(page, vp, theme, leg, k0) {
  const rec = await page.evaluate((to) => window.__travel.start(to, { paused: true, source: "strip", mode: "platform" }), leg.to)
  if (!rec) throw new Error(`no trip ${leg.id}`)
  const shots = []
  const plan = [{ t: 0, label: "start" }]
  for (const s of rec.segments) for (const f of AT[s.name] ?? [0.5, 1]) plan.push({ t: s.start + f * (s.end - s.start), label: `${s.name} ${f === 1 ? "end" : `${Math.round(f * 100)}%`}` })
  const urlAt = rec.segments.find((s) => ["stairs", "doorclip", "pullout"].includes(s.name))?.start ?? Infinity
  let k = k0
  for (const f of plan) {
    await page.evaluate((t) => window.__travel.seek(t), f.t)
    if (f.t > urlAt + 0.005) {
      await page.waitForFunction((u) => location.pathname === u, leg.to, { timeout: 60000 })
      await page.waitForTimeout(150)
      await page.evaluate((t) => window.__travel.seek(t), f.t)
    }
    await frames(page)
    const file = path.join(OUT, "frames", `${theme}-${vp.name}-${String(k++).padStart(2, "0")}.jpg`)
    await page.screenshot({ path: file, type: "jpeg", quality: 82 })
    const meta = await page.evaluate(() => {
      const p = window.__travel.probe("about").platform
      return {
        phase: document.documentElement.getAttribute("data-station-phase") ?? "—",
        url: location.pathname,
        cam: p ? `${p.id ?? "map"} ${p.dive.toFixed(2)}/${p.stairs.toFixed(2)}${p.underground ? " ↓" : ""}${p.inset ? ` +${p.inset}` : ""}` : "",
        train: p?.train.id ? `train ${p.train.arrive.toFixed(2)}/${p.train.doors.toFixed(2)} ${p.train.routeId} ${p.train.destination}` : "",
        calls: window.__cityPerf?.calls ?? null,
      }
    })
    shots.push({ ...f, file, ...meta })
  }
  await page.evaluate(() => window.__travel.play())
  await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
  await frames(page, 4)
  return { leg: leg.id, title: leg.title, record: await page.evaluate(() => window.__travel.last()), shots }
}

async function strip(browser, vp, theme, legs, file) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
  const rows = []
  for (const l of legs) {
    const r = l.record
    const cells = await Promise.all(l.shots.map(async (f) => {
      const uri = `data:image/jpeg;base64,${(await readFile(f.file)).toString("base64")}`
      return `<figure><img src="${uri}" style="height:${vp.cellH}px"/><figcaption><b>${esc(f.label)}</b> · ${f.t.toFixed(2)} s<br/>${esc(f.cam)}${f.train ? `<br/>${esc(f.train)}` : ""}<br/>${esc(f.url)}</figcaption></figure>`
    }))
    const segs = r.segments.map((s) => `${s.name} ${s.start.toFixed(2)}–${s.end.toFixed(2)}`).join(" · ")
    rows.push(`<h2>${esc(l.title)} · ${esc(r.from)} → ${esc(r.to)} · ${r.duration.toFixed(2)} s planned${r.diveFrom ? ` · doorway from ${esc(r.diveFrom)}` : ""}${r.path ? ` · ${esc(r.path.legs[0])}` : ""}<br/>${esc(segs)}</h2><div class="row">${cells.join("")}</div>`)
  }
  const html = `<html><body style="margin:0;background:#111;color:#ddd;font:11px ui-monospace,Menlo,monospace">
    <style>figure{margin:0 6px 8px 0;display:inline-block;vertical-align:top;max-width:${Math.round(vp.cellH * vp.width / vp.height)}px}
    figcaption{padding:4px 0;white-space:normal;line-height:1.35}h1{font-size:14px;margin:0;padding:10px 8px 2px}h2{font-size:12px;margin:0;padding:8px}.row{padding:0 8px;white-space:normal}</style>
    <h1>R4 platform navigation · ${theme === "dark" ? "night" : "day"} · ${vp.name} ${vp.width}×${vp.height}${vp.name === "phone" ? " (× NAV.phoneScale 0.8)" : ""}</h1>${rows.join("")}</body></html>`
  const ctx = await browser.newContext({ viewport: { width: vp.name === "phone" ? 1500 : 1620, height: 600 } })
  const page = await ctx.newPage()
  await page.setContent(html, { waitUntil: "load" })
  await page.screenshot({ path: file, fullPage: true })
  await ctx.close()
}

/** The journey in real time: per-frame dt and phase (rAF), draw calls (__cityPerf, 500 ms windows). */
async function realtime(page) {
  await page.evaluate(() => {
    const rec = (window.__r4rec = { frames: [], calls: [] })
    let last = performance.now()
    const tick = (now) => {
      rec.frames.push({ dt: now - last, phase: document.documentElement.getAttribute("data-station-phase") ?? "rest" })
      last = now
      const p = window.__cityPerf
      if (p && p !== rec.lastPerf) { rec.lastPerf = p; rec.calls.push({ phase: document.documentElement.getAttribute("data-station-phase") ?? "rest", calls: p.calls, fps: p.fps }) }
      if (!rec.stop) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  for (const leg of LEGS) {
    await page.evaluate((to) => window.__travel.start(to, { source: "perf", mode: "platform" }), leg.to)
    await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
    await page.waitForTimeout(600)
  }
  const raw = await page.evaluate(() => { window.__r4rec.stop = true; return { frames: window.__r4rec.frames, calls: window.__r4rec.calls } })
  const by = {}
  for (const f of raw.frames.slice(2)) (by[f.phase] ??= []).push(f.dt)
  const phases = {}
  for (const [ph, dts] of Object.entries(by)) {
    const sum = dts.reduce((a, b) => a + b, 0)
    const sorted = [...dts].sort((a, b) => a - b)
    phases[ph] = {
      frames: dts.length, fps: Math.round((dts.length * 1000) / sum * 10) / 10,
      p95ms: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10, maxMs: Math.round(sorted[sorted.length - 1] * 10) / 10,
      over25ms: dts.filter((d) => d > 25).length,
    }
  }
  const calls = {}
  for (const c of raw.calls) { const a = (calls[c.phase] ??= { min: Infinity, max: 0 }); a.min = Math.min(a.min, c.calls); a.max = Math.max(a.max, c.calls) }
  return { phases, calls }
}

/** The train's own draw calls: the same paused frame with the train shown (doors open) and hidden (arrive 0). */
async function trainCalls(page) {
  await page.evaluate(() => window.__travel.start("/about", { source: "perf", mode: "platform" }))
  await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
  const rec = await page.evaluate(() => window.__travel.start("/projects", { paused: true, source: "perf", mode: "platform" }))
  const doors = rec.segments.find((s) => s.name === "doors")
  const clip = rec.segments.find((s) => s.name === "doorclip")
  const read = async (t) => {
    await page.evaluate((x) => window.__travel.seek(x), t)
    await page.waitForTimeout(1300)
    return page.evaluate(() => window.__cityPerf?.calls ?? null)
  }
  const hidden = await read(0)
  const shown = await read(doors.end - 0.01)
  const inset = await read(clip.start + 0.5 * (clip.end - clip.start))
  await page.evaluate(() => window.__travel.play())
  await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
  return { platformNoTrain: hidden, platformWithTrain: shown, train: shown != null && hidden != null ? shown - hidden : null, doorway: inset }
}

await mkdir(path.join(OUT, "frames"), { recursive: true })
await writeFile(path.join(OUT, ".gitignore"), "frames/\n")
const { browser, mode } = await launch()
log(mode)
const journey = { when: new Date().toISOString(), base: BASE, mode, runs: [] }
const perf = { when: journey.when, base: BASE, mode, note: "real time: rAF frame intervals per <html data-station-phase>; calls = window.__cityPerf (DOM canvas, the previous frame, 500 ms windows)", runs: [] }
try {
  for (const theme of THEMES) for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dsf, hasTouch: vp.name === "phone", colorScheme: theme === "light" ? "light" : "dark" })
    const page = await ctx.newPage()
    const errors = []
    page.on("pageerror", (e) => errors.push(String(e.message || e)))
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()) })
    if (STRIPS) {
      await openHome(page, theme)
      const legs = []
      let k = 0
      for (const leg of LEGS) { const r = await captureLeg(page, vp, theme, leg, k); k += r.shots.length; legs.push(r) }
      const file = path.join(OUT, `strip-${theme === "dark" ? "night" : "day"}-${vp.name}.png`)
      await strip(browser, vp, theme, legs, file)
      log(`strip → ${path.relative(process.cwd(), file)} (${legs.map((l) => `${l.record.duration}s`).join(" + ")})`)
      journey.runs.push({ theme, viewport: vp.name, legs: legs.map((l) => ({ leg: l.leg, record: l.record, frames: l.shots.map(({ file, ...s }) => s) })), errors: [...errors] })
    }
    if (PERF) {
      await openHome(page, theme)
      const rt = await realtime(page)
      const tc = await trainCalls(page)
      perf.runs.push({ theme, viewport: vp.name, ...rt, trainCalls: tc })
      log(`perf ${theme} ${vp.name}: ${Object.entries(rt.phases).map(([p, v]) => `${p} ${v.fps}fps (max ${v.maxMs}ms, >25ms ×${v.over25ms})`).join(" · ")}`)
      log(`calls ${theme} ${vp.name}: ${JSON.stringify(rt.calls)} · train ${JSON.stringify(tc)}`)
    }
    if (errors.length) log(`console errors (${theme} ${vp.name}):`, errors.slice(0, 5))
    await ctx.close()
  }
} finally {
  await browser.close()
}
if (STRIPS) await writeFile(path.join(OUT, "journey.json"), JSON.stringify(journey, null, 2) + "\n")
if (PERF) await writeFile(path.join(OUT, "perf.json"), JSON.stringify(perf, null, 2) + "\n")
log("done")
