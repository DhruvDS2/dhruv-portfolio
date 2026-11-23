#!/usr/bin/env node
// Lane I: the CITY-FINAL gate MP4 (dark): home → About → Experience → back. Records with Playwright
// (webm) on an already-running server, then converts with the local ffmpeg (no install).
//   node docs/gates/city-final/trip-video.mjs --url http://localhost:3200 --out docs/gates/city-final/trip-dark.mp4
import { chromium } from "playwright"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readdirSync, rmSync } from "node:fs"
import path from "node:path"
import os from "node:os"
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const BASE = arg("--url", "http://localhost:3200"), OUT = arg("--out", "docs/gates/city-final/trip-dark.mp4")
const tmp = mkdtempSync(path.join(os.tmpdir(), "gate-video-"))
const browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })
const ctx = await browser.newContext({ colorScheme: "dark", viewport: { width: 1440, height: 900 }, recordVideo: { dir: tmp, size: { width: 1440, height: 900 } } })
const page = await ctx.newPage()
const errors = []
page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error") errors.push(m.text()) })
await page.goto(BASE + "/", { waitUntil: "commit" })
await page.waitForFunction(() => window.__travel?.ready(), null, { timeout: 60000 })
await page.waitForTimeout(3000)                        // the map at rest (lines hidden)
const trip = async (p) => { await page.evaluate(p => window.__travel.start(p), p); await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 }); await page.waitForTimeout(1500) }
await trip("/about")                                   // home → About
await trip("/experience")                              // About → Experience (page → page)
await page.keyboard.press("Escape")                    // back to the map
await page.waitForFunction(() => !window.__travel.busy(), null, { timeout: 30000 }).catch(() => {})
await page.waitForTimeout(2500)
await ctx.close(); await browser.close()
const webm = readdirSync(tmp).find(f => f.endsWith(".webm"))
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(tmp, webm), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "28", "-preset", "slow", "-movflags", "+faststart", OUT])
rmSync(tmp, { recursive: true, force: true })
console.log(`[video] wrote ${OUT}${errors.length ? ` · ${errors.length} console errors: ${errors[0]}` : " · no console errors"}`)
