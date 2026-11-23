#!/usr/bin/env node
/**
 * strips.mjs (lane R4, REALISM RUN decision 68): captures of the platform navigation through travelTo
 * (apps/web/src/lib/travel.ts), one journey per theme and viewport:
 *
 *   home → About's platform (DIVE → STAIRS → REVEAL)
 *        → the train to Projects (ARRIVE → DOORS → DOORCLIP)
 *        → Exit (CONCEAL → EXIT-STAIRS → PULLOUT)
 *
 *   --what strips  deterministic seek strips: 12 equal steps per segment (window.__travel.seek on a paused
 *                  trip), strip-<night|day>-<viewport>-<leg>.jpg; + the three stills (desktop): the train at 50%
 *                  of its braking speed, the doors fully open, the doorway at 50%.
 *   --what video   a 60 fps MP4 of the journey per theme (desktop), rendered by seeking the paused timeline in
 *                  1/60 s steps (exact motion, independent of the machine's frame rate): journey-<theme>.mp4.
 *   --what log     the journey in REAL TIME: every rAF (dt, phase) + the camera the scene drew (look point,
 *                  visible height, angles, fov, u/s: probe().platform.cam) + the train, long tasks, draw calls
 *                  (?perf): log-<theme>-<viewport>.csv and perf.json (p50/p95/p99 frame time, longest frame,
 *                  long tasks, the perceived camera speed and its dips per segment). Plus the train's own draw
 *                  calls (shown − hidden, same frame) and the doorway's (two passes).
 *
 *   node docs/screens/r4/strips.mjs --url http://localhost:<port> [--what strips,video,log] [--themes dark,light]
 *        [--viewports desktop,phone] [--out docs/screens/r4]
 *
 * Needs a running server (never starts one: take the shared dev-server lock first). Raw frames → frames/
 * (git-ignored). The perceived speed = the look point's move in view heights + |Δ ln(view height)| + |Δ pitch|
 * + |Δ yaw| + ½|Δ fov| per second (travel/platform.ts perceivedStep without the walking weight).
 */
import { chromium } from "playwright"
import { execFileSync } from "node:child_process"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"

const argv = process.argv.slice(2)
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def
}
const BASE = opt("url")
if (!BASE) { console.error("usage: node docs/screens/r4/strips.mjs --url http://localhost:<port>"); process.exit(1) }
const OUT = path.resolve(opt("out", path.dirname(new URL(import.meta.url).pathname)))
const WHAT = opt("what", "strips,video,log").split(",")
const THEMES = opt("themes", "dark,light").split(",")
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, dsf: 1, cellH: 190 },
  { name: "phone", width: 390, height: 844, dsf: 2, cellH: 330 },
].filter((v) => opt("viewports", "desktop,phone").split(",").includes(v.name))
const LEGS = [
  { id: "home-about", to: "/about", title: "home → About's platform (Times Sq-42 St)" },
  { id: "about-projects", to: "/projects", title: "the train: About → Projects (14 St-Union Sq)" },
  { id: "projects-exit", to: "/", title: "Exit: up the stairs, out to the map" },
]
const TN = (t) => (t === "dark" ? "night" : "day")
const log = (...a) => console.log("[r4]", ...a)

async function launch() {
  try {
    return { browser: await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] }), mode: "chromium new-headless (ANGLE/Metal GPU)" }
  } catch (e) {
    log("GPU headless unavailable, falling back to SwiftShader:", String(e.message).split("\n")[0])
    return { browser: await chromium.launch(), mode: "headless shell (SwiftShader)" }
  }
}
const raf = (page, n = 3) => page.evaluate(async (k) => { for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(r)) }, n)

async function openHome(page, theme) {
  await page.goto(`${BASE}/?theme=${theme}&perf=1`, { waitUntil: "commit", timeout: 180000 })
  await page.waitForFunction(() => window.__travel?.ready() && !window.__travel.busy(), null, { timeout: 180000, polling: 250 })
  await page.waitForFunction(() => document.documentElement.getAttribute("data-city") === "drawn", null, { timeout: 180000, polling: 250 })
  await page.waitForTimeout(3500) // the intro (rise) has finished
}
// Where each leg changes the URL (lib/travel.ts): map → page at REVEAL, the train at DOORS, the Exit at its move.
const URL_SEGS = ["reveal", "doors", "exit-stairs", "pullout", "doorclip"]

