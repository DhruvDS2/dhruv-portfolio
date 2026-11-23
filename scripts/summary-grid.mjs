#!/usr/bin/env node
/**
 * summary-grid.mjs — Lane I: one labelled screenshot grid for docs/gates/SUMMARY.md.
 *
 *   node scripts/summary-grid.mjs --url http://localhost:3200 --out docs/gates/summary-grid.png [--spec shots.json]
 *
 * Captures a list of views (label, path, viewport, wait, optional in-page action) one at a
 * time with the same GPU headless Chromium as shots.mjs, then tiles them into a single PNG
 * (each cell scaled to a fixed height, labels underneath). Uses an already-running server
 * (take the shared .devserver.lock first; see docs/gates/decisions.md #20).
 *
 * A spec entry: { "label": "Map", "path": "/", "vp": "desktop" | "mobile", "wait": 5,
 *                 "scrollTo": "#selector" (optional), "eval": "js expression (optional, awaited)" }
 */
import { chromium } from "playwright"
import { readFile, writeFile, mkdir } from "node:fs/promises"
import path from "node:path"

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const BASE = arg("--url", "http://localhost:3200")
const OUT = arg("--out", "docs/gates/summary-grid.png")
const SPEC = arg("--spec")
const VP = { desktop: { width: 1440, height: 900, dsf: 1 }, mobile: { width: 390, height: 844, dsf: 2 } }

const DEFAULT = [
  { label: "Map", path: "/", vp: "desktop", wait: 5 },
  { label: "About", path: "/about", vp: "desktop", wait: 3 },
  { label: "Projects", path: "/projects", vp: "desktop", wait: 3 },
  { label: "Project detail", path: "/projects/faxtract", vp: "desktop", wait: 3 },
  { label: "Experience", path: "/experience", vp: "desktop", wait: 3 },
  { label: "Interests", path: "/interests", vp: "desktop", wait: 3 },
  { label: "Life", path: "/life", vp: "desktop", wait: 3 },
  { label: "Say hi", path: "/say-hi", vp: "desktop", wait: 3 },
  { label: "Mobile map", path: "/", vp: "mobile", wait: 5 },
]
const views = SPEC ? JSON.parse(await readFile(SPEC, "utf8")) : DEFAULT

const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })
const shots = []
for (const v of views) {
  const vp = VP[v.vp ?? "desktop"]
  const ctx = await browser.newContext({ colorScheme: "dark", viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.dsf })
  const page = await ctx.newPage()
  const errors = []
  page.on("pageerror", e => errors.push(String(e.message)))
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()) })
  await page.goto(BASE + v.path, { waitUntil: "commit", timeout: 120000 })
  await page.waitForTimeout((v.wait ?? 3) * 1000)
  if (v.scrollTo) await page.locator(v.scrollTo).first().scrollIntoViewIfNeeded().catch(() => {})
  if (v.eval) { try { await page.evaluate(`(async () => { ${v.eval} })()`) } catch (e) { errors.push("eval: " + e.message) } }
  if (v.after) await page.waitForTimeout(v.after * 1000)
  let buf
  for (let i = 0; ; i++) {
    try { buf = await page.screenshot(); break } catch (e) { if (i >= 3) throw e; await page.waitForTimeout(300) }
  }
  shots.push({ label: v.label + (v.vp === "mobile" ? " (390×844)" : ""), png: buf.toString("base64"), mobile: v.vp === "mobile", errors })
  console.log(`[grid] ${v.label} ${v.path} ${v.vp ?? "desktop"}${errors.length ? ` · ${errors.length} console errors: ${errors[0].slice(0, 120)}` : ""}`)
  await ctx.close()
}

// Tile: desktop cells 480×300, mobile cells 139×300, wrapped at ~1900 px, labels under each.
const cells = shots.map(s => `<figure><img src="data:image/png;base64,${s.png}" style="height:300px;width:${s.mobile ? 139 : 480}px"><figcaption>${s.label}</figcaption></figure>`).join("")
const html = `<!doctype html><html><body style="margin:0;background:#111;color:#ddd;font:12px/1.3 ui-monospace,monospace">
<div style="padding:12px 12px 4px">next · ${new Date().toISOString().slice(0, 16)}Z · ${BASE}</div>
<div style="display:flex;flex-wrap:wrap;gap:10px;padding:8px 12px 14px;width:1900px">${cells}</div>
<style>figure{margin:0}figcaption{padding-top:4px}img{display:block;object-fit:cover;border:1px solid #333}</style></body></html>`
const ctx = await browser.newContext({ colorScheme: "dark", viewport: { width: 1924, height: 400 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
await page.setContent(html)
await mkdir(path.dirname(OUT), { recursive: true })
await page.screenshot({ path: OUT, fullPage: true })
await browser.close()
await writeFile(OUT.replace(/\.png$/, ".json"), JSON.stringify(shots.map(s => ({ label: s.label, errors: s.errors })), null, 2))
console.log(`[grid] wrote ${OUT}`)
