#!/usr/bin/env node
/**
 * shots.mjs — the Lane I screenshot harness (CITY-BUILD.md §3, task I1).
 *
 *   npm run shots -- --task <id> [options]
 *
 * What it does:
 *   1. Starts `next dev` for THIS checkout (works inside any git worktree) on a free
 *      port (or --port N), warms the route, then opens "/" with Playwright. With --prod it
 *      serves the last production build instead (`next start`; run `npm run build` first):
 *      dev compiles on demand and runs React's dev build + StrictMode, so dev timings (when
 *      the map first paints, startup stalls) are not production timings (part 6).
 *   2. Captures 1440×900 and 390×844 at t = 0.5s, 2s and 5s after navigation.
 *   3. Captures docs/reference/preview.html (served by a tiny built-in static server,
 *      no redirects, no `npx serve` needed) at the same sizes and times.
 *   4. Optional --variants (e.g. "vs=2|vs=4|vs=6") → extra 1440×900 captures at t=5s
 *      of "/?<variant>", plus variants.png.
 *   5. Writes docs/screens/<id>/grid.png: app vs preview.html vs groma-reference.png.
 *   6. Writes docs/screens/<id>/perf.json: draw calls / triangles per frame (counted by
 *      wrapping the WebGL draw calls — works with or without the ?perf overlay), FPS
 *      over 2s, firstDrawMs (ms from navigation start to the first frame with DOM draw
 *      calls) and the longest frame gap, the GPU string, and city.bin raw + gzip size.
 *
 * Options:
 *   --task <id>          output folder name under docs/screens/ (required)
 *   --port <n>           dev-server port (default: first free port from 3100)
 *   --prod               serve the production build (`next start`) instead of `next dev`;
 *                        needs apps/web/.next from `npm run build -w @dhruv/web`
 *   --url <url>          use an already-running server instead of starting one
 *   --path /about        route to capture instead of "/" (pages lanes)
 *   --params "a=1&b=2"   query string added to every app capture (e.g. "gap=550")
 *   --variants "a|b|c"   extra desktop captures at t=5s, one per query string
 *   --times 0.5,2,5      capture times in seconds
 *   --compare <prevId>   also write compare.png: every frame present in both
 *                        docs/screens/<prevId>/ and this run, side by side (before | after)
 *   --no-preview         skip preview.html
 *   --reduced-motion     emulate prefers-reduced-motion: reduce in every capture context
 *   --mobile-only / --desktop-only
 *   --reduced-motion     app captures (and the warm-up) emulate prefers-reduced-motion: reduce
 *                        (Playwright `reducedMotion`); without it nothing is emulated
 *
 * Rendering uses Chromium's new headless mode with ANGLE/Metal, so it runs on the real
 * GPU (FPS numbers mean something). Falls back to the SwiftShader headless shell.
 */
import { chromium } from "playwright"
import { spawn } from "node:child_process"
import { createServer } from "node:http"
import net from "node:net"
import { mkdir, readFile, writeFile, stat } from "node:fs/promises"
import { existsSync } from "node:fs"
import { gzipSync } from "node:zlib"
import path from "node:path"

const ROOT = new URL("../", import.meta.url).pathname
const argv = process.argv.slice(2)
const flag = (name) => argv.includes(`--${name}`)
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : def
}

const task = opt("task")
if (!task) {
  console.error("usage: npm run shots -- --task <id> [--port N] [--url URL] [--params q] [--variants 'a|b'] [--times 0.5,2,5]")
  process.exit(1)
}
const OUT = path.join(ROOT, "docs/screens", task)
const TIMES = opt("times", "0.5,2,5").split(",").map(Number)
const PARAMS = opt("params", "")
const VARIANTS = opt("variants", "") ? opt("variants").split("|") : []
const REDUCED_MOTION = flag("reduced-motion")
const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, dsf: 1 },
  { name: "mobile", width: 390, height: 844, dsf: 2 },
].filter(v => !(flag("mobile-only") && v.name === "desktop") && !(flag("desktop-only") && v.name === "mobile"))

const log = (...a) => console.log("[shots]", ...a)

