// The keyboard path (lane P3, WCAG 2.1.1 / 2.1.2 / 2.4.3 / 2.4.7 / 2.4.11): Tab from the top →
// skip link → nav → zone keys → Enter starts a trip → the page's h1 has focus → Esc / "Back to the
// map" → focus is back on the map, on the zone you left. Plus browser back/forward, the phone sheet,
// the /about globe strip (arrow keys) and the project filter. Every stop must be visible, ringed,
// not covered by a fixed bar, and Tab must always be able to leave (no trap). The theme toggle
// (lane C5) closes the desktop signage band; on phones it is the last row of the open sheet.
import { expect, test, type Page } from "@playwright/test"
import { focusInfo, hasRing, PHONE, SECTION_ROUTES, tabStops, tripEnded, waitForMap, type FocusInfo } from "./helpers"

const LABELS = ["About", "Projects", "Experience", "Interests", "Life", "Say hi"]

/** Every recorded stop passes the per-stop checks; returns the failures. */
function stopFailures(stops: (FocusInfo | null)[]): string[] {
  const out: string[] = []
  stops.forEach((s, i) => {
    if (!s) return
    const at = `stop ${i + 1} <${s.tag}${s.id ? `#${s.id}` : ""}> "${s.name.slice(0, 40)}"`
    if (!s.visible || !s.inViewport) out.push(`${at}: not visible on screen`)
    if (!hasRing(s)) out.push(`${at}: no focus ring (${s.outline})`)
    if (!s.unobscured) out.push(`${at}: covered by another element`)
    if (!s.name) out.push(`${at}: no accessible name`)
  })
  return out
}

/** Tabs until focus leaves the page or comes back to the skip link: proof there's no trap. */
async function tabUntilOut(page: Page, max: number) {
  const stops = await tabStops(page, max)
  const end = stops.findIndex((s, i) => i > 0 && (s === null || s.name === "Skip to content"))
  return { stops: end >= 0 ? stops.slice(0, end) : stops, escaped: end >= 0 }
}

