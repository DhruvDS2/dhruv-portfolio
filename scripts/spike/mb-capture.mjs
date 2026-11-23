#!/usr/bin/env node
// Lane MB spike (spike/mapbox only): ours (the running `next` preview) vs /dev/mapbox at 1440×900.
//   node scripts/spike/mb-capture.mjs [--ours http://localhost:3200] [--mb http://localhost:3310] [--only stills|fps|video]
// Writes docs/screens/mb/: raw stills, side-by-side composites (sbs-*.png), fps.json, hosts.json (HOSTNAMES only,
// never URLs: Mapbox request URLs carry the access token), trip videos (webm from Playwright → mp4 via local ffmpeg).
// GPU headless Chromium launched exactly like scripts/shots.mjs.
import { chromium } from "playwright"
import { mkdir, writeFile, readFile, rename, rm, readdir } from "node:fs/promises"
import { execFileSync } from "node:child_process"
import path from "node:path"

const ROOT = new URL("../../", import.meta.url).pathname
const OUT = path.join(ROOT, "docs/screens/mb")
const argv = process.argv.slice(2)
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d }
const OURS = opt("ours", "http://localhost:3200")
const MB = opt("mb", "http://localhost:3310") + "/dev/mapbox"
const ONLY = opt("only", "all")
const VP = { width: 1440, height: 900 }
const log = (...a) => console.log("[mb]", ...a)
const hosts = new Set()
const scrub = (s) => String(s).replace(/pk\.[A-Za-z0-9._-]+/g, "<token>")

await mkdir(OUT, { recursive: true })
const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })

async function newPage(ctxOpts = {}) {
  const ctx = await browser.newContext({ viewport: VP, deviceScaleFactor: 1, ...ctxOpts })
  const p = await ctx.newPage()
  p.on("request", (r) => { try { const h = new URL(r.url()).hostname; if (h) hosts.add(h) } catch {} })
  p.on("pageerror", (e) => log("pageerror", scrub(e.message).slice(0, 200)))
  return { ctx, p }
}
async function openOurs(p) {
  await p.goto(OURS + "/", { waitUntil: "load", timeout: 120000 })
  await p.waitForFunction(() => !!window.__travel, null, { timeout: 60000 })
  await p.waitForTimeout(6000)
}
async function openMb(p, q = "") {
  await p.goto(MB + q, { waitUntil: "load", timeout: 120000 })
  await p.waitForFunction(() => window.__mb?.ready, null, { timeout: 60000 })
  await p.waitForTimeout(1500)
}
/** rAF frames over `ms` (plus the longest gap). */
const countFrames = (p, ms) => p.evaluate((ms) => new Promise((res) => {
  let n = 0, last = performance.now(), maxGap = 0; const t0 = last
  const f = (t) => { n++; maxGap = Math.max(maxGap, t - last); last = t; if (t - t0 < ms) requestAnimationFrame(f); else res({ fps: +(n / ((t - t0) / 1000)).toFixed(1), maxGapMs: +maxGap.toFixed(1), frames: n }) }
  requestAnimationFrame(f)
}), ms)

// ── stills ──
const SHOTS = ["overview", "times", "mid", "wall"]
async function stills() {
  if (opt("q")) return mbOnly()
  // ours: rest at "/", then the trip paused and scrubbed (segments from __travel.trips())
  {
    const { ctx, p } = await newPage()
    await openOurs(p)
    await p.screenshot({ path: path.join(OUT, "ours-overview.png") })
    await p.evaluate(() => window.__travel.start("/experience", { paused: true }))
    await p.waitForTimeout(500)
    const trip = await p.evaluate(() => window.__travel.trips().slice(-1)[0])
    const seg = Object.fromEntries(trip.segments.map((s) => [s.name, s]))
    const at = { times: seg.ride.start, mid: (seg.ride.start + seg.ride.end) / 2, wall: seg.ride.end }
    for (const k of ["times", "mid", "wall"]) {
      await p.evaluate((s) => window.__travel.seek(s), at[k])
      await p.waitForTimeout(900)
      await p.screenshot({ path: path.join(OUT, `ours-${k}.png`) })
    }
    await writeFile(path.join(OUT, "ours-trip.json"), JSON.stringify({ segments: trip.segments, duration: trip.duration, seekTimes: at }, null, 2))
    await ctx.close()
  }
  await mbOnly()
}
async function mbOnly() {
  // mapbox: one page per frame (view=… / ride=…), plus the layer-split fakes
  const Q = { overview: "", times: "?view=times", mid: "?ride=0.5", wall: "?view=wall",
    "split-times": "?split=1&view=times&ride=0", "split-mid": "?split=1&ride=0.5", "split-off-times": "?split=1&view=times",
    "split-side": "?split=1&view=side&ride=0.08", "side": "?view=side&ride=0.08" }
  const ONLY_Q = opt("q"); for (const [k, q] of Object.entries(Q).filter(([k]) => !ONLY_Q || ONLY_Q.split(",").includes(k))) {
    const { ctx, p } = await newPage()
    await openMb(p, q)
    await p.waitForTimeout(1500)
    await p.screenshot({ path: path.join(OUT, `mb-${k}.png`) })
    await ctx.close()
    log("mb still", k)
  }
  if (opt("q")) return
  // side-by-side composites, rendered by the browser itself (no image libs needed)
  const { ctx, p } = await newPage({ viewport: { width: 1440, height: 520 } })
  for (const k of SHOTS) {
    const a = (await readFile(path.join(OUT, `ours-${k}.png`))).toString("base64")
    const b = (await readFile(path.join(OUT, `mb-${k}.png`))).toString("base64")
    await p.setContent(`<body style="margin:0;background:#0b0c0e;font:12px ui-monospace,monospace;color:#cfd3d8;display:flex;gap:0">
      ${[["OURS (next @3200, r3f)", a], ["MAPBOX GL v3 Standard night", b]].map(([t, d]) => `<figure style="margin:0;width:720px">
      <figcaption style="padding:8px 10px;height:20px;letter-spacing:.08em">${t} · ${k}</figcaption>
      <img style="width:720px;height:450px;display:block" src="data:image/png;base64,${d}"></figure>`).join("")}</body>`)
    await p.waitForTimeout(200)
    await p.screenshot({ path: path.join(OUT, `sbs-${k}.png`), fullPage: true })
  }
  await ctx.close()
}