// ── helpers ────────────────────────────────────────────────────────────────
function portFree(port) {
  return new Promise(res => {
    const s = net.createServer().once("error", () => res(false)).once("listening", () => s.close(() => res(true)))
    s.listen(port, "127.0.0.1")
  })
}
async function freePort(start) {
  for (let p = start; p < start + 200; p++) if (await portFree(p)) return p
  throw new Error("no free port")
}
async function waitHttp(url, timeoutMs, cancel = { done: false }) {
  const t0 = Date.now()
  while (!cancel.done && Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(url); if (r.ok) return } catch {}
    await new Promise(r => setTimeout(r, 500))
  }
  if (!cancel.done) throw new Error(`timed out waiting for ${url}`)
}
const withQuery = (base, q) => (q ? `${base}${base.includes("?") ? "&" : "?"}${q}` : base)

// Static server for docs/reference (preview.html, reference PNGs). No redirects.
const TYPES = { ".html": "text/html", ".png": "image/png", ".js": "text/javascript", ".json": "application/json", ".css": "text/css" }
async function startStatic(dir) {
  const port = await freePort(4748)
  const server = createServer(async (req, res) => {
    const rel = decodeURIComponent((req.url || "/").split("?")[0]).replace(/^\/+/, "") || "preview.html"
    const file = path.join(dir, rel)
    if (!file.startsWith(dir) || !existsSync(file)) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" })
    res.end(await readFile(file))
  })
  await new Promise(r => server.listen(port, "127.0.0.1", r))
  return { server, url: `http://127.0.0.1:${port}` }
}

// Counts WebGL draw calls and triangles per animation frame, plus FPS.
// Only contexts whose canvas is in the DOM count toward `calls` (the scene budget, RULES 5).
// Detached/offscreen contexts (troika's SDF glyph generator renders label glyphs on a detached
// 2048×128 canvas, one draw per glyph, once) go to `offCalls`: before Nov 22 they were summed in,
// which produced the "53-draw-call spike" (21 scene + 32 glyphs in one frame), see
// docs/gates/mobile-investigation-1122.md.
const PERF_INIT = () => {
  const st = { calls: 0, tris: 0, offCalls: 0, frames: [], t: [], firstDrawAt: null, maxGap: 0, last: 0 }
  window.__shotsPerf = st
  const wrap = (proto) => {
    if (!proto) return
    const tri = (mode, count, inst) => (mode === 4 ? (count / 3) * (inst || 1) : 0)
    const w = (name, fn) => {
      const orig = proto[name]
      if (!orig) return
      proto[name] = function (...a) {
        const c = this.canvas
        if (c && c.isConnected) { st.calls++; st.tris += fn(a) } else st.offCalls++
        return orig.apply(this, a)
      }
    }
    w("drawArrays", a => tri(a[0], a[2]))
    w("drawElements", a => tri(a[0], a[1]))
    w("drawArraysInstanced", a => tri(a[0], a[2], a[3]))
    w("drawElementsInstanced", a => tri(a[0], a[1], a[4]))
  }
  wrap(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype)
  wrap(window.WebGLRenderingContext && WebGLRenderingContext.prototype)
  const loop = (now) => {
    if (st.firstDrawAt === null && st.calls > 0) st.firstDrawAt = Math.round(now) // ms from navigation start
    if (st.last && now - st.last > st.maxGap) st.maxGap = Math.round(now - st.last)
    st.last = now
    st.frames.push({ calls: st.calls, tris: st.tris, off: st.offCalls }); st.t.push(now)
    if (st.frames.length > 600) { st.frames.shift(); st.t.shift() }
    st.calls = 0; st.tris = 0; st.offCalls = 0
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}

async function launch() {
  try {
    const b = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })
    return { browser: b, mode: "chromium new-headless (ANGLE/Metal GPU)" }
  } catch (e) {
    log("GPU headless unavailable, falling back to SwiftShader:", e.message.split("\n")[0])
    return { browser: await chromium.launch(), mode: "headless shell (SwiftShader, FPS not representative)" }
  }
}

