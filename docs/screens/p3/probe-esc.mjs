#!/usr/bin/env node
// Lane P3 diagnosis: where is the zone key that gets focus after Esc (page → map)?
//   node docs/screens/p3/probe-esc.mjs http://localhost:PORT
// Prints scrollY, the focused key's rect and the zone strip's rect at trip end, +300 ms and +1 s.
import { chromium } from "playwright"

const base = process.argv[2] ?? "http://localhost:3000"
const b = await chromium.launch({ args: ["--use-angle=metal", "--ignore-gpu-blocklist", "--enable-gpu"] })
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  await p.goto(base + "/", { waitUntil: "load" })
  await p.waitForFunction(() => window.__travel?.ready() === true, null, { timeout: 120000 })
  const ended = (n) => p.waitForFunction((k) => {
    const t = window.__travel; const l = t.trips()
    return l.length >= k && l[k - 1].endedAt !== null && !t.busy()
  }, n, { timeout: 60000 })
  const state = (label) => p.evaluate((label) => {
    const a = document.activeElement
    const r = a?.getBoundingClientRect()
    const z = document.querySelector(".sg-zonekeys")?.getBoundingClientRect()
    const w = document.querySelector(".sg-zonekeys")?.parentElement?.getBoundingClientRect()
    const box = (q) => q && [q.x, q.y, q.width, q.height].map(Math.round)
    return { label, y: Math.round(scrollY), url: location.pathname, focus: a?.dataset?.zoneKey ?? a?.id ?? a?.tagName, r: box(r), strip: box(z), wrap: box(w), docH: document.documentElement.scrollHeight, phase: document.documentElement.getAttribute("data-station-phase") }
  }, label)
  await p.locator('[data-zone-key="experience"]').focus()
  await p.keyboard.press("Enter")
  await ended(1)
  console.log(await state("on /experience"))
  await p.keyboard.press("Tab")
  await p.waitForTimeout(800)
  console.log(await state("after Tab"))
  // Record every scroll event during the back trip (who moves the page?).
  await p.evaluate(() => {
    window.__scrolls = []
    addEventListener("scroll", () => window.__scrolls.push([Math.round(performance.now()), Math.round(scrollY), location.pathname, document.documentElement.getAttribute("data-station-phase")]), { passive: true })
  })
  await p.keyboard.press("Escape")
  await ended(2)
  console.log(await state("trip end"))
  await p.waitForTimeout(300)
  console.log(await state("+300 ms"))
  await p.waitForTimeout(700)
  console.log(await state("+1 s"))
  const scrolls = await p.evaluate(() => window.__scrolls)
  console.log("scroll events:", scrolls.length, JSON.stringify(scrolls.slice(0, 6)), "…", JSON.stringify(scrolls.slice(-4)))
} finally {
  await b.close()
}