test.describe("keyboard path, desktop 1440×900", () => {
  test("Tab order on the map: skip link, nav, theme toggle, zone keys; nothing traps focus", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    await waitForMap(page)
    await page.locator("body").focus()
    const { stops, escaped } = await tabUntilOut(page, 160)
    expect(escaped, "Tab reaches the end of the page and leaves it").toBe(true)
    const names = stops.map((s) => s?.name ?? "")
    expect(names[0]).toBe("Skip to content")
    expect(names[1]).toBe("Dhruv Sharma")
    expect(names.slice(2, 8)).toEqual(LABELS) // the Sections nav
    expect(names[8]).toBe("Light mode") // the theme toggle, last in the signage band
    expect(names.slice(9, 15)).toEqual(LABELS) // the Map zones keys
    expect(stops.slice(9, 15).every((s) => s?.href && SECTION_ROUTES.includes(s.href as never))).toBe(true)
    expect(names.length, "nothing below the hero on \"/\" (one screen)").toBe(15)
    const fails = stopFailures(stops)
    expect(fails, fails.join("\n")).toEqual([])
  })

  test("the skip link moves focus past the nav and the map", async ({ page }) => {
    // "/" is one screen: the content is the hero copy (no links), so the skip link lands on it.
    await page.goto("/", { waitUntil: "load" })
    await page.keyboard.press("Tab")
    expect((await focusInfo(page))?.name).toBe("Skip to content")
    await page.keyboard.press("Enter")
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("content")
    // On a section page the next Tab stop after the skip link is inside the page content.
    await page.goto("/about", { waitUntil: "load" })
    await page.keyboard.press("Tab")
    expect((await focusInfo(page))?.name).toBe("Skip to content")
    await page.keyboard.press("Enter")
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("content")
    await page.keyboard.press("Tab")
    const inContent = await page.evaluate(() => !!document.activeElement?.closest("#content"))
    expect(inContent, "the next Tab stop is inside the page content").toBe(true)
  })

  test("zone key → trip → h1 → Esc → back on the same zone key; nav → footer link → browser back/forward", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    await waitForMap(page)

    // Enter on a zone key: the trip, then focus on the page's h1 (with a visible ring).
    await page.locator('[data-zone-key="experience"]').focus()
    await page.keyboard.press("Enter")
    await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("station-h1")
    const h1 = (await focusInfo(page))!
    expect(h1.name).toContain("Experience")
    expect(hasRing(h1), `h1 ring: ${h1.outline}`).toBe(true)
    // The next Tab stop is in the page, not back in the header.
    await page.keyboard.press("Tab")
    expect(await page.evaluate(() => !!document.activeElement?.closest('[data-shell="panel"]'))).toBe(true)

    // Esc: the reverse trip; focus lands on the zone key of the station we left, and it's shown.
    await page.keyboard.press("Escape")
    await tripEnded(page, 2)
    await expect(page).toHaveURL(/\/$/)
    await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.zoneKey)).toBe("experience")
    const key = (await focusInfo(page))!
    expect(key.visible && key.inViewport && key.unobscured && hasRing(key), JSON.stringify(key)).toBe(true)

    // The nav by keyboard, then the footer's "Back to the map" by keyboard.
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "About" }).focus()
    await page.keyboard.press("Enter")
    await tripEnded(page, 3)
    await expect(page).toHaveURL(/\/about$/)
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("station-h1")
    await page.getByRole("contentinfo").getByRole("link", { name: "Back to the map" }).focus()
    await page.keyboard.press("Enter")
    await tripEnded(page, 4)
    await expect(page).toHaveURL(/\/$/)
    await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.zoneKey)).toBe("about")

    // Browser back: the trip into /about again, focus on its h1. Forward: back on the map, focus kept.
    await page.goBack({ waitUntil: "commit" })
    await tripEnded(page, 5)
    await expect(page).toHaveURL(/\/about$/)
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("station-h1")
    await page.goForward({ waitUntil: "commit" })
    await tripEnded(page, 6)
    await expect(page).toHaveURL(/\/$/)
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true)
  })

  test("a pointer trip back to the map parks focus quietly (no zone strip pops up)", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    await waitForMap(page)
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Life" }).click()
    await tripEnded(page, 1)
    await page.getByRole("contentinfo").getByRole("link", { name: "Back to the map" }).click()
    await tripEnded(page, 2)
    await expect(page).toHaveURL(/\/$/)
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("content")
    const strip = await page.locator(".sg-zonekeys").boundingBox()
    expect(strip!.width).toBeLessThanOrEqual(1)
  })

  test("Shift+Tab up a long page: nothing ends up under the fixed signage band", async ({ page }) => {
    await page.goto("/experience", { waitUntil: "load" })
    await page.getByRole("contentinfo").getByRole("link", { name: "Back to the map" }).focus()
    const stops = await tabStops(page, 40, "Shift+Tab")
    const covered = stops.filter((s) => s && !s.unobscured).map((s) => `"${s!.name.slice(0, 40)}"`)
    expect(covered, `covered: ${covered.join(", ")}`).toEqual([])
  })

  test("project filter: one Tab stop (radio group), arrows change the line, the list follows", async ({ page }) => {
    await page.goto("/projects", { waitUntil: "load" })
    const group = page.getByRole("group", { name: /./ }).filter({ has: page.getByRole("radio") })
    await expect(group).toHaveCount(1)
    const radios = group.getByRole("radio")
    const n = await radios.count()
    expect(n).toBeGreaterThan(1)
    await expect(radios.first()).toBeChecked()
    const cards = page.locator('[class~="group/f"] ul > li')
    const visibleCards = () => cards.evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent !== null).length)
    const all = await visibleCards()
    // Tab from the row's heading area lands on the checked radio; its label shows the ring.
    await radios.first().focus()
    expect(hasRing((await focusInfo(page))!), "ring on the focused line's label").toBe(true)
    await page.keyboard.press("ArrowRight")
    await expect(radios.nth(1)).toBeChecked()
    await expect(radios.nth(1)).toBeFocused()
    const info = (await focusInfo(page))!
    expect(info.visible && info.unobscured && hasRing(info), JSON.stringify(info)).toBe(true)
    expect(all).toBeGreaterThan(0)
    await expect.poll(visibleCards).toBeLessThan(all) // one line, fewer cards than "All lines"
    // One Tab leaves the group (native radio group: a single stop).
    await page.keyboard.press("Tab")
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.type)).not.toBe("radio")
    await page.keyboard.press("Shift+Tab")
    await expect(radios.nth(1)).toBeFocused()
  })

  test("/about globe strip: one Tab stop, arrows move it, the live region says each stop once", async ({ page }) => {
    await page.goto("/about", { waitUntil: "load" })
    const strip = page.locator("[data-about-globe] ol")
    await strip.scrollIntoViewIfNeeded()
    const links = strip.getByRole("link")
    const n = await links.count()
    expect(n).toBe(10)
    await expect(strip.locator('a[tabindex="0"]')).toHaveCount(1)
    await expect(strip.locator('a[tabindex="-1"]')).toHaveCount(n - 1)
    const live = page.locator('[data-about-globe] > p[aria-live="polite"]')
    await live.evaluate((el) => {
      const w = window as Window & { __liveChanges?: number }
      w.__liveChanges = 0
      new MutationObserver(() => { w.__liveChanges = (w.__liveChanges ?? 0) + 1 }).observe(el, { childList: true, characterData: true, subtree: true })
    })
    await strip.locator('a[tabindex="0"]').focus()
    const start = await links.evaluateAll((as) => as.findIndex((a) => a.getAttribute("aria-current") === "step"))
    expect(start).toBeGreaterThanOrEqual(0)
    await page.keyboard.press("ArrowLeft")
    await expect(links.nth(start - 1)).toBeFocused()
    await expect(links.nth(start - 1)).toHaveAttribute("aria-current", "step")
    await expect(live).toHaveText(new RegExp(`^Stop ${start} of ${n}: `))
    await page.keyboard.press("Home")
    await expect(links.nth(0)).toBeFocused()
    await expect(live).toHaveText(new RegExp(`^Stop 1 of ${n}: `))
    await page.keyboard.press("End")
    await expect(links.nth(n - 1)).toBeFocused()
    await expect(live).toHaveText(new RegExp(`^Stop ${n} of ${n}: `))
    expect(hasRing((await focusInfo(page))!)).toBe(true)
    const changes = await page.evaluate(() => (window as Window & { __liveChanges?: number }).__liveChanges ?? 0)
    expect(changes, "one announcement per key press").toBeLessThanOrEqual(3 * 2) // a text swap can be 2 mutations
    // Tab leaves the strip in one press (roving tabindex, no trap).
    await page.keyboard.press("Tab")
    expect(await page.evaluate(() => !document.activeElement?.closest("[data-about-globe] ol"))).toBe(true)
  })
})