/** Seeks a paused trip to t; past its URL moment, waits for the route and seeks again (no hold while scrubbing). */
async function seekTo(page, rec, to, t) {
  await page.evaluate((x) => window.__travel.seek(x), t)
  const urlAt = rec.segments.find((s) => URL_SEGS.includes(s.name))?.start ?? Infinity
  if (t > urlAt + 0.005) {
    const ok = await page.evaluate((u) => location.pathname === u, to)
    if (!ok) {
      await page.waitForFunction((u) => location.pathname === u, to, { timeout: 60000 })
      await page.waitForTimeout(120)
      await page.evaluate((x) => window.__travel.seek(x), t)
    }
  }
  await raf(page, 3)
}
const caption = (page) => page.evaluate(() => {
  const p = window.__travel.probe("about").platform
  return {
    phase: document.documentElement.getAttribute("data-station-phase") ?? "—",
    url: location.pathname,
    cam: p ? `${p.id ?? "map"} u ${p.cam.u.toFixed(2)} s ${p.cam.s.toFixed(2)}${p.underground ? " ↓" : ""}${p.inset ? ` +${p.inset}` : ""}` : "",
    train: p?.train.id ? `train ${p.train.arrive.toFixed(2)}/${p.train.doors.toFixed(2)} ${p.train.routeId} ${p.train.destination}` : "",
  }
})

// ── strips ─────────────────────────────────────────────────────────────────
async function stripLeg(browser, page, vp, theme, leg) {
  const rec = await page.evaluate((to) => window.__travel.start(to, { paused: true, source: "strip", mode: "platform" }), leg.to)
  if (!rec) throw new Error(`no trip ${leg.id}`)
  const plan = [{ t: 0, label: "start" }]
  for (const s of rec.segments) {
    const steps = ["reveal", "conceal"].includes(s.name) ? 2 : 12
    for (let k = 1; k <= steps; k++) plan.push({ t: s.start + (k / steps) * (s.end - s.start), label: `${s.name} ${k}/${steps}` })
  }
  // The stills (desktop), taken in time order with the frames (the trip completes at its last frame): the train at
  // half its braking speed, stopped with the doors open (the along view), the doorway at 50%.
  const stills = []
  if (vp.name === "desktop" && leg.id === "about-projects") {
    const arrive = rec.segments.find((s) => s.name === "arrive"), doors = rec.segments.find((s) => s.name === "doors"), clip = rec.segments.find((s) => s.name === "doorclip")
    // consist.ts: speed ∝ (1 − arrive)^(BRAKE_EXP − 1) = 1.2 → half speed at arrive = 1 − 0.5^(1/1.2).
    const half = 1 - Math.pow(0.5, 1 / 1.2)
    stills.push({ still: "train-decel50", t: arrive.start + half * (arrive.end - arrive.start) }, { still: "doors-open", t: doors.end - 0.001 }, { still: "doorclip50", t: clip.start + 0.5 * (clip.end - clip.start) })
  }
  const shots = []
  let k = 0
  for (const f of [...plan, ...stills].sort((a, b) => a.t - b.t || (a.still ? -1 : 1))) {
    await seekTo(page, rec, leg.to, f.t)
    if (f.still) { await page.screenshot({ path: path.join(OUT, `still-${TN(theme)}-${f.still}.png`) }); continue }
    const file = path.join(OUT, "frames", `strip-${TN(theme)}-${vp.name}-${leg.id}-${String(k++).padStart(3, "0")}.jpg`)
    await page.screenshot({ path: file, type: "jpeg", quality: 80 })
    shots.push({ ...f, file, ...(await caption(page)) })
  }
  await page.evaluate(() => window.__travel.play())
  await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
  await raf(page, 4)
  const record = await page.evaluate(() => window.__travel.last())
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
  const cells = await Promise.all(shots.map(async (f) => {
    const uri = `data:image/jpeg;base64,${(await readFile(f.file)).toString("base64")}`
    return `<figure><img src="${uri}" style="height:${vp.cellH}px"/><figcaption><b>${esc(f.label)}</b> · ${f.t.toFixed(3)} s<br/>${esc(f.cam)}${f.train ? `<br/>${esc(f.train)}` : ""}</figcaption></figure>`
  }))
  const segs = record.segments.map((s) => `${s.name} ${s.start.toFixed(2)}–${s.end.toFixed(2)}`).join(" · ")
  const html = `<html><body style="margin:0;background:#111;color:#ddd;font:10px ui-monospace,Menlo,monospace">
    <style>figure{margin:0 4px 6px 0;display:inline-block;vertical-align:top;max-width:${Math.round(vp.cellH * vp.width / vp.height)}px}
    figcaption{padding:3px 0;white-space:normal;line-height:1.3}h1{font-size:13px;margin:0;padding:8px}.row{padding:0 8px}</style>
    <h1>R4 · ${esc(leg.title)} · ${TN(theme)} · ${vp.name} ${vp.width}×${vp.height}${vp.name === "phone" ? " (× NAV.phoneScale 0.8)" : ""} · ${record.duration.toFixed(2)} s planned${record.diveFrom ? ` · doorway from ${esc(record.diveFrom)}` : ""}${record.path ? ` · ${esc(record.path.legs[0])}` : ""}<br/>${esc(segs)} · 12 equal steps per segment (seek)</h1>
    <div class="row">${cells.join("")}</div></body></html>`
  const ctx = await browser.newContext({ viewport: { width: vp.name === "phone" ? 1700 : 1720, height: 600 } })
  const sp = await ctx.newPage()
  await sp.setContent(html, { waitUntil: "load" })
  const file = path.join(OUT, `strip-${TN(theme)}-${vp.name}-${leg.id}.jpg`)
  await sp.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 86 })
  await ctx.close()
  log(`strip → ${path.relative(process.cwd(), file)} (${shots.length} frames)`)
  return { leg: leg.id, record, frames: shots.map(({ file: _f, ...s }) => s) }
}