async function capture(browser, url, vp, times, prefix) {
  const ctx = await browser.newContext({ colorScheme: "dark",
    viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dsf,
    ...(REDUCED_MOTION ? { reducedMotion: "reduce" } : {}),
  })
  await ctx.addInitScript(PERF_INIT)
  const page = await ctx.newPage()
  const errors = []
  page.on("pageerror", e => errors.push(String(e.message || e)))
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()) })
  const t0 = Date.now()
  await page.goto(url, { waitUntil: "commit", timeout: 180000 })
  const files = []
  for (const t of times) {
    const wait = t0 + t * 1000 - Date.now()
    if (wait > 0) await page.waitForTimeout(wait)
    const file = path.join(OUT, `${prefix}-${vp.name}-t${t}s.png`)
    // New-headless GPU capture occasionally fails with "Unable to capture screenshot" when a
    // second context starts right after the first (seen Nov 22, 1 in 3 full runs); retry briefly.
    for (let i = 0; ; i++) {
      try { await page.screenshot({ path: file }); break }
      catch (e) { if (i >= 3) throw e; log(`screenshot retry ${i + 1}: ${String(e.message).split("\n")[0]}`); await page.waitForTimeout(300) }
    }
    files.push({ t, file })
  }
  // Perf: sample 2s of frames after the last capture.
  await page.evaluate(() => { const s = window.__shotsPerf; if (s) { s.frames = []; s.t = [] } })
  await page.waitForTimeout(2000)
  const perf = await page.evaluate(() => {
    const s = window.__shotsPerf
    if (!s || s.frames.length < 2) return null
    const fr = s.frames.slice(1).filter(f => f.calls > 0)
    const calls = fr.map(f => f.calls).sort((a, b) => a - b)
    const tris = fr.map(f => f.tris).sort((a, b) => a - b)
    const dur = (s.t[s.t.length - 1] - s.t[0]) / 1000
    const gl = document.createElement("canvas").getContext("webgl2")
    const ext = gl && gl.getExtension("WEBGL_debug_renderer_info")
    return {
      drawCallsMedian: calls[Math.floor(calls.length / 2)] ?? 0,
      drawCallsMax: calls[calls.length - 1] ?? 0,
      trianglesMedian: Math.round(tris[Math.floor(tris.length / 2)] ?? 0),
      fps: Math.round(((s.frames.length - 1) / dur) * 10) / 10,
      renderedFrames: fr.length,
      offscreenDrawCallsMax: Math.max(0, ...s.frames.map(f => f.off || 0)), // detached contexts (glyph generator), not the scene
      firstDrawMs: s.firstDrawAt, // first frame with DOM draw calls, ms from navigation start
      longestFrameGapMs: s.maxGap, // whole load (startup stalls show here)
      gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
      cityPerf: window.__cityPerf ?? null, // filled by Lane A's ?perf overlay when present
    }
  })
  await ctx.close()
  return { files, perf, errors: [...new Set(errors)].slice(0, 20) }
}

async function toDataUri(file) {
  return `data:image/png;base64,${(await readFile(file)).toString("base64")}`
}

async function grid(browser, rows, outFile, title) {
  const cell = async (c) => c.file
    ? `<figure><img src="${await toDataUri(c.file)}" style="height:${c.h}px"/><figcaption>${c.label}</figcaption></figure>`
    : `<figure><div class="empty" style="height:${c.h}px;width:${c.w || 200}px"></div><figcaption>${c.label}</figcaption></figure>`
  let html = `<html><body style="margin:0;background:#111;color:#ddd;font:12px ui-monospace,Menlo,monospace">
    <style>figure{margin:0 8px 8px 0;display:inline-block;vertical-align:top}figcaption{padding:4px 0}
    .row{white-space:nowrap;padding:8px}.empty{background:#222}h1{font-size:14px;padding:8px 8px 0;margin:0}</style>
    <h1>${title}</h1>`
  for (const row of rows) {
    html += `<div class="row"><div style="padding:0 0 4px">${row.label}</div>`
    for (const c of row.cells) html += await cell(c)
    html += `</div>`
  }
  html += `</body></html>`
  const ctx = await browser.newContext({ colorScheme: "dark", viewport: { width: 800, height: 600 } })
  const page = await ctx.newPage()
  await page.setContent(html, { waitUntil: "load" })
  await page.screenshot({ path: outFile, fullPage: true })
  await ctx.close()
}

// ── main ───────────────────────────────────────────────────────────────────
await mkdir(OUT, { recursive: true })
let dev = null
let base = opt("url")
const cleanup = () => {
  if (dev && !dev.killed) { try { process.kill(-dev.pid, "SIGTERM") } catch {} }
}
process.on("SIGINT", () => { cleanup(); process.exit(130) })

