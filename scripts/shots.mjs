#!/usr/bin/env node
/**
 * shots.mjs — Playwright screenshots, used for the mobile (390×844) captures that
 * claude-in-chrome can't produce (its window won't resize below ~1500px).
 *
 * Usage: node scripts/shots.mjs <url> <WxH> <outPath> [waitMs]
 * Example: node scripts/shots.mjs http://localhost:3000 390x844 /tmp/mobile.png 7000
 */
import { chromium } from "playwright"

const [, , url = "http://localhost:3000", size = "390x844", out = "/tmp/shot.png", waitMs = "7000"] = process.argv
const [w, h] = size.split("x").map(Number)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })
await page.goto(url, { waitUntil: "networkidle" })
await page.waitForTimeout(Number(waitMs))
await page.screenshot({ path: out })
await browser.close()
console.log(`saved ${out} (${w}x${h}) from ${url}`)
