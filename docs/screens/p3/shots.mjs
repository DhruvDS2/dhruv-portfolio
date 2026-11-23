#!/usr/bin/env node
// Lane P3 evidence shots (a11y pass). Needs a running production server (under the shared lock).
//   node docs/screens/p3/shots.mjs http://localhost:PORT
// Writes, next to this file:
//   nav-bullets.png       the desktop signage band: bullet letters after the contrast rule
//   zonekeys-desktop.png  the keyboard zone layer with "Experience" focused (1440×900)
//   zonekeys-phone.png    the same on a phone, clear of the bottom sheet (390×844)
//   h1-focus.png          the page's h1 with its focus ring after a keyboard trip
//   back-on-map.png       after Esc: focus back on the zone key of the station left
import { chromium } from "playwright"
import path from "node:path"

const base = process.argv[2] ?? "http://localhost:3000"
const DIR = new URL(".", import.meta.url).pathname
const gpu = ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"]
const ready = (page) => page.waitForFunction(() => window.__travel?.ready() === true, null, { timeout: 120_000, polling: 250 })
const ended = (page, n) => page.waitForFunction((k) => {
  const t = window.__travel; const l = t?.trips() ?? []
  return l.length >= k && l[k - 1].endedAt !== null && !t.busy()
}, n, { timeout: 90_000, polling: 100 })

const browser = await chromium.launch({ args: gpu })
try {
  const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  await desk.goto(base + "/", { waitUntil: "load" })
  await ready(desk)
  await desk.waitForTimeout(1200)
  await desk.screenshot({ path: path.join(DIR, "nav-bullets.png"), clip: { x: 0, y: 0, width: 1440, height: 80 } })
  await desk.locator('[data-zone-key="experience"]').focus()
  await desk.keyboard.press("Shift") // a key press, so the ring is :focus-visible
  await desk.waitForTimeout(300)
  await desk.screenshot({ path: path.join(DIR, "zonekeys-desktop.png") })
  await desk.keyboard.press("Enter")
  await ended(desk, 1)
  await desk.waitForTimeout(400)
  await desk.screenshot({ path: path.join(DIR, "h1-focus.png") })
  await desk.keyboard.press("Escape")
  await ended(desk, 2)
  await desk.waitForTimeout(400)
  await desk.screenshot({ path: path.join(DIR, "back-on-map.png") })

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await phone.goto(base + "/", { waitUntil: "load" })
  await ready(phone)
  await phone.waitForTimeout(1200)
  await phone.locator('[data-zone-key="experience"]').focus()
  await phone.keyboard.press("Shift")
  await phone.waitForTimeout(300)
  await phone.screenshot({ path: path.join(DIR, "zonekeys-phone.png") })
  console.log("wrote", DIR)
} finally {
  await browser.close()
}