try {
  if (!base) {
    const port = opt("port") ? Number(opt("port")) : await freePort(3100)
    if (!(await portFree(port))) throw new Error(`port ${port} is busy (pass --url to reuse a running server)`)
    const PROD = flag("prod")
    if (PROD && !existsSync(path.join(ROOT, "apps/web/.next/BUILD_ID"))) throw new Error("--prod needs a production build: npm run build -w @dhruv/web")
    log(`starting next ${PROD ? "start (production build)" : "dev"} on :${port} in ${path.join(ROOT, "apps/web")}`)
    dev = spawn(path.join(ROOT, "node_modules/.bin/next"), [PROD ? "start" : "dev", "-p", String(port)], {
      cwd: path.join(ROOT, "apps/web"), detached: true, stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    })
    let devLog = ""
    // Must be "localhost": Next 16 dev blocks /_next/* dev resources for other origins
    // (127.0.0.1 counts as cross-origin), so the page would never hydrate (0 draw calls).
    base = `http://localhost:${port}`
    // Next 16 refuses a second dev server per directory and prints the running one's
    // URL; reuse it (never kill a server this script didn't start).
    const cancel = { done: false }
    const ready = new Promise((resolve, reject) => {
      let reused = false
      const onData = d => {
        devLog += d
        const m = !reused && devLog.match(/existing server at (http:\/\/[^\s,]+)/)
        if (m) { reused = true; base = m[1].replace(/\/$/, ""); log(`reusing the dev server already running for this checkout: ${base}`); resolve() }
      }
      dev.stdout.on("data", onData)
      dev.stderr.on("data", onData)
      dev.on("exit", code => setTimeout(() => reject(new Error(`next dev exited (${code})`)), 300))
      waitHttp(`${base}/`, 180000, cancel).then(resolve, reject)
    })
    try { await ready } catch (e) { console.error(devLog.slice(-3000)); throw e } finally { cancel.done = true }
    await waitHttp(`${base}/`, 180000)
  }
  const PATH = opt("path", "/")
  const appUrl = withQuery(`${base}${PATH.startsWith("/") ? PATH : "/" + PATH}`, PARAMS)

  const { browser, mode } = await launch()
  log("browser:", mode)

  // Warm-up: compile the route and fetch the data once so t=0.5s means a warm load.
  for (const f of ["/data/city.bin", "/data/subway.json", "/data/boroughs.json"]) { try { await fetch(base + f) } catch {} }
  {
    const ctx = await browser.newContext({ colorScheme: "dark", viewport: { width: 1440, height: 900 }, ...(REDUCED_MOTION ? { reducedMotion: "reduce" } : {}) })
    const p = await ctx.newPage()
    await p.goto(appUrl, { waitUntil: "load", timeout: 180000 })
    await p.waitForTimeout(4000)
    await ctx.close()
  }

  const results = { task, when: new Date().toISOString(), browser: mode, url: appUrl, server: opt("url") ? "external" : flag("prod") ? "next start" : "next dev", app: {}, preview: {}, variants: {} }
  if (REDUCED_MOTION) results.reducedMotion = true

  for (const vp of VIEWPORTS) {
    log(`app ${vp.name} ${vp.width}x${vp.height}`)
    results.app[vp.name] = await capture(browser, appUrl, vp, TIMES, "app")
  }

  let stat_ = null
  if (!flag("no-preview")) {
    stat_ = await startStatic(path.join(ROOT, "docs/reference"))
    for (const vp of VIEWPORTS) {
      log(`preview.html ${vp.name}`)
      results.preview[vp.name] = await capture(browser, `${stat_.url}/preview.html`, vp, TIMES, "preview")
    }
  }

  for (const v of VARIANTS) {
    log(`variant ${v}`)
    const vp = VIEWPORTS.find(x => x.name === "desktop") || VIEWPORTS[0]
    const r = await capture(browser, withQuery(`${base}${PATH.startsWith("/") ? PATH : "/" + PATH}`, [PARAMS, v].filter(Boolean).join("&")), vp, [TIMES[TIMES.length - 1]], `variant-${v.replace(/[^a-z0-9=.-]/gi, "_")}`)
    results.variants[v] = r
  }

  // Grid: one row per viewport: app t=0.5/2/5 | preview t=5 | groma-reference (desktop row).
  const ref = path.join(ROOT, "docs/reference/groma-reference.png")
  const rows = []
  for (const vp of VIEWPORTS) {
    const h = vp.name === "desktop" ? 300 : 420
    const cells = results.app[vp.name].files.map(f => ({ file: f.file, label: `app t=${f.t}s`, h }))
    const pv = results.preview[vp.name]?.files.at(-1)
    if (pv) cells.push({ file: pv.file, label: `preview.html t=${pv.t}s`, h })
    if (vp.name === "desktop") cells.push({ file: ref, label: "groma-reference.png", h })
    const p = results.app[vp.name].perf
    rows.push({ label: `${vp.name} ${vp.width}×${vp.height}${p ? ` · ${p.drawCallsMedian} draw calls · ${p.fps} fps` : ""}`, cells })
  }
  await grid(browser, rows, path.join(OUT, "grid.png"), `${task} · ${results.when} · ${mode}`)
  if (VARIANTS.length) {
    const cells = VARIANTS.map(v => ({ file: results.variants[v].files[0].file, label: `?${v}`, h: 300 }))
    await grid(browser, [{ label: "variants (1440×900, t=5s)", cells }], path.join(OUT, "variants.png"), `${task} variants`)
  }
  // Before/after against a previous run (same file names).
  const prev = opt("compare")
  if (prev) {
    const { readdir } = await import("node:fs/promises")
    const prevDir = path.join(ROOT, "docs/screens", prev)
    const mine = (await readdir(OUT)).filter(f => /^(app|variant)-.*\.png$/.test(f)).sort()
    const theirs = new Set(existsSync(prevDir) ? await readdir(prevDir) : [])
    const pairs = mine.filter(f => theirs.has(f))
    if (pairs.length) {
      const rows = pairs.map(f => ({
        label: f.replace(/\.png$/, ""),
        cells: [
          { file: path.join(prevDir, f), label: `before (${prev})`, h: f.includes("mobile") ? 420 : 340 },
          { file: path.join(OUT, f), label: `after (${task})`, h: f.includes("mobile") ? 420 : 340 },
        ],
      }))
      await grid(browser, rows, path.join(OUT, "compare.png"), `${prev} → ${task}`)
      results.compare = { prev, pairs }
    } else log(`--compare ${prev}: no matching frames found`)
  }
  await browser.close()
  if (stat_) stat_.server.close()

  // Data sizes.
  const cityFile = path.join(ROOT, "apps/web/public/data/city.bin")
  if (existsSync(cityFile)) {
    const buf = await readFile(cityFile)
    results.data = { cityBinRawBytes: (await stat(cityFile)).size, cityBinGzipBytes: gzipSync(buf).length }
  }

  const rel = p => path.relative(ROOT, p)
  const summary = JSON.parse(JSON.stringify(results, (k, v) => (k === "file" ? rel(v) : v)))
  await writeFile(path.join(OUT, "perf.json"), JSON.stringify(summary, null, 2) + "\n")

  log(`grid → ${rel(path.join(OUT, "grid.png"))}`)
  if (VARIANTS.length) log(`variants → ${rel(path.join(OUT, "variants.png"))}`)
  if (results.compare) log(`compare → ${rel(path.join(OUT, "compare.png"))} (${results.compare.pairs.length} pairs)`)
  const blank = Object.entries(results.app).filter(([, r]) => !r.perf || r.perf.drawCallsMedian === 0)
  if (blank.length) console.error(`[shots] WARNING: 0 draw calls in ${blank.map(b => b[0]).join(", ")} — the scene did not render; these captures are not valid`)
  for (const [vp, r] of Object.entries(results.app)) {
    log(`${vp}: ${r.perf ? `${r.perf.drawCallsMedian} draw calls (max ${r.perf.drawCallsMax}), ${r.perf.trianglesMedian} tris, ${r.perf.fps} fps, first draw ${r.perf.firstDrawMs} ms, longest frame gap ${r.perf.longestFrameGapMs} ms` : "no perf"}${r.errors.length ? ` · ${r.errors.length} console errors` : ""}`)
  }
  if (results.data) log(`city.bin raw ${(results.data.cityBinRawBytes / 1e6).toFixed(2)} MB, gzip ${(results.data.cityBinGzipBytes / 1e6).toFixed(2)} MB`)
} finally {
  cleanup()
}