test.describe("keyboard path, phone 390×844", () => {
  test.use({ viewport: PHONE })

  test("map: skip link, zone keys clear of the sheet, content, then the sheet; the sheet opens and closes by keyboard", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    await waitForMap(page)
    await page.locator("body").focus()
    const { stops, escaped } = await tabUntilOut(page, 160)
    expect(escaped).toBe(true)
    const names = stops.map((s) => s?.name ?? "")
    expect(names[0]).toBe("Skip to content")
    expect(names.slice(1, 7)).toEqual(LABELS) // zone keys (the desktop nav is hidden on phones)
    // The sheet comes last: the grabber, then the six station chips.
    const g = names.lastIndexOf("Show all stations")
    expect(g).toBeGreaterThan(6)
    expect(names.slice(g + 1, g + 7)).toEqual(LABELS)
    const fails = stopFailures(stops)
    expect(fails, fails.join("\n")).toEqual([])

    const grab = page.getByRole("button", { name: "Show all stations" })
    await grab.focus()
    await page.keyboard.press("Enter")
    const close = page.getByRole("button", { name: "Hide the station list" })
    await expect(close).toHaveAttribute("aria-expanded", "true")
    await expect(close).toBeFocused()
    await page.keyboard.press("Tab")
    const first = await focusInfo(page)
    expect(first?.name).toMatch(/^About/)
    expect(first && first.visible && first.unobscured).toBe(true)
    await page.keyboard.press("Escape")
    await expect(page.getByRole("button", { name: "Show all stations" })).toHaveAttribute("aria-expanded", "false")
    // Leaving the open sheet with Shift+Tab closes it: focus never lands under the dim layer.
    await page.getByRole("button", { name: "Show all stations" }).focus()
    await page.keyboard.press("Enter")
    await expect(page.getByRole("button", { name: "Hide the station list" })).toBeFocused()
    await page.keyboard.press("Shift+Tab")
    await expect(page.getByRole("button", { name: "Show all stations" })).toHaveAttribute("aria-expanded", "false")
    const back = await focusInfo(page)
    expect(back === null || back.unobscured, JSON.stringify(back)).toBe(true)
  })

  test("chip → trip → h1; the page's way back is reachable and visible", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    await waitForMap(page)
    await page.getByRole("navigation", { name: "Stations" }).getByRole("link", { name: "Interests" }).focus()
    await page.keyboard.press("Enter")
    await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/interests$/)
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("station-h1")
    await expect(page.getByRole("navigation", { name: "Stations" }).getByRole("link", { name: "Interests" })).toHaveAttribute("aria-current", "page")
    const { stops, escaped } = await tabUntilOut(page, 160)
    expect(escaped).toBe(true)
    const names = stops.map((s) => s?.name ?? "")
    expect(names).toContain("Back to the map") // the footer
    expect(names).toContain("Back to map") // the pill
    const fails = stopFailures(stops)
    expect(fails, fails.join("\n")).toEqual([])
    await page.getByRole("link", { name: "Back to map" }).focus()
    await page.keyboard.press("Enter")
    await tripEnded(page, 2)
    await expect(page).toHaveURL(/\/$/)
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true)
  })
})
