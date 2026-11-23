// Accessibility checks (lane P3, WCAG 2.2 AA). @axe-core/playwright isn't installed and isn't
// added (no new packages), so these are focused checks written for this site, per route, at
// desktop and phone sizes:
//   - landmarks: one visible <main>, every <nav> named and the names unique, one banner at most;
//   - headings: exactly one h1, no skipped levels (h2 → h4);
//   - names: every link, button and form control has an accessible name; img alt; unique ids;
//   - decorative layers: every <canvas> sits under aria-hidden (or is a labelled role=img), the
//     poster and the hero fade are aria-hidden;
//   - contrast: every visible text node against the first opaque background behind it, 4.5:1
//     (3:1 for large text), and the route-bullet rule over the whole GTFS palette;
//   - live regions: the ride HUD announces each stop once (not per frame), the zone keys once per
//     focus move.
// Lighthouse's accessibility category (axe-core inside Lighthouse) runs per route in
// scripts/verify.mjs. If axe-core happens to be resolvable (Lighthouse ships it), the "axe" test
// below also runs it in the page; otherwise that test is skipped.
import { createRequire } from "node:module"
import { readFileSync } from "node:fs"
import path from "node:path"
import { expect, test, type Page } from "@playwright/test"
import { bulletInk, contrastRatio } from "../packages/ui/src/ink"
import { DESKTOP, installAccName, MAP_ROUTES, PHONE, publicRoutes, tripEnded, waitForMap } from "./helpers"

const ROOT = path.resolve(__dirname, "..")

interface Audit { route: string; size: string; problems: string[] }

