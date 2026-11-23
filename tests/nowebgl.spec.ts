// No WebGL (RULES 11, lane P3): Chromium with --disable-webgl. The inline probe sets
// <html data-webgl="off">, no canvas is ever created, the poster takes the map's box, and every
// navigation still works (plain client navigations instead of trips).
import { expect, test } from "@playwright/test"
import { PHONE, SECTION_ROUTES, watchPage } from "./helpers"

test.use({ launchOptions: { args: ["--disable-webgl", "--disable-3d-apis"] } })

test.describe("no WebGL", () => {
  test("poster instead of the map, nav works, every section has content", async ({ page, baseURL }) => {
    const w = watchPage(page, baseURL!)
    await page.goto("/", { waitUntil: "load" })
    await expect(page.locator("html")).toHaveAttribute("data-webgl", "off")
    await page.waitForTimeout(1500) // the map would have mounted by now
    await expect(page.locator("canvas")).toHaveCount(0)
    const poster = page.locator('[data-poster="home"]').first()
    await expect(poster).toBeVisible()
    await expect(poster).toHaveAttribute("aria-hidden", "true")
    expect(await poster.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain("/poster/")

    // The desktop nav: a plain client navigation, focus on the page's h1.
    await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "About" }).click()
    await expect(page).toHaveURL(/\/about$/)
    await expect(page.locator("#station-h1")).toContainText("About")
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe("station-h1")
    await expect(page.locator('[data-poster="section"]').first()).toBeVisible()

    // "Back to the map" in the footer.
    await page.getByRole("contentinfo").getByRole("link", { name: "Back to the map" }).click()
    await expect(page).toHaveURL(/\/$/)

    for (const route of SECTION_ROUTES) {
      await page.goto(route, { waitUntil: "load" })
      await expect(page.locator("#station-h1")).toBeVisible()
      const text = await page.locator("main").innerText()
      expect(text.length, `${route}: main text`).toBeGreaterThan(80)
    }
    await expect(page.locator("canvas")).toHaveCount(0)
    expect(w.errors).toEqual([])
    expect(w.external).toEqual([])
  })

  test("light theme: the page palette follows, the poster still covers the map's box", async ({ page, baseURL }) => {
    await page.emulateMedia({ colorScheme: "light" })
    const w = watchPage(page, baseURL!)
    await page.goto("/about", { waitUntil: "load" })
    await expect(page.locator("html")).toHaveAttribute("data-webgl", "off")
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(228, 232, 236)")
    await expect(page.locator('[data-poster="section"]').first()).toBeVisible()
    await expect(page.locator("canvas")).toHaveCount(0)
    // The toggle still works without WebGL.
    await page.getByRole("banner").getByRole("button", { name: "Light mode" }).click()
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
    expect(w.errors).toEqual([])
  })

  test("phone: the bottom sheet navigates", async ({ page, baseURL }) => {
    await page.setViewportSize(PHONE)
    const w = watchPage(page, baseURL!)
    await page.goto("/", { waitUntil: "load" })
    await expect(page.locator("html")).toHaveAttribute("data-webgl", "off")
    const sheet = page.getByRole("navigation", { name: "Stations" })
    await sheet.getByRole("link", { name: "Experience" }).click()
    await expect(page).toHaveURL(/\/experience$/)
    await expect(page.locator("#station-h1")).toContainText("Experience")
    await page.getByRole("link", { name: "Back to map" }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.locator("canvas")).toHaveCount(0)
    expect(w.errors).toEqual([])
  })
})