// ── video (seek-rendered, 60 fps) ──────────────────────────────────────────
async function video(page, theme, vp) {
  const dir = path.join(OUT, "frames", `video-${TN(theme)}-${vp.name}`)
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  let n = 0
  const hold = async (k) => { for (let i = 0; i < k; i++) await page.screenshot({ path: path.join(dir, `${String(n++).padStart(5, "0")}.jpg`), type: "jpeg", quality: 88 }) }
  await hold(20)
  for (const leg of LEGS) {
    const rec = await page.evaluate((to) => window.__travel.start(to, { paused: true, source: "video", mode: "platform" }), leg.to)
    const frames = Math.round(rec.duration * 60)
    for (let f = 0; f <= frames; f++) {
      await seekTo(page, rec, leg.to, (f / 60))
      await page.screenshot({ path: path.join(dir, `${String(n++).padStart(5, "0")}.jpg`), type: "jpeg", quality: 88 })
    }
    await page.evaluate(() => window.__travel.play())
    await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
    await raf(page, 4)
    await hold(30) // half a second on the platform / the map
  }
  const file = path.join(OUT, `journey-${TN(theme)}-${vp.name}.mp4`)
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "60", "-i", path.join(dir, "%05d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "27", "-preset", "slow", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", file])
  log(`video → ${path.relative(process.cwd(), file)} (${n} frames @ 60 fps)`)
  return { file: path.basename(file), frames: n }
}

