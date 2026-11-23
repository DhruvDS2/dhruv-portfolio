#!/usr/bin/env node
/**
 * og.mjs — the Open Graph card (lane FB): "a still of the city with my name" (PRD, TASKS M3).
 *
 *   node scripts/og.mjs [--url http://localhost:3000]
 *
 * Opens the dev-only route /dev/og (404 in production, so this needs `next dev`) at 1200×630,
 * waits for Inter Tight 700 and the poster still (public/poster/desktop.webp, made by
 * scripts/poster.mjs — run that first), hides the site chrome, screenshots #og and writes
 * apps/web/public/og.png. lib/seo.ts points every page's og:image and twitter:image at it.
 *
 * No next/og, no network fonts: the browser renders the self-hosted @fontsource files that the
 * root layout already loads. Uses only what is installed (playwright, sharp). Localhost only.
 */
import { chromium } from "playwright"
import sharp from "sharp"
import { writeFile } from "node:fs/promises"
import path from "node:path"

const ROOT = new URL("../", import.meta.url).pathname
const argv = process.argv.slice(2)
const opt = (n, d) => {
  const i = argv.indexOf(`--${n}`)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d
}
const BASE = opt("url", "http://localhost:3000").replace(/\/$/, "")
const OUT = path.join(ROOT, "apps/web/public/og.png")
const log = (...a) => console.log("[og]", ...a)

const browser = await chromium.launch()
try {
  const ctx = await browser.newContext({ colorScheme: "dark", viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, reducedMotion: "reduce" })
  const page = await ctx.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e.message || e)))
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()) })
  const res = await page.goto(`${BASE}/dev/og`, { waitUntil: "load", timeout: 180000 })
  if (!res || res.status() !== 200) throw new Error(`/dev/og answered ${res?.status()}: it only exists under next dev`)
  const og = page.locator("#og")
  await og.waitFor({ state: "visible" })
  // Only the card: the nav, the phone sheet, the skip link and the dev indicator go away.
  await page.addStyleTag({ content: "body > *:not(#content) { visibility: hidden !important; } nextjs-portal { display: none !important; }" })
  const ready = await page.evaluate(async () => {
    await document.fonts.load('700 116px "Inter Tight"', "Dhruv Sharma")
    await document.fonts.ready
    const bg = getComputedStyle(document.querySelector("#og")).backgroundImage
    const url = /url\("?(.*?)"?\)/.exec(bg)?.[1]
    if (url) { const img = new Image(); img.src = url; await img.decode() }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    return { font: document.fonts.check('700 116px "Inter Tight"'), bg: url ?? null }
  })
  if (!ready.font) throw new Error("Inter Tight 700 did not load")
  if (!ready.bg) throw new Error("no poster behind the card: run scripts/poster.mjs first")
  const png = await og.screenshot({ type: "png" })
  // Lossless, max compression. (A 256-colour palette bands the fade, so it isn't used.)
  const out = await sharp(png).png({ compressionLevel: 9, adaptiveFiltering: true, effort: 10 }).toBuffer()
  await writeFile(OUT, out)
  const { width, height } = await sharp(out).metadata()
  log(`${path.relative(ROOT, OUT)}  ${width}×${height}  ${(out.length / 1024).toFixed(1)} KB  (font ok, bg ${ready.bg})`)
  if (errors.length) log(`console errors on /dev/og:\n  ${errors.join("\n  ")}`)
  await ctx.close()
} finally {
  await browser.close()
}