/** All the DOM checks for the current page; returns readable problems. */
async function auditPage(page: Page): Promise<string[]> {
  await installAccName(page)
  return page.evaluate(() => {
    const accName = (window as Window & { __accName?: (e: Element) => string }).__accName!
    const out: string[] = []
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return cs.display !== "none" && cs.visibility !== "hidden" && (r.width > 0 || r.height > 0 || cs.position === "absolute")
    }
    const hiddenFromAT = (el: Element) => !!el.closest('[aria-hidden="true"]') || !el.checkVisibility?.({ checkVisibilityCSS: true })
    const desc = (el: Element) => {
      const id = el.id ? `#${el.id}` : ""
      const cls = typeof el.className === "string" && el.className ? `.${el.className.split(/\s+/)[0]}` : ""
      return `<${el.tagName.toLowerCase()}${id}${cls}> "${(el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40)}"`
    }

    // Landmarks.
    const mains = [...document.querySelectorAll("main, [role=main]")].filter((m) => !hiddenFromAT(m))
    if (mains.length !== 1) out.push(`landmarks: ${mains.length} visible <main>`)
    const navs = [...document.querySelectorAll("nav, [role=navigation]")].filter((n) => !hiddenFromAT(n))
    const navNames = navs.map((n) => accName(n.hasAttribute("aria-label") || n.hasAttribute("aria-labelledby") ? n : document.createElement("x")))
    navs.forEach((n, i) => { if (!n.getAttribute("aria-label") && !n.getAttribute("aria-labelledby")) out.push(`landmarks: unnamed ${desc(n)}`); void i })
    const dupes = navNames.filter((n, i) => n && navNames.indexOf(n) !== i)
    if (dupes.length) out.push(`landmarks: duplicate nav names ${dupes.join(", ")}`)
    const banners = [...document.querySelectorAll("body > header, header:not(main header, article header, section header, nav header, aside header)")].filter((h) => !hiddenFromAT(h))
    if (banners.length > 1) out.push(`landmarks: ${banners.length} banners`)

    // Headings.
    const hs = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter((h) => !hiddenFromAT(h))
    const h1s = hs.filter((h) => h.tagName === "H1")
    if (h1s.length !== 1) out.push(`headings: ${h1s.length} h1`)
    let prev = 0
    for (const h of hs) {
      const lvl = Number(h.tagName[1])
      if (prev && lvl > prev + 1) out.push(`headings: h${prev} → h${lvl} at ${desc(h)}`)
      prev = lvl
      if (!accName(h)) out.push(`headings: empty ${desc(h)}`)
    }

    // Names.
    const controls = document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [tabindex]:not([tabindex='-1'])")
    for (const el of controls) {
      if (hiddenFromAT(el) || !shown(el)) continue
      if (el.matches("input, select, textarea")) {
        const id = el.id
        const labelled = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || (id && document.querySelector(`label[for="${id}"]`)) || el.closest("label")
        if (!labelled) out.push(`names: unlabelled ${desc(el)}`)
        continue
      }
      if (!accName(el)) out.push(`names: no accessible name ${desc(el)}`)
    }
    // Focusable things hidden from assistive tech (a keyboard user lands on nothing).
    for (const el of document.querySelectorAll('[aria-hidden="true"] a[href], [aria-hidden="true"] button, [aria-hidden="true"] [tabindex="0"]')) {
      if (shown(el) && !(el as HTMLElement).inert && (el as HTMLElement).tabIndex >= 0) out.push(`names: focusable inside aria-hidden ${desc(el)}`)
    }
    for (const img of document.querySelectorAll("img")) {
      if (!img.hasAttribute("alt") && !hiddenFromAT(img)) out.push(`images: no alt ${img.getAttribute("src")}`)
    }
    for (const svg of document.querySelectorAll("svg")) {
      if (hiddenFromAT(svg) || !shown(svg)) continue
      const named = svg.getAttribute("aria-label") || svg.getAttribute("aria-labelledby") || svg.querySelector("title")
      const inNamed = svg.closest("a, button") && accName(svg.closest("a, button")!)
      if (!named && !inNamed && svg.getAttribute("role") !== "presentation") out.push(`images: svg without a name or aria-hidden ${desc(svg.parentElement ?? svg)}`)
    }
    const ids = new Map<string, number>()
    for (const el of document.querySelectorAll("[id]")) ids.set(el.id, (ids.get(el.id) ?? 0) + 1)
    for (const [id, n] of ids) if (n > 1) out.push(`ids: "${id}" ×${n}`)

    // Decorative layers.
    for (const c of document.querySelectorAll("canvas")) {
      const labelled = c.closest('[role="img"][aria-label]')
      if (!c.closest('[aria-hidden="true"]') && !labelled) out.push(`decorative: canvas not aria-hidden ${desc(c.parentElement ?? c)}`)
    }
    for (const p of document.querySelectorAll("[data-poster], .sg-hero-fade, [data-shell=band]")) {
      if (p.getAttribute("aria-hidden") !== "true") out.push(`decorative: ${desc(p)} not aria-hidden`)
    }
    if (!document.documentElement.lang) out.push("document: no lang")
    if (!document.title.trim()) out.push("document: no title")

    // Contrast: each visible text node vs the first opaque background up the tree.
    const parse = (c: string) => {
      const m = c.match(/rgba?\(([^)]+)\)/)
      if (!m) return null
      const [r, g, b, a = "1"] = m[1]!.split(/[ ,/]+/).filter(Boolean)
      return { r: Number(r), g: Number(g), b: Number(b), a: Number(a) }
    }
    const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
    const lum = (c: { r: number; g: number; b: number }) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b)
    const ratio = (x: number, y: number) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
    const bgOf = (el: Element | null) => {
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor)
        if (c && c.a >= 0.99) return c
      }
      return { r: 5, g: 6, b: 7, a: 1 } // html: #050607
    }
    const seen = new Set<Element>()
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement
      if (!el || seen.has(el) || !(n.textContent ?? "").trim()) continue
      seen.add(el)
      if (el.closest("script, style, noscript, .sr-only, [data-ride-hud]")) continue
      if (!el.checkVisibility?.({ checkVisibilityCSS: true, checkOpacity: true })) continue
      const r = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) continue
      const cs = getComputedStyle(el)
      if (el.closest("button:disabled")) continue // inactive control: no requirement (1.4.3)
      const fg = parse(cs.color)
      if (!fg) continue
      let opacity = 1
      for (let e: Element | null = el; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity)
      if (opacity < 0.99) continue // mid-animation or deliberately faded: not a resting state
      const bg = bgOf(el)
      const f = fg.a < 1 ? { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) } : fg
      const cr = ratio(lum(f), lum(bg))
      const size = parseFloat(cs.fontSize)
      const bold = Number(cs.fontWeight) >= 700
      const large = size >= 24 || (bold && size >= 18.66)
      const need = large ? 3 : 4.5
      if (cr + 0.005 < need) out.push(`contrast: ${cr.toFixed(2)}:1 < ${need} ${desc(el)} (${cs.color} on rgb(${bg.r}, ${bg.g}, ${bg.b}), ${size}px/${cs.fontWeight})`)
    }
    return out
  })
}