// ── real-time log ──────────────────────────────────────────────────────────
async function realtime(page) {
  await page.evaluate(() => {
    const rec = (window.__r4rec = { rows: [], calls: [], long: [] })
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) rec.long.push({ at: Math.round(e.startTime), ms: Math.round(e.duration) }) }).observe({ type: "longtask", buffered: false })
    } catch { /* no longtask support */ }
    let last = performance.now()
    const tick = (now) => {
      const p = window.__travel.probe("about").platform
      const c = p?.cam
      rec.rows.push([Math.round(now * 10) / 10, Math.round((now - last) * 100) / 100, document.documentElement.getAttribute("data-station-phase") ?? "rest",
        c ? c.u : 0, c ? c.s : 0, c ? c.lx : 0, c ? c.ly : 0, c ? c.lz : 0, c ? c.h : 0, c ? c.pitch : 0, c ? c.yaw : 0, c ? c.fov : 0,
        p?.train.id ? p.train.arrive : 0, p?.train.id ? p.train.doors : 0, window.__cityPerf?.calls ?? 0])
      last = now
      if (!rec.stop) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  for (const leg of LEGS) {
    await page.evaluate((to) => window.__travel.start(to, { source: "log", mode: "platform" }), leg.to)
    await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
    await page.waitForTimeout(700)
  }
  return page.evaluate(() => { window.__r4rec.stop = true; return { rows: window.__r4rec.rows, long: window.__r4rec.long } })
}

function summarise(rows) {
  const COLS = ["t", "dt", "phase", "u", "s", "lx", "ly", "lz", "h", "pitch", "yaw", "fov", "arrive", "doors", "calls"]
  // Perceived camera speed per frame (per second).
  const speed = rows.map((r, i) => {
    if (i === 0) return 0
    const a = rows[i - 1]
    const pan = Math.hypot(r[5] - a[5], r[6] - a[6], r[7] - a[7]) / Math.max(1e-6, (r[8] + a[8]) / 2)
    const v = pan + Math.abs(Math.log(Math.max(1e-6, r[8]) / Math.max(1e-6, a[8]))) + Math.abs(r[9] - a[9]) + Math.abs(r[10] - a[10]) + 0.5 * Math.abs(r[11] - a[11])
    return r[1] > 0 ? v / (r[1] / 1000) : 0
  })
  const csv = [COLS.concat("speed").join(",")].concat(rows.map((r, i) => r.concat(Math.round(speed[i] * 1000) / 1000).join(","))).join("\n") + "\n"
  const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0 }
  const phases = {}
  const dts = rows.slice(3).map((r) => r[1])
  for (const [i, r] of rows.entries()) { if (i < 3) continue; (phases[r[2]] ??= []).push(i) }
  const per = {}
  for (const [ph, idx] of Object.entries(phases)) {
    const d = idx.map((i) => rows[i][1])
    const sum = d.reduce((a, b) => a + b, 0)
    per[ph] = { frames: d.length, fps: Math.round((d.length * 1000) / sum * 10) / 10, p50: pct(d, 0.5), p95: pct(d, 0.95), p99: pct(d, 0.99), max: Math.max(...d), over25ms: d.filter((x) => x > 25).length,
      calls: [Math.min(...idx.map((i) => rows[i][14])), Math.max(...idx.map((i) => rows[i][14]))] }
  }
  // Speed dips inside each camera move (dive+stairs, exit-stairs+pullout): a frame below 35% of its ±0.2 s
  // neighbourhood, excluding the first and last 0.2 s of the move (the ease in and out).
  const moves = []
  let cur = null
  for (const [i, r] of rows.entries()) {
    const inMove = ["dive", "stairs", "exit", "pullout"].includes(r[2])
    if (inMove && !cur) cur = { from: i, kind: r[2] === "dive" ? "map → platform" : "platform → map" }
    if (!inMove && cur) { cur.to = i - 1; moves.push(cur); cur = null }
  }
  const dips = moves.map((m) => {
    const t0 = rows[m.from][0], t1 = rows[m.to][0]
    let worst = Infinity, at = null
    for (let i = m.from; i <= m.to; i++) {
      const t = rows[i][0]
      if (t - t0 < 200 || t1 - t < 200) continue
      let sum = 0, n = 0
      for (let j = m.from; j <= m.to; j++) if (Math.abs(rows[j][0] - t) <= 200) { sum += speed[j]; n++ }
      const r = speed[i] / (sum / n)
      if (r < worst) { worst = r; at = Math.round(t - t0) }
    }
    return { move: m.kind, ms: Math.round(t1 - t0), minRatio: Math.round(worst * 100) / 100, atMs: at, pass: worst >= 0.35 }
  })
  return { csv, frameTime: { p50: pct(dts, 0.5), p95: pct(dts, 0.95), p99: pct(dts, 0.99), max: Math.max(...dts), over25ms: dts.filter((x) => x > 25).length, frames: dts.length }, phases: per, speedDips: dips }
}