// ── fps: rest (2 s) and during the trip ──
async function fps() {
  const res = {}
  {
    const { ctx, p } = await newPage()
    await openOurs(p)
    res.ours_rest = await countFrames(p, 2000)
    await p.evaluate(() => { window.__travel.start("/experience") })
    res.ours_trip_descend_ride = await countFrames(p, 2250)   // descend 0–0.5 s + ride 0.5–2.25 s
    res.ours_trip_dive_fold = await countFrames(p, 2240)      // dive + fold to 4.49 s
    await ctx.close()
  }
  {
    // ours, second run: a fresh page again (the route changed to /experience); still one trip per page load
    const { ctx, p } = await newPage()
    await openOurs(p)
    await p.evaluate(() => { window.__travel.start("/experience") })
    res.ours_trip_run2_descend_ride = await countFrames(p, 2250)
    await ctx.close()
  }
  {
    const { ctx, p } = await newPage()
    await openMb(p)
    await p.waitForTimeout(2000)
    const r0 = await p.evaluate(() => window.__mb.renders)
    res.mb_rest = await countFrames(p, 2000)
    res.mb_rest.mapRenders = (await p.evaluate(() => window.__mb.renders)) - r0
    const r1 = await p.evaluate(() => { window.__mb.start(); return window.__mb.renders })
    res.mb_trip = await countFrames(p, 5100)
    res.mb_trip.mapRenders = (await p.evaluate(() => window.__mb.renders)) - r1
    res.mb_trip.mapRenderFps = +(res.mb_trip.mapRenders / 5.1).toFixed(1)
    // the same trip again on this page: tiles/3D models now cached (the first run above is the cold one)
    await p.waitForTimeout(3000)
    const r2 = await p.evaluate(() => { window.__mb.start(); return window.__mb.renders })
    res.mb_trip_warm = await countFrames(p, 5100)
    res.mb_trip_warm.mapRenders = (await p.evaluate(() => window.__mb.renders)) - r2
    await ctx.close()
  }
  {
    const { ctx, p } = await newPage()
    await openMb(p, "?split=1")
    await p.waitForTimeout(2000)
    const r1 = await p.evaluate(() => { window.__mb.start(); return window.__mb.renders })
    res.mb_split_trip = await countFrames(p, 5100)
    res.mb_split_trip.mapRenders = (await p.evaluate(() => window.__mb.renders)) - r1
    await p.waitForTimeout(3000)
    const r2 = await p.evaluate(() => { window.__mb.start(); return window.__mb.renders })
    res.mb_split_trip_warm = await countFrames(p, 5100)
    res.mb_split_trip_warm.mapRenders = (await p.evaluate(() => window.__mb.renders)) - r2
    await ctx.close()
  }
  res.gpu = await (async () => { const { ctx, p } = await newPage(); await p.goto("about:blank"); const g = await p.evaluate(() => { const c = document.createElement("canvas").getContext("webgl"); const e = c?.getExtension("WEBGL_debug_renderer_info"); return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : "unknown" }); await ctx.close(); return g })()
  await writeFile(path.join(OUT, "fps.json"), JSON.stringify(res, null, 2))
  log("fps", JSON.stringify(res))
}

// ── videos: Playwright recordVideo (webm) → mp4 with the local ffmpeg if present ──
async function videos() {
  const tmp = path.join(OUT, "_video")
  const W = opt("which"); for (const which of ["ours", "mb", "mb-split"].filter((w) => !W || W.split(",").includes(w))) {
    await rm(tmp, { recursive: true, force: true })
    const t0 = Date.now()
    const { ctx, p } = await newPage({ recordVideo: { dir: tmp, size: VP } })
    if (which === "ours") await openOurs(p); else await openMb(p, which === "mb-split" ? "?split=1" : "")
    const startS = (Date.now() - t0) / 1000
    if (which === "ours") await p.evaluate(() => { window.__travel.start("/experience") })
    else await p.evaluate(() => window.__mb.start())
    await p.waitForTimeout(which === "ours" ? 5500 : 6000)
    await ctx.close()
    const webm = (await readdir(tmp)).find((f) => f.endsWith(".webm"))
    const src = path.join(tmp, webm), base = path.join(OUT, `trip-${which}`)
    try {
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(Math.max(0, startS - (which === "ours" ? 0.8 : 2.5))), "-i", src,
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", base + ".mp4"])
      log("video", base + ".mp4")
    } catch (e) {
      await rename(src, base + ".webm"); log("ffmpeg failed, kept webm", e.message)
    }
  }
  await rm(tmp, { recursive: true, force: true })
}

try {
  if (ONLY === "all" || ONLY === "stills") await stills()
  if (ONLY === "all" || ONLY === "fps") await fps()
  if (ONLY === "all" || ONLY === "video") await videos()
} finally {
  const prev = await readFile(path.join(OUT, "hosts.json"), "utf8").then(JSON.parse).catch(() => [])
  await writeFile(path.join(OUT, "hosts.json"), JSON.stringify([...new Set([...prev, ...hosts])].sort(), null, 2))
  await browser.close()
}