test.describe("a11y: focused checks", () => {
  test("every route, desktop and phone", async ({ page }) => {
    test.setTimeout(600_000)
    const routes = await publicRoutes(page)
    const audits: Audit[] = []
    for (const [size, vp] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
      await page.setViewportSize(vp)
      for (const route of routes) {
        await page.goto(route, { waitUntil: "load" })
        await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {}) // a blob: request (worker) never "finishes": cap the wait (lane C5)
        await page.waitForTimeout(400) // let client islands hydrate (filter buttons, globe strip)
        audits.push({ route, size, problems: await auditPage(page) })
      }
    }
    const failing = audits.filter((a) => a.problems.length)
    const report = failing.map((a) => `${a.size} ${a.route}\n  ${a.problems.join("\n  ")}`).join("\n")
    expect(failing.length, report).toBe(0)
  })

  test("phone sheet open: names, order and nothing else focusable behind the dim layer", async ({ page }) => {
    await page.setViewportSize(PHONE)
    await page.goto("/about", { waitUntil: "load" })
    await page.getByRole("button", { name: "Show all stations" }).click()
    const problems = await auditPage(page)
    expect(problems, problems.join("\n")).toEqual([])
    const list = page.locator("#phone-stations a")
    await expect(list).toHaveCount(6)
    await expect(page.locator('#phone-stations a[aria-current="page"]')).toHaveCount(1)
  })

  test("route bullets: the letter reads at 4.5:1 or more on every GTFS colour and section accent", async () => {
    const subway = JSON.parse(readFileSync(path.join(ROOT, "apps/web/public/data/subway.json"), "utf8")) as { routes: { id?: string; routeId?: string; color: string }[] }
    const constants = readFileSync(path.join(ROOT, "packages/city/src/constants.ts"), "utf8")
    const accents = [...constants.matchAll(/accent:\s*"(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1]!)
    const colours = new Set([...subway.routes.map((r) => r.color.startsWith("#") ? r.color : `#${r.color}`), ...accents, "#FCCC0A"])
    expect(colours.size).toBeGreaterThan(8)
    const rows = [...colours].map((c) => ({ c, ink: bulletInk(c), ratio: contrastRatio(bulletInk(c), c) }))
    const low = rows.filter((r) => r.ratio < 4.5)
    expect(low, JSON.stringify(rows)).toEqual([])
  })
})

test.describe("a11y: live regions", () => {
  test("the ride HUD announces each stop once; the zone keys once per move", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    await waitForMap(page)
    // Count text changes on every polite live region in the page.
    await page.evaluate(() => {
      const w = window as Window & { __live?: Record<string, string[]> }
      w.__live = {}
      const watch = (el: Element, key: string) => {
        w.__live![key] = []
        new MutationObserver(() => { w.__live![key]!.push((el.textContent ?? "").trim()) }).observe(el, { childList: true, characterData: true, subtree: true })
      }
      document.querySelectorAll("[data-ride-hud] [aria-live]").forEach((el, i) => watch(el, `hud${i}`))
      document.querySelectorAll(".sg-zonekeys [aria-live]").forEach((el) => watch(el, "zones"))
    })
    // Zone keys: three focus moves → three announcements.
    await page.locator('[data-zone-key="about"]').focus()
    await page.keyboard.press("Tab")
    await page.keyboard.press("Tab")
    await expect.poll(() => page.evaluate(() => (window as Window & { __live?: Record<string, string[]> }).__live!.zones!.filter(Boolean).length)).toBe(3)
    // A ride with several stops (Interests → Life crosses town: 1 → Q → 6).
    await page.locator('[data-zone-key="interests"]').focus()
    await page.keyboard.press("Enter")
    await tripEnded(page, 1)
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Life" }).click()
    await tripEnded(page, 2)
    const trip = await page.evaluate(() => (window as unknown as { __travel: { trips(): { path: { legs: string[] } | null }[] } }).__travel.trips()[1]!)
    expect(trip.path?.legs.length ?? 0).toBeGreaterThan(1)
    const live = await page.evaluate(() => (window as Window & { __live?: Record<string, string[]> }).__live!)
    const hud = Object.entries(live).filter(([k]) => k.startsWith("hud")).flatMap(([, v]) => v).filter(Boolean)
    expect(hud.length, "the HUD said something during the ride").toBeGreaterThan(0)
    // Once per stop: no message repeats back to back, and far fewer messages than frames.
    for (let i = 1; i < hud.length; i++) expect(hud[i], `repeat at ${i}: ${hud.join(" | ")}`).not.toBe(hud[i - 1])
    expect(hud.length).toBeLessThan(40)
    for (const m of hud) expect(m).toMatch(/^Next stop: /)
  })
})

// axe-core in the page, only if it can be resolved without installing anything (Lighthouse bundles it).
const require = createRequire(__filename)
let axePath: string | null = null
try { axePath = require.resolve("axe-core/axe.min.js") } catch { axePath = null }

test.describe("a11y: axe-core (when available)", () => {
  test.skip(!axePath, "axe-core isn't resolvable; Lighthouse's a11y category covers it in verify.mjs")
  test("WCAG 2.2 A/AA rules on the map and each section", async ({ page }) => {
    test.setTimeout(300_000)
    const failures: string[] = []
    for (const [size, vp] of [["desktop", DESKTOP], ["phone", PHONE]] as const) {
      await page.setViewportSize(vp)
      for (const route of MAP_ROUTES) {
        await page.goto(route, { waitUntil: "load" })
        await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {}) // a blob: request (worker) never "finishes": cap the wait (lane C5)
        await page.addScriptTag({ path: axePath! })
        const res = await page.evaluate(async () => {
          const axe = (window as unknown as { axe: { run(ctx: unknown, opts: unknown): Promise<{ violations: { id: string; impact: string; nodes: { target: string[]; failureSummary: string }[] }[] }> } }).axe
          return axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })
        })
        for (const v of res.violations) {
          for (const n of v.nodes.slice(0, 5)) failures.push(`${size} ${route} ${v.id} (${v.impact}) ${n.target.join(" ")}: ${n.failureSummary.split("\n").slice(1, 2).join(" ").trim()}`)
        }
      }
    }
    expect(failures, failures.join("\n")).toEqual([])
  })
})