/** The train's own draw calls: the same paused frame with the train shown (doors open) and hidden (arrive 0). */
async function trainCalls(page) {
  await page.evaluate(() => window.__travel.start("/about", { source: "perf", mode: "platform" }))
  await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
  const rec = await page.evaluate(() => window.__travel.start("/projects", { paused: true, source: "perf", mode: "platform" }))
  const doors = rec.segments.find((s) => s.name === "doors"), clip = rec.segments.find((s) => s.name === "doorclip")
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
  const map = await page.evaluate(async () => { window.__travel.start("/", { source: "perf", mode: "platform" }); return true })
  void map
  await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 })
  await page.waitForTimeout(1300)
  const atMap = await page.evaluate(() => window.__cityPerf?.calls ?? null)
  return { map: atMap, platformNoTrain: hidden, platformWithTrain: shown, train: shown != null && hidden != null ? shown - hidden : null, doorway: inset }
}

await mkdir(path.join(OUT, "frames"), { recursive: true })
await writeFile(path.join(OUT, ".gitignore"), "frames/\n")
const { browser, mode } = await launch()
log(mode)
const journey = { when: new Date().toISOString(), base: BASE, mode, runs: [], videos: [] }
let perf = { when: journey.when, base: BASE, mode, note: "real time: rAF intervals per <html data-station-phase>; calls = window.__cityPerf (DOM canvas, previous frame, 500 ms windows); speed = perceived camera speed (see strips.mjs header)", runs: [] }
try { perf = JSON.parse(await readFile(path.join(OUT, "perf.json"), "utf8")); perf.runs = perf.runs.filter(() => !WHAT.includes("log")) } catch { /* fresh */ }
try {
  for (const theme of THEMES) for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dsf, hasTouch: vp.name === "phone", colorScheme: theme === "light" ? "light" : "dark" })
    const page = await ctx.newPage()
    const errors = []
    page.on("pageerror", (e) => errors.push(String(e.message || e)))
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()) })
    if (WHAT.includes("strips")) {
      await openHome(page, theme)
      const legs = []
      for (const leg of LEGS) legs.push(await stripLeg(browser, page, vp, theme, leg))
      journey.runs.push({ theme, viewport: vp.name, legs, errors: [...errors] })
    }
    if (WHAT.includes("video") && vp.name === "desktop") {
      await openHome(page, theme)
      journey.videos.push({ theme, ...(await video(page, theme, vp)) })
    }
    if (WHAT.includes("log")) {
      await openHome(page, theme)
      const raw = await realtime(page)
      const sum = summarise(raw.rows)
      await writeFile(path.join(OUT, `log-${TN(theme)}-${vp.name}.csv`), sum.csv)
      const tc = await trainCalls(page)
      perf.runs.push({ theme, viewport: vp.name, frameTime: sum.frameTime, phases: sum.phases, speedDips: sum.speedDips, longTasks: raw.long, drawCalls: tc })
      log(`log ${TN(theme)} ${vp.name}: frame p50 ${sum.frameTime.p50} p95 ${sum.frameTime.p95} p99 ${sum.frameTime.p99} max ${sum.frameTime.max} ms · >25ms ×${sum.frameTime.over25ms} · long tasks ${raw.long.length}`)
      log(`  ${Object.entries(sum.phases).map(([p, v]) => `${p} ${v.fps}fps`).join(" · ")}`)
      log(`  dips ${JSON.stringify(sum.speedDips)} · calls ${JSON.stringify(tc)}`)
    }
    if (errors.length) log(`console errors (${theme} ${vp.name}):`, errors.slice(0, 5))
    await ctx.close()
  }
} finally {
  await browser.close()
}
if (WHAT.includes("strips") || WHAT.includes("video")) await writeFile(path.join(OUT, "journey.json"), JSON.stringify(journey, null, 2) + "\n")
if (WHAT.includes("log")) await writeFile(path.join(OUT, "perf.json"), JSON.stringify(perf, null, 2) + "\n")
log("done")
