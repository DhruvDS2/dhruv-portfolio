#!/usr/bin/env node
// Lane P3 evidence shots (a11y pass), both themes. Needs a running production server (shared lock).
//   node docs/screens/p3/shots.mjs http://localhost:PORT
// Writes, next to this file, for <theme> = dark and light:
//   <theme>-nav.png          the desktop signage band: bullet letters after the contrast rule + the toggle ring
//   <theme>-zonekeys.png     the keyboard zone layer with "Experience" focused (1440×900)
//   <theme>-ride-hud.png     mid-ride: the HUD (desktop), paused through window.__travel
//   <theme>-reveal.png       the page reveal at DIVE end: the big name in the page ink
//   <theme>-h1-focus.png     the page's h1 with its focus ring after a keyboard trip
//   <theme>-back-on-map.png  after Esc: focus back on the zone key of the station left
//   <theme>-phone-keys.png   a phone: the focused zone key clear of the bottom sheet (390×844)
//   <theme>-phone-sheet.png  a phone: the open sheet with the theme row focused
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
const shot = (page, theme, name, clip) => page.screenshot({ path: path.join(DIR, `${theme}-${name}.png`), ...(clip ? { clip } : {}) })

const browser = await chromium.launch({ args: gpu })
try {
  for (const theme of ["dark", "light"]) {
    const desk = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: theme })
    await desk.goto(base + "/", { waitUntil: "load" })
    await ready(desk)
    await desk.waitForTimeout(1500)
    await desk.locator("[data-theme-toggle]").first().focus()
    await desk.keyboard.press("Shift")
    await shot(desk, theme, "nav", { x: 0, y: 0, width: 1440, height: 80 })
    await desk.locator('[data-zone-key="experience"]').focus()
    await desk.waitForTimeout(300)
    await shot(desk, theme, "zonekeys")

    // Mid-ride HUD and the reveal at DIVE end, from a paused trip.
    const rec = await desk.evaluate(() => window.__travel.start("/experience", { paused: true, source: "shots" }))
    const seg = (n) => rec.segments.find((s) => s.name === n)
    await desk.evaluate((t) => window.__travel.seek(t), (seg("ride").start + seg("ride").end) / 2)
    await desk.waitForTimeout(500)
    await shot(desk, theme, "ride-hud")
    await desk.evaluate((t) => window.__travel.seek(t), seg("dive").end)
    await desk.waitForTimeout(200)
    await shot(desk, theme, "reveal")
    await desk.evaluate(() => window.__travel.play())
    await ended(desk, 1)
    await desk.locator("#station-h1").focus()
    await desk.keyboard.press("Shift")
    await desk.waitForTimeout(300)
    await shot(desk, theme, "h1-focus")
    await desk.keyboard.press("Escape")
    await ended(desk, 2)
    await desk.waitForTimeout(400)
    await shot(desk, theme, "back-on-map")
    await desk.close()

    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: theme })
    await phone.goto(base + "/", { waitUntil: "load" })
    await ready(phone)
    await phone.waitForTimeout(1500)
    await phone.locator('[data-zone-key="experience"]').focus()
    await phone.keyboard.press("Shift")
    await phone.waitForTimeout(300)
    await shot(phone, theme, "phone-keys")
    await phone.getByRole("button", { name: "Show all stations" }).focus()
    await phone.keyboard.press("Enter")
    await phone.locator("#phone-stations [data-theme-toggle]").focus()
    await phone.waitForTimeout(300)
    await shot(phone, theme, "phone-sheet")
    await phone.close()
  }
  console.log("wrote", DIR)
} finally {
  await browser.close()
}
