// Reduced motion everywhere (RULES 16, DESIGN.md §5, lane P3): no ride and no dive (one 0.2 s
// crossfade), no HUD, a static map, no auto-rotate on the /about globe, no smooth scrolling, and
// no CSS transitions on the shell, the sheet or the zone keys.
import { expect, test, type Locator, type Page } from "@playwright/test"
import { PHONE, tripEnded, waitForDrawn, waitForMap } from "./helpers"

test.use({ reducedMotion: "reduce" })

/** Two screenshots of the same element `ms` apart; true if every byte matches. */
async function still(page: Page, el: Locator, ms: number): Promise<boolean> {
  const a = await el.screenshot({ animations: "allow" })
  await page.waitForTimeout(ms)
  const b = await el.screenshot({ animations: "allow" })
  return a.equals(b)
}

test.describe("reduced motion", () => {
  test("no smooth scroll; the map is a still picture", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto")
    await waitForDrawn(page)
    await waitForMap(page)
    await page.waitForTimeout(2500) // idle-loaded models, labels and (with motion) trains are in by now
    const canvas = page.locator("[data-city-stage] canvas").first()
    expect(await still(page, canvas, 2000), "the city canvas does not change over 2 s").toBe(true)
  })

  test("every trip is one 0.2 s crossfade: no ride, no dive, no HUD", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" })
    await waitForMap(page)
    const phases = await page.evaluate(() => {
      const seen = new Set<string>()
      new MutationObserver(() => {
        const p = document.documentElement.getAttribute("data-station-phase")
        if (p) seen.add(p)
      }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-station-phase"] })
      ;(window as Window & { __phases?: Set<string> }).__phases = seen
      return true
    })
    expect(phases).toBe(true)
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Experience" }).focus()
    await page.keyboard.press("Enter")
    await tripEnded(page, 1)
    await expect(page).toHaveURL(/\/experience$/)
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("station-h1")
    await page.keyboard.press("Escape")
    await tripEnded(page, 2)
    await expect(page).toHaveURL(/\/$/)
    const trips = await page.evaluate(() => (window as unknown as { __travel: { trips(): { segments: { name: string }[]; duration: number; path: unknown }[] } }).__travel.trips())
    for (const t of trips) {
      expect(t.segments.map((s) => s.name)).toEqual(["fade"])
      expect(t.duration).toBeCloseTo(0.2, 3)
      expect(t.path).toBeNull()
    }
    const seen = await page.evaluate(() => [...((window as Window & { __phases?: Set<string> }).__phases ?? [])])
    expect(seen).not.toContain("ride")
    expect(seen).not.toContain("descend")
    await expect(page.locator("[data-ride-hud]")).toHaveCount(0)
  })

  test("/about: the globe doesn't spin, the strip doesn't smooth-scroll", async ({ page }) => {
    await page.goto("/about", { waitUntil: "load" })
    const stage = page.locator("[data-globe-stage]")
    await stage.scrollIntoViewIfNeeded()
    await page.waitForFunction(() => !!document.querySelector("[data-globe-ready]"), null, { timeout: 90_000 })
    await page.waitForTimeout(3000) // past the intro and the 1.5 s auto-rotate delay
    expect(await still(page, stage, 2500), "the globe is still over 2.5 s (no auto-rotate)").toBe(true)
    // An arrow key is a cut, not a flight: the frame settles at once.
    await page.locator('[data-about-globe] ol a[tabindex="0"]').focus()
    await page.keyboard.press("ArrowLeft")
    await page.waitForTimeout(300)
    expect(await still(page, stage, 1000)).toBe(true)
  })

  test("the theme switch is a cut: the new palette is on in the same frame, no transition", async ({ page }) => {
    await page.goto("/about", { waitUntil: "load" })
    await page.waitForFunction(() => "__travel" in window, null, { timeout: 60_000 })
    const toggle = page.getByRole("banner").getByRole("button", { name: "Light mode" })
    await toggle.focus()
    const res = await page.evaluate(async () => {
      const btn = document.activeElement as HTMLButtonElement
      const before = getComputedStyle(document.body).backgroundColor
      btn.click()
      const sameTick = getComputedStyle(document.body).backgroundColor
      await new Promise((r) => requestAnimationFrame(() => r(null)))
      const panel = document.querySelector('[data-shell="panel"]')
      return {
        before, sameTick, theme: document.documentElement.getAttribute("data-theme"),
        bodyTransition: getComputedStyle(document.body).transitionDuration,
        panelTransition: panel ? getComputedStyle(panel).transitionDuration : "0s",
        animations: document.getAnimations().filter((a) => a.playState === "running").length,
      }
    })
    expect(res.theme).toBe("light")
    expect(res.before).toBe("rgb(5, 6, 7)")
    expect(res.sameTick).toBe("rgb(228, 232, 236)")
    expect(res.bodyTransition).toMatch(/^0s/)
    expect(res.panelTransition).toMatch(/^0s/)
    expect(res.animations).toBe(0)
  })

  test("phone: the sheet opens without a transition", async ({ page }) => {
    await page.setViewportSize(PHONE)
    await page.goto("/", { waitUntil: "load" })
    const sheet = page.getByRole("navigation", { name: "Stations" })
    expect(await sheet.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0s/)
    await page.getByRole("button", { name: "Show all stations" }).click()
    const row = sheet.getByRole("listitem").first()
    expect(await row.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0s/)
  })
})
